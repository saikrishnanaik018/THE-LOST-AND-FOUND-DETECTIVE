import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import type { HiddenDetail, VerificationQuestion } from '../db/schema.ts';
import { buildDeterministicEmbedding } from './matchingLogic.ts';

const AI_CALL_TIMEOUT_MS = 18_000;

function getClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error('GEMINI_API_KEY is not configured in environment secrets.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

/**
 * Guards an async AI API promise with an explicit timeout so hung requests fail fast.
 */
export async function withTimeout<T>(
  promise: Promise<T>,
  timeoutMs: number,
  label = 'AI operation'
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | null = null;
  const timeoutPromise = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      reject(new Error(`${label} timed out after ${timeoutMs}ms.`));
    }, timeoutMs);
  });

  try {
    return await Promise.race([promise, timeoutPromise]);
  } finally {
    if (timer !== null) {
      clearTimeout(timer);
    }
  }
}

export interface VisionIntakeResult {
  title: string;
  category: string;
  brand: string;
  primaryColor: string;
  secondaryColor: string;
  distinguishingMarks: string;
  serialNumber: string;
  condition: string;
  estimatedValueUsd: number;
  highValue: boolean;
  aiTags: string[];
  hiddenDetails: HiddenDetail[];
  summaryText: string;
  usedFallback?: boolean;
}

const KNOWN_BRANDS = [
  'Apple',
  'Sony',
  'Samsung',
  'Bellroy',
  'Fujifilm',
  'Canon',
  'Nikon',
  'Bose',
  'Dell',
  'Lenovo',
  'Hydro Flask',
  'Patagonia',
  'Nike',
];

const KNOWN_COLORS = [
  'Black',
  'Midnight Black',
  'Navy',
  'Blue',
  'Silver',
  'Gray',
  'Charcoal',
  'White',
  'Red',
  'Crimson',
  'Green',
  'Teal',
  'Brown',
  'Gold',
];

/**
 * Deterministic fallback extractor when multimodal AI is unavailable or times out.
 * Parses brand, color, category, estimated value, and hidden verification clues from description text.
 */
export function buildFallbackVisionIntake(params: {
  type: 'lost' | 'found';
  description: string;
}): VisionIntakeResult {
  const rawDesc = (params.description || '').trim();
  const lower = rawDesc.toLowerCase();

  const brand = KNOWN_BRANDS.find((b) => lower.includes(b.toLowerCase())) || 'Unbranded';
  const primaryColor = KNOWN_COLORS.find((c) => lower.includes(c.toLowerCase())) || 'Dark';

  let category = 'Personal Belonging';
  let estimatedValueUsd = 65;
  let highValue = false;

  if (/macbook|laptop|notebook|thinkpad/.test(lower)) {
    category = 'Electronics · Laptop';
    estimatedValueUsd = 1400;
    highValue = true;
  } else if (/iphone|phone|smartphone|pixel|galaxy/.test(lower)) {
    category = 'Electronics · Phone';
    estimatedValueUsd = 850;
    highValue = true;
  } else if (/camera|fujifilm|canon|nikon|lens/.test(lower)) {
    category = 'Electronics · Camera';
    estimatedValueUsd = 900;
    highValue = true;
  } else if (/headphone|earbud|airpod|wh-1000|bose/.test(lower)) {
    category = 'Electronics · Audio';
    estimatedValueUsd = 320;
    highValue = true;
  } else if (/backpack|bag|sleeve|tote|satchel/.test(lower)) {
    category = 'Bags & Carry';
    estimatedValueUsd = 110;
  } else if (/wallet|passport|id card|license|key/.test(lower)) {
    category = 'Keys & ID';
    estimatedValueUsd = 45;
  } else if (/bottle|flask|umbrella|jacket|coat/.test(lower)) {
    category = 'Everyday Gear';
    estimatedValueUsd = 40;
  }

  const conciseWords = rawDesc.split(/\s+/).filter(Boolean).slice(0, 7).join(' ');
  const fallbackTitle = conciseWords
    ? conciseWords.replace(/[.,;:]+$/, '')
    : `${primaryColor} ${brand !== 'Unbranded' ? brand : category}`;

  const tags = Array.from(
    new Set(
      [
        brand !== 'Unbranded' ? brand : null,
        primaryColor,
        category.split('·').pop()?.trim() || 'Belonging',
        params.type === 'found' ? 'Sealed Intake' : 'Active Search',
      ].filter((t): t is string => Boolean(t))
    )
  ).slice(0, 6);

  const hiddenDetails: HiddenDetail[] =
    params.type === 'found'
      ? [
          {
            id: 'hd-fallback-1',
            label: 'Distinguishing mark',
            answer: rawDesc.slice(0, 120),
            questionPrompt:
              'Can you describe any specific sticker, zipper pull, engraving, or wear mark on this item?',
          },
          {
            id: 'hd-fallback-2',
            label: 'Exact finish and details',
            answer: `${primaryColor} ${brand} ${rawDesc.slice(0, 80)}`,
            questionPrompt:
              'What distinctive accessory, case, or secondary color accent belongs with this item?',
          },
        ]
      : [];

  return {
    title: fallbackTitle,
    category,
    brand,
    primaryColor,
    secondaryColor: 'None',
    distinguishingMarks: rawDesc.slice(0, 140),
    serialNumber: '',
    condition: 'Good',
    estimatedValueUsd,
    highValue,
    aiTags: tags,
    hiddenDetails,
    summaryText: rawDesc || fallbackTitle,
    usedFallback: true,
  };
}

