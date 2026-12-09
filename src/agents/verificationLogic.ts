import type { HiddenDetail, VerificationQuestion } from '../db/schema.ts';

export function buildBlindQuestionsFromHiddenDetails(
  hiddenDetails: HiddenDetail[],
  itemCategory: string
): VerificationQuestion[] {
  if (!hiddenDetails.length) {
    return [
      {
        id: 'q-fallback-1',
        question: `Can you describe any unique sticker, engraving, or wear mark inside or on the underside of this ${itemCategory.toLowerCase()}?`,
        targetDetailLabel: 'Distinguishing mark',
      },
      {
        id: 'q-fallback-2',
        question: 'What secondary accessory, tag, or small item was stored alongside or attached to it?',
        targetDetailLabel: 'Attached accessory',
      },
    ];
  }

  return hiddenDetails.slice(0, 3).map((detail, index) => ({
    id: detail.id || `q-${index + 1}`,
    question: detail.questionPrompt,
    targetDetailLabel: detail.label,
  }));
}

export function evaluateAnswerFallback(
  claimantAnswer: string,
  targetAnswer: string
): { passed: boolean; score: number; feedback: string } {
  const normalize = (val: string) =>
    val
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter((t) => t.length >= 2);

  const stopWords = new Set(['the', 'and', 'with', 'for', 'its', 'has', 'are', 'was', 'this', 'that', 'inside', 'on', 'of', 'a', 'an', 'in', 'to']);
  const targetTokens = normalize(targetAnswer).filter((t) => !stopWords.has(t));
  const claimantTokens = new Set(normalize(claimantAnswer).filter((t) => !stopWords.has(t)));

  if (!targetTokens.length || !claimantTokens.size) {
    return {
      passed: false,
      score: 15,
      feedback: 'Response lacks specific identifying detail matching the evidence record.',
    };
  }

  let hits = 0;
  for (const token of targetTokens) {
    if (claimantTokens.has(token)) {
      hits += 1;
    } else {
      for (const candidate of claimantTokens) {
        if (candidate.includes(token) || token.includes(candidate)) {
          hits += 0.75;
          break;
        }
      }
    }
  }

  const ratio = Math.min(1, hits / Math.max(1, Math.min(targetTokens.length, 3)));
  const score = Math.round(ratio * 100);
  const passed = score >= 60;

  return {
    passed,
    score,
    feedback: passed
      ? 'Detail corroborated against intake evidence.'
      : 'Detail does not closely match the recorded evidence.',
  };
}

export function sanitizeFoundItemForClient<
  T extends {
    id: number;
    type: string;
    imageUrl: string;
    hiddenDetails?: HiddenDetail[];
    serialNumber?: string;
  }
>(item: T, isUnlocked: boolean) {
  const isFound = item.type === 'found';
  return {
    ...item,
    // Never reveal found item ground-truth details or serial numbers to the feed
    hiddenDetails: [] as HiddenDetail[],
    serialNumber: isFound && !isUnlocked ? '' : item.serialNumber || '',
    // Keep found item evidence photo hidden until ownership verification unlocks it
    imageUrl: isFound && !isUnlocked ? '' : item.imageUrl,
    photoLocked: isFound && !isUnlocked,
  };
}

export function generateHandoffCode(sessionId: number, seed = 419): string {
  const numeric = ((sessionId * 7919 + seed * 104729) % 9000) + 1000;
  return `NB-${numeric}`;
}
