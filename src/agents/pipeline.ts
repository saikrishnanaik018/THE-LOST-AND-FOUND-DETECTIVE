import { desc, eq, ne, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  embeddings,
  items,
  matches,
  verificationSessions,
  type HiddenDetail,
  type VerificationMessage,
} from '../db/schema.ts';
import { findNearestZone } from '../data/campusZones.ts';
import {
  computeSpatialScore,
  computeTemporalScore,
  computeWeightedConfidence,
} from './matchingLogic.ts';
import {
  buildBlindQuestionsFromHiddenDetails,
  evaluateAnswerFallback,
  generateHandoffCode,
} from './verificationLogic.ts';
import {
  evaluateClaimantResponse,
  generateMatchReasoning,
  generateMultimodalEmbeddingWithFallback,
  generateVerificationQuestions,
  runVisionIntakeWithFallback,
  type VisionIntakeResult,
} from './geminiService.ts';

export async function executeIntakeAndMatchingPipeline(input: {
  userId: number;
  type: 'lost' | 'found';
  description: string;
  imageUrl: string;
  imageBase64?: string;
  imageMimeType?: string;
  locationZone?: string;
  locationName?: string;
  latitude: number;
  longitude: number;
  occurredAt: Date;
  preAnalyzed?: VisionIntakeResult;
}) {
  // 1. Vision & Intake Extraction (with deterministic fallback on timeout/missing key)
  const vision =
    input.preAnalyzed ||
    (await runVisionIntakeWithFallback({
      type: input.type,
      description: input.description,
      imageBase64: input.imageBase64,
      imageMimeType: input.imageMimeType,
    }));

  const vector = await generateMultimodalEmbeddingWithFallback({
    summaryText: `${vision.title}. ${vision.category} ${vision.brand} ${vision.primaryColor} ${vision.distinguishingMarks}. ${input.description}`,
    imageBase64: input.imageBase64,
    imageMimeType: input.imageMimeType,
  });

  const zone = findNearestZone(input.latitude, input.longitude);
  const casePrefix = input.type === 'lost' ? 'LF' : 'FD';
  const caseCode = `${casePrefix}-${Math.floor(1000 + Math.random() * 9000)}`;

  const [createdItem] = await db
    .insert(items)
    .values({
      caseCode,
      userId: input.userId,
      type: input.type,
      status: 'scanning',
      title: vision.title,
      description: input.description,
      category: vision.category,
      brand: vision.brand,
      primaryColor: vision.primaryColor,
      secondaryColor: vision.secondaryColor,
      distinguishingMarks: vision.distinguishingMarks,
      serialNumber: vision.serialNumber,
      condition: vision.condition,
      estimatedValueUsd: vision.estimatedValueUsd,
      highValue: vision.highValue,
      aiTags: vision.aiTags,
      hiddenDetails: vision.hiddenDetails,
      imageUrl: input.imageUrl,
      locationZone: input.locationZone || zone.id,
      locationName: input.locationName || zone.name,
      latitude: input.latitude,
      longitude: input.longitude,
      occurredAt: input.occurredAt,
    })
    .returning();

  await db.insert(embeddings).values({
    itemId: createdItem.id,
    model: 'gemini-embedding-2',
    embedding: vector,
    summaryText: vision.summaryText,
  });

  // 2. Spatial-Temporal Matching Agent using pgvector cosine distance
  const oppositeType = input.type === 'lost' ? 'found' : 'lost';
  const vectorLiteral = `[${vector.join(',')}]`;

  const vectorCandidates = await db
    .select({
      item: items,
      cosineDistance: sql<number>`(${embeddings.embedding} <=> ${vectorLiteral}::vector)`,
    })
    .from(embeddings)
    .innerJoin(items, eq(embeddings.itemId, items.id))
    .where(eq(items.type, oppositeType))
    .orderBy(sql`${embeddings.embedding} <=> ${vectorLiteral}::vector`)
    .limit(6);

  const createdMatches = [];

  for (const row of vectorCandidates) {
    const candidate = row.item;
    if (candidate.status === 'recovered') continue;

    const visualSimilarity = Math.max(
      0,
      Math.min(100, Math.round((1 - Number(row.cosineDistance)) * 100))
    );

    const lostItem = input.type === 'lost' ? createdItem : candidate;
    const foundItem = input.type === 'found' ? createdItem : candidate;

    const { score: spatialScore, distanceMeters } = computeSpatialScore(
      lostItem.latitude,
      lostItem.longitude,
      foundItem.latitude,
      foundItem.longitude,
      lostItem.locationZone,
      foundItem.locationZone
    );

    const { score: temporalScore, hoursDelta } = computeTemporalScore(
      new Date(lostItem.occurredAt),
      new Date(foundItem.occurredAt)
    );

    const confidenceScore = computeWeightedConfidence(
      visualSimilarity,
      spatialScore,
      temporalScore
    );

    if (visualSimilarity >= 35 && confidenceScore >= 55) {
      let reasoning = `${visualSimilarity}% visual-semantic similarity; ${distanceMeters}m spatial delta; ${hoursDelta.toFixed(1)}h timeline delta.`;
      try {
        reasoning = await generateMatchReasoning({
          lostSummary: `${lostItem.title} (${lostItem.primaryColor}, ${lostItem.description})`,
          foundSummary: `${foundItem.title} (${foundItem.primaryColor}, ${foundItem.description})`,
          visualSimilarity,
          spatialScore,
          temporalScore,
          distanceMeters,
          hoursDelta,
        });
      } catch {
        // Keep deterministic spatial-temporal explanation if prose synthesis fails
      }

      const [matchRecord] = await db
        .insert(matches)
        .values({
          lostItemId: lostItem.id,
          foundItemId: foundItem.id,
          confidenceScore,
          visualSimilarity,
          spatialScore,
          temporalScore,
          reasoning,
          status: confidenceScore >= 75 ? 'pending' : 'pending',
        })
        .returning();

      createdMatches.push(matchRecord);

      if (confidenceScore >= 75) {
        await db
          .update(items)
          .set({ status: 'matched' })
          .where(eq(items.id, lostItem.id));
        await db
          .update(items)
          .set({ status: 'matched' })
          .where(eq(items.id, foundItem.id));
      }
    }
  }

  return {
    item: createdItem,
    matches: createdMatches,
  };
}