/**
 * Runs multimodal Gemini intake extraction over description and optional compressed image.
 */
export async function runVisionIntake(params: {
  type: 'lost' | 'found';
  description: string;
  imageBase64?: string;
  imageMimeType?: string;
}): Promise<VisionIntakeResult> {
  const ai = getClient();

  const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [];
  if (params.imageBase64 && params.imageMimeType) {
    parts.push({
      inlineData: {
        mimeType: params.imageMimeType,
        data: params.imageBase64,
      },
    });
  }

  const prompt = `You are the Vision & Intake Agent for The Lost & Found Detective.
Analyze the submitted ${params.type.toUpperCase()} item report and image (if provided).
Description from reporter: "${params.description}"

Extract structured metadata cleanly.
${
  params.type === 'found'
    ? 'Because this is a FOUND item, identify 2 to 3 subtle, non-obvious ground-truth details (hiddenDetails) visible in the image or description (e.g., an inner sticker, lock-screen wallpaper, zipper pull color, engraving, scratch location) and write a targeted security questionPrompt for each without revealing the answer in the question.'
    : 'Because this is a LOST item, return an empty array for hiddenDetails.'
}
Set highValue to true if estimatedValueUsd >= 250 or if the item is a laptop, camera, smartphone, tablet, or government ID.`;

  parts.push({ text: prompt });

  const response = await withTimeout(
    ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: { parts },
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            title: { type: Type.STRING },
            category: { type: Type.STRING },
            brand: { type: Type.STRING },
            primaryColor: { type: Type.STRING },
            secondaryColor: { type: Type.STRING },
            distinguishingMarks: { type: Type.STRING },
            serialNumber: { type: Type.STRING },
            condition: { type: Type.STRING },
            estimatedValueUsd: { type: Type.INTEGER },
            highValue: { type: Type.BOOLEAN },
            aiTags: { type: Type.ARRAY, items: { type: Type.STRING } },
            hiddenDetails: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  id: { type: Type.STRING },
                  label: { type: Type.STRING },
                  answer: { type: Type.STRING },
                  questionPrompt: { type: Type.STRING },
                },
              },
            },
            summaryText: { type: Type.STRING },
          },
          required: [
            'title',
            'category',
            'brand',
            'primaryColor',
            'secondaryColor',
            'distinguishingMarks',
            'condition',
            'estimatedValueUsd',
            'highValue',
            'aiTags',
            'hiddenDetails',
            'summaryText',
          ],
        },
      },
    }),
    AI_CALL_TIMEOUT_MS,
    'Vision intake'
  );

  const rawText = (response.text ?? '').trim();
  const parsed = JSON.parse(rawText || '{}') as Partial<VisionIntakeResult>;
  if (!parsed || typeof parsed !== 'object' || !parsed.title) {
    throw new Error('AI response did not contain structured item metadata.');
  }

  return {
    title: parsed.title || 'Reported Belonging',
    category: parsed.category || 'Personal Item',
    brand: parsed.brand || 'Unbranded',
    primaryColor: parsed.primaryColor || 'Unknown',
    secondaryColor: parsed.secondaryColor || 'None',
    distinguishingMarks: parsed.distinguishingMarks || '',
    serialNumber: parsed.serialNumber || '',
    condition: parsed.condition || 'Good',
    estimatedValueUsd: Number(parsed.estimatedValueUsd || 50),
    highValue: Boolean(parsed.highValue),
    aiTags: Array.isArray(parsed.aiTags) ? parsed.aiTags.slice(0, 6) : [],
    hiddenDetails:
      params.type === 'found' && Array.isArray(parsed.hiddenDetails)
        ? parsed.hiddenDetails.slice(0, 3)
        : [],
    summaryText: parsed.summaryText || `${parsed.title} ${params.description}`,
    usedFallback: false,
  };
}

/**
 * Runs AI intake extraction and gracefully falls back to deterministic local attribute parsing
 * if the AI key is missing, network times out, or JSON parsing fails.
 */
export async function runVisionIntakeWithFallback(params: {
  type: 'lost' | 'found';
  description: string;
  imageBase64?: string;
  imageMimeType?: string;
}): Promise<VisionIntakeResult> {
  try {
    return await runVisionIntake(params);
  } catch {
    return buildFallbackVisionIntake({
      type: params.type,
      description: params.description,
    });
  }
}

