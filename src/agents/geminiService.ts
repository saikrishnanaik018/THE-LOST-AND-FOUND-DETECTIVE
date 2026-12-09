import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import type { HiddenDetail, VerificationQuestion } from '../db/schema.ts';

function getClient() {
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
}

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

  const response = await ai.models.generateContent({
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
  });

  const parsed = JSON.parse((response.text ?? '{}').trim()) as VisionIntakeResult;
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
  };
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

  const result = await ai.models.embedContent({
    model: 'gemini-embedding-2',
    contents,
    config: {
      outputDimensionality: 768,
    },
  });

  const values = result.embeddings?.[0]?.values;
  if (!values || !values.length) {
    throw new Error('Embedding generation returned an empty vector.');
  }
  return values;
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
  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: `You are the Spatial-Temporal Matching Agent. Write a concise 1-2 sentence explanation of why this Lost and Found pair matches.
Lost report: ${params.lostSummary}
Found intake: ${params.foundSummary}
Metrics: visual similarity ${params.visualSimilarity}%, spatial proximity ${params.spatialScore}% (${params.distanceMeters}m apart), temporal alignment ${params.temporalScore}% (${params.hoursDelta}h delta).
Do not reveal any hidden verification secrets.`,
    config: {
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
    },
  });

  return (response.text ?? '').trim();
}

export async function generateVerificationQuestions(params: {
  foundTitle: string;
  foundCategory: string;
  hiddenDetails: HiddenDetail[];
}): Promise<VerificationQuestion[]> {
  const ai = getClient();
  const response = await ai.models.generateContent({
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
  });

  const parsed = JSON.parse((response.text ?? '[]').trim()) as VerificationQuestion[];
  return parsed.slice(0, 3);
}

export async function evaluateClaimantResponse(params: {
  question: string;
  groundTruthAnswer: string;
  claimantAnswer: string;
}): Promise<{ passed: boolean; score: number; feedback: string }> {
  const ai = getClient();
  const response = await ai.models.generateContent({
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
  });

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