export async function startVerificationForMatch(params: {
  matchId: number;
  claimantUserId: number;
}) {
  const existing = await db
    .select()
    .from(verificationSessions)
    .where(eq(verificationSessions.matchId, params.matchId))
    .orderBy(desc(verificationSessions.createdAt))
    .limit(1);

  if (existing.length && existing[0].status === 'in_progress') {
    return existing[0];
  }

  const [matchRow] = await db
    .select()
    .from(matches)
    .where(eq(matches.id, params.matchId))
    .limit(1);

  if (!matchRow) {
    throw new Error('Match record not found.');
  }

  const [foundItem] = await db
    .select()
    .from(items)
    .where(eq(items.id, matchRow.foundItemId))
    .limit(1);

  if (!foundItem) {
    throw new Error('Matched found item not found.');
  }

  const hiddenDetails = (foundItem.hiddenDetails || []) as HiddenDetail[];
  let questions = buildBlindQuestionsFromHiddenDetails(hiddenDetails, foundItem.category);

  if (hiddenDetails.length > 0 && process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY') {
    try {
      const aiQuestions = await generateVerificationQuestions({
        foundTitle: foundItem.title,
        foundCategory: foundItem.category,
        hiddenDetails,
      });
      if (aiQuestions.length) {
        questions = aiQuestions;
      }
    } catch {
      // Fall back to pre-extracted blind question prompts
    }
  }

  const zone = findNearestZone(foundItem.latitude, foundItem.longitude);
  const handoffType = foundItem.highValue ? 'security_desk' : 'smart_locker';

  const initialMessages: VerificationMessage[] = [
    {
      id: `msg-${Date.now()}-0`,
      role: 'agent',
      text: `I have located a ${matchRow.confidenceScore}% confidence candidate in ${foundItem.locationName}. To protect ownership privacy, the recovery photo remains sealed until verification passes. Question 1 of ${questions.length}: ${questions[0].question}`,
      timestamp: new Date().toISOString(),
      questionId: questions[0].id,
    },
  ];

  const [session] = await db
    .insert(verificationSessions)
    .values({
      matchId: params.matchId,
      claimantUserId: params.claimantUserId,
      status: 'in_progress',
      questions,
      messages: initialMessages,
      currentQuestionIndex: 0,
      score: 0,
      handoffType,
      handoffLocation: zone.handoffSpot,
    })
    .returning();

  await db
    .update(matches)
    .set({ status: 'verifying' })
    .where(eq(matches.id, params.matchId));

  await db
    .update(items)
    .set({ status: 'verifying' })
    .where(eq(items.id, matchRow.lostItemId));

  await db
    .update(items)
    .set({ status: 'verifying' })
    .where(eq(items.id, matchRow.foundItemId));

  return session;
}