export async function generateMultimodalEmbedding(params: {
  summaryText: string;
  imageBase64?: string;
  imageMimeType?: string;
}): Promise<number[]> {
  const ai = getClient();
  const contents: Array<string | { inlineData: { data: string; mimeType: string } }> = [
    params.summaryText,
  ];

  if (params.imageBase64 && params.imageMimeType) {
    contents.push({
      inlineData: {
        data: params.imageBase64,
        mimeType: params.imageMimeType,
      },
    });
  }

  const result = await withTimeout(
    ai.models.embedContent({
      model: 'gemini-embedding-2',
      contents,
      config: {
        outputDimensionality: 768,
      },
    }),
    AI_CALL_TIMEOUT_MS,
    'Embedding generation'
  );

  const values = result.embeddings?.[0]?.values;
  if (!values || !values.length) {
    throw new Error('Embedding generation returned an empty vector.');
  }
  return values;
}

/**
 * Generates a 768-dimension embedding via Gemini with deterministic local vector fallback.
 */
export async function generateMultimodalEmbeddingWithFallback(params: {
  summaryText: string;
  imageBase64?: string;
  imageMimeType?: string;
}): Promise<number[]> {
  try {
    return await generateMultimodalEmbedding(params);
  } catch {
    return buildDeterministicEmbedding(params.summaryText, 768);
  }
}

export async function generateMatchReasoning(params: {
  lostSummary: string;
  foundSummary: string;
  visualSimilarity: number;
  spatialScore: number;
  temporalScore: number;
  distanceMeters: number;
  hoursDelta: number;
}): Promise<string> {
  const ai = getClient();
  const response = await withTimeout(
    ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: `You are the Spatial-Temporal Matching Agent. Write a concise 1-2 sentence explanation of why this Lost and Found pair matches.
Lost report: ${params.lostSummary}
Found intake: ${params.foundSummary}
Metrics: visual similarity ${params.visualSimilarity}%, spatial proximity ${params.spatialScore}% (${params.distanceMeters}m apart), temporal alignment ${params.temporalScore}% (${params.hoursDelta}h delta).
Do not reveal any hidden verification secrets.`,
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      },
    }),
    AI_CALL_TIMEOUT_MS,
    'Match reasoning'
  );

  return (response.text ?? '').trim();
}

export async function generateVerificationQuestions(params: {
  foundTitle: string;
  foundCategory: string;
  hiddenDetails: HiddenDetail[];
}): Promise<VerificationQuestion[]> {
  const ai = getClient();
  const response = await withTimeout(
    ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: `You are the Ownership Verification Agent. Generate 2 to 3 targeted, non-obvious security questions to verify a claimant owns this found item: "${params.foundTitle}" (${params.foundCategory}).
Ground truth hidden details: ${JSON.stringify(params.hiddenDetails)}
Rules:
- Base questions ONLY on the hidden details.
- NEVER reveal the answer or hint at specific colors/text/stickers inside the question itself.`,
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              id: { type: Type.STRING },
              question: { type: Type.STRING },
              targetDetailLabel: { type: Type.STRING },
            },
            required: ['id', 'question', 'targetDetailLabel'],
          },
        },
      },
    }),
    AI_CALL_TIMEOUT_MS,
    'Question generation'
  );

  const parsed = JSON.parse((response.text ?? '[]').trim()) as VerificationQuestion[];
  return parsed.slice(0, 3);
}

export async function evaluateClaimantResponse(params: {
  question: string;
  groundTruthAnswer: string;
  claimantAnswer: string;
}): Promise<{ passed: boolean; score: number; feedback: string }> {
  const ai = getClient();
  const response = await withTimeout(
    ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: `You are the Ownership Verification Agent evaluating a claimant's response.
Security Question: "${params.question}"
Ground Truth Evidence Detail: "${params.groundTruthAnswer}"
Claimant's Answer: "${params.claimantAnswer}"

Evaluate whether the claimant accurately identified the detail (allowing minor phrasing differences, synonyms, or partial recall, while rejecting generic guesses or contradictions).
Return passed=true if score >= 65. Keep feedback to 1 short sentence without leaking the exact hidden answer if they failed.`,
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            passed: { type: Type.BOOLEAN },
            score: { type: Type.INTEGER },
            feedback: { type: Type.STRING },
          },
          required: ['passed', 'score', 'feedback'],
        },
      },
    }),
    AI_CALL_TIMEOUT_MS,
    'Claimant evaluation'
  );

  const parsed = JSON.parse((response.text ?? '{}').trim()) as {
    passed: boolean;
    score: number;
    feedback: string;
  };

  return {
    passed: Boolean(parsed.passed),
    score: Math.max(0, Math.min(100, Number(parsed.score ?? 0))),
    feedback: parsed.feedback || 'Response evaluated against evidence record.',
  };
}