export async function processVerificationAnswer(params: {
  sessionId: number;
  answerText: string;
}) {
  const [session] = await db
    .select()
    .from(verificationSessions)
    .where(eq(verificationSessions.id, params.sessionId))
    .limit(1);

  if (!session) {
    throw new Error('Verification session not found.');
  }

  if (session.status !== 'in_progress') {
    return session;
  }

  const [matchRow] = await db
    .select()
    .from(matches)
    .where(eq(matches.id, session.matchId))
    .limit(1);

  const [foundItem] = await db
    .select()
    .from(items)
    .where(eq(items.id, matchRow.foundItemId))
    .limit(1);

  const questions = session.questions || [];
  const qIdx = session.currentQuestionIndex;
  const activeQuestion = questions[qIdx];
  const hiddenDetails = (foundItem.hiddenDetails || []) as HiddenDetail[];
  const matchingDetail =
    hiddenDetails.find(
      (d) =>
        d.id === activeQuestion?.id ||
        d.label.toLowerCase() === activeQuestion?.targetDetailLabel?.toLowerCase()
    ) || hiddenDetails[qIdx];

  const groundTruth = matchingDetail?.answer || foundItem.distinguishingMarks || foundItem.description;

  let evalResult: { passed: boolean; score: number; feedback: string };
  if (process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY') {
    try {
      evalResult = await evaluateClaimantResponse({
        question: activeQuestion?.question || '',
        groundTruthAnswer: groundTruth,
        claimantAnswer: params.answerText,
      });
    } catch {
      evalResult = evaluateAnswerFallback(params.answerText, groundTruth);
    }
  } else {
    evalResult = evaluateAnswerFallback(params.answerText, groundTruth);
  }

  const nextMessages: VerificationMessage[] = [
    ...(session.messages || []),
    {
      id: `msg-${Date.now()}-u`,
      role: 'claimant',
      text: params.answerText,
      timestamp: new Date().toISOString(),
      questionId: activeQuestion?.id,
    },
  ];

  // Calculate cumulative average score across answered questions
  const previousScores = (session.messages || [])
    .filter((m) => m.evaluation)
    .map((m) => m.evaluation!.score);
  const allScores = [...previousScores, evalResult.score];
  const avgScore = Math.round(allScores.reduce((acc, s) => acc + s, 0) / allScores.length);

  const nextIdx = qIdx + 1;
  let nextStatus: string = session.status;
  let handoffCode = session.handoffCode;
  let handoffScheduledAt = session.handoffScheduledAt;
  let unlockedAt = session.unlockedAt;
  let agentReplyText = '';

  if (nextIdx < questions.length) {
    agentReplyText = `${evalResult.feedback} Question ${nextIdx + 1} of ${questions.length}: ${questions[nextIdx].question}`;
  } else {
    // Finalize verification
    if (avgScore >= 65) {
      nextStatus = 'passed';
      handoffCode = generateHandoffCode(session.id);
      handoffScheduledAt = new Date(Date.now() + 2 * 60 * 60 * 1000);
      unlockedAt = new Date();
      agentReplyText = `Ownership verified (${avgScore}% corroboration). The intake photo is now unlocked and your ${
        session.handoffType === 'security_desk' ? 'Campus Security Desk pass' : 'Smart Locker release PIN'
      } (${handoffCode}) is ready at ${session.handoffLocation}.`;

      await db.update(matches).set({ status: 'verified' }).where(eq(matches.id, matchRow.id));
      await db.update(items).set({ status: 'recovered' }).where(eq(items.id, matchRow.lostItemId));
      await db.update(items).set({ status: 'recovered' }).where(eq(items.id, matchRow.foundItemId));
    } else {
      nextStatus = 'escalated';
      agentReplyText = `Verification score (${avgScore}%) did not meet the automated release threshold. This case has been queued for Campus Security Desk manual review to protect item ownership.`;

      await db.update(matches).set({ status: 'disputed' }).where(eq(matches.id, matchRow.id));
      await db.update(items).set({ status: 'disputed' }).where(eq(items.id, matchRow.lostItemId));
      await db.update(items).set({ status: 'disputed' }).where(eq(items.id, matchRow.foundItemId));
    }
  }

  nextMessages.push({
    id: `msg-${Date.now()}-a`,
    role: 'agent',
    text: agentReplyText,
    timestamp: new Date().toISOString(),
    questionId: nextIdx < questions.length ? questions[nextIdx].id : undefined,
    evaluation: evalResult,
  });

  const [updated] = await db
    .update(verificationSessions)
    .set({
      messages: nextMessages,
      currentQuestionIndex: Math.min(nextIdx, questions.length),
      score: avgScore,
      status: nextStatus,
      handoffCode,
      handoffScheduledAt,
      unlockedAt,
      disputeNote:
        nextStatus === 'escalated'
          ? `Automated verification scored ${avgScore}% across ${questions.length} security prompts.`
          : session.disputeNote,
    })
    .where(eq(verificationSessions.id, session.id))
    .returning();

  return updated;
}

export async function runAllPendingMatches() {
  const lostList = await db
    .select({ item: items, embedding: embeddings.embedding })
    .from(items)
    .innerJoin(embeddings, eq(items.id, embeddings.itemId))
    .where(ne(items.status, 'recovered'));

  const lostItems = lostList.filter((r) => r.item.type === 'lost');
  const foundItems = lostList.filter((r) => r.item.type === 'found');
  let newMatches = 0;

  for (const lost of lostItems) {
    for (const found of foundItems) {
      const existing = await db
        .select()
        .from(matches)
        .where(
          sql`${matches.lostItemId} = ${lost.item.id} AND ${matches.foundItemId} = ${found.item.id}`
        )
        .limit(1);

      if (existing.length) continue;

      // Calculate dot product over normalized vectors
      let dot = 0;
      for (let i = 0; i < lost.embedding.length; i++) {
        dot += lost.embedding[i] * found.embedding[i];
      }
      const visualSimilarity = Math.max(0, Math.min(100, Math.round(dot * 100)));
      const { score: spatialScore, distanceMeters } = computeSpatialScore(
        lost.item.latitude,
        lost.item.longitude,
        found.item.latitude,
        found.item.longitude,
        lost.item.locationZone,
        found.item.locationZone
      );
      const { score: temporalScore, hoursDelta } = computeTemporalScore(
        new Date(lost.item.occurredAt),
        new Date(found.item.occurredAt)
      );
      const confidenceScore = computeWeightedConfidence(
        visualSimilarity,
        spatialScore,
        temporalScore
      );

      if (visualSimilarity >= 35 && confidenceScore >= 55) {
        await db.insert(matches).values({
          lostItemId: lost.item.id,
          foundItemId: found.item.id,
          confidenceScore,
          visualSimilarity,
          spatialScore,
          temporalScore,
          reasoning: `${visualSimilarity}% multimodal match; ${distanceMeters}m proximity; ${hoursDelta.toFixed(1)}h timeline alignment.`,
          status: 'pending',
        });
        newMatches += 1;
      }
    }
  }
  return newMatches;
}
