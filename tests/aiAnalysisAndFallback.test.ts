import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  buildFallbackVisionIntake,
  generateMultimodalEmbeddingWithFallback,
  runVisionIntakeWithFallback,
  withTimeout,
} from '../src/agents/geminiService';
import {
  buildBlindQuestionsFromHiddenDetails,
  evaluateAnswerFallback,
  generateHandoffCode,
} from '../src/agents/verificationLogic';
import { buildPayloadCacheKey, TimedResponseCache } from '../src/services/cache';
import { analyzeIntakeCached, clearIntakeAnalysisCache } from '../src/services/apiClient';

describe('AI Analysis, Fallbacks, Timeouts & Response Caching', () => {
  const originalApiKey = process.env.GEMINI_API_KEY;

  beforeEach(() => {
    clearIntakeAnalysisCache();
  });

  afterEach(() => {
    if (originalApiKey === undefined) {
      delete process.env.GEMINI_API_KEY;
    } else {
      process.env.GEMINI_API_KEY = originalApiKey;
    }
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it('extracts structured brand, color, category, and high-value metadata deterministically on fallback', () => {
    const lostLaptop = buildFallbackVisionIntake({
      type: 'lost',
      description: 'Silver Apple MacBook Pro 14 with M3 Pro chip and worn rubber feet.',
    });

    expect(lostLaptop.brand).toBe('Apple');
    expect(lostLaptop.primaryColor).toBe('Silver');
    expect(lostLaptop.category).toContain('Laptop');
    expect(lostLaptop.highValue).toBe(true);
    expect(lostLaptop.hiddenDetails).toEqual([]);
    expect(lostLaptop.usedFallback).toBe(true);

    const foundAudio = buildFallbackVisionIntake({
      type: 'found',
      description: 'Midnight Black Sony WH-1000XM5 wireless headphones with teal sticker inside hinge.',
    });

    expect(foundAudio.brand).toBe('Sony');
    expect(foundAudio.primaryColor).toBe('Black');
    expect(foundAudio.highValue).toBe(true);
    expect(foundAudio.hiddenDetails).toHaveLength(2);
    expect(foundAudio.hiddenDetails[0].questionPrompt).not.toContain('teal sticker');
  });

  it('falls back gracefully when GEMINI_API_KEY is missing or unset', async () => {
    delete process.env.GEMINI_API_KEY;

    const analysis = await runVisionIntakeWithFallback({
      type: 'found',
      description: 'Navy Patagonia backpack with brass zipper pull near library stairs.',
    });

    expect(analysis.usedFallback).toBe(true);
    expect(analysis.brand).toBe('Patagonia');
    expect(analysis.primaryColor).toBe('Navy');
    expect(analysis.category).toBe('Bags & Carry');
    expect(analysis.hiddenDetails.length).toBeGreaterThan(0);

    const embedding = await generateMultimodalEmbeddingWithFallback({
      summaryText: analysis.summaryText,
    });
    expect(embedding).toHaveLength(768);
  });

  it('withTimeout resolves fast operations and rejects hung promises after deadline', async () => {
    vi.useFakeTimers();

    await expect(withTimeout(Promise.resolve('ok'), 1000, 'Fast op')).resolves.toBe('ok');

    const neverResolves = new Promise<string>(() => {});
    const guarded = withTimeout(neverResolves, 500, 'Gemini intake');
    const rejectionAssertion = expect(guarded).rejects.toThrow('Gemini intake timed out after 500ms.');
    await vi.advanceTimersByTimeAsync(500);
    await rejectionAssertion;
  });

  it('builds blind verification questions without leaking ground-truth answers and scores responses', () => {
    const qs = buildBlindQuestionsFromHiddenDetails(
      [
        {
          id: 'hd-1',
          label: 'Inner hinge sticker',
          answer: 'Teal geometric mountain sticker',
          questionPrompt: 'What sticker is hidden inside the right earcup hinge?',
        },
      ],
      'Headphones'
    );

    expect(qs).toHaveLength(1);
    expect(qs[0].question).toContain('right earcup hinge');
    expect(JSON.stringify(qs[0])).not.toContain('Teal geometric mountain');

    const fallbackQs = buildBlindQuestionsFromHiddenDetails([], 'Wallet');
    expect(fallbackQs).toHaveLength(2);
    expect(fallbackQs[0].question).toContain('wallet');

    const passing = evaluateAnswerFallback(
      'Teal mountain geometric sticker tucked on the right hinge',
      'Teal geometric mountain sticker on right hinge'
    );
    const failing = evaluateAnswerFallback('Plain matte plastic with zero stickers', 'Teal geometric mountain sticker');
    const empty = evaluateAnswerFallback('   ', 'Teal sticker');

    expect(passing.passed).toBe(true);
    expect(passing.score).toBeGreaterThanOrEqual(60);
    expect(failing.passed).toBe(false);
    expect(empty.passed).toBe(false);
    expect(empty.score).toBe(15);

    expect(generateHandoffCode(5)).toMatch(/^NB-\d{4}$/);
  });

  it('caches AI intake responses by payload digest and evicts expired or LRU entries', async () => {
    const cache = new TimedResponseCache<string>({ ttlMs: 1000, maxEntries: 2 });
    cache.set('a', 'first', 1000, 100);
    cache.set('b', 'second', 1000, 100);
    expect(cache.get('a', 200)).toBe('first'); // refreshes 'a' LRU order
    cache.set('c', 'third', 1000, 200); // evicts 'b'
    expect(cache.has('b', 250)).toBe(false);
    expect(cache.get('c', 1500)).toBeUndefined(); // expired after TTL

    const k1 = buildPayloadCacheKey(['lost', 'black wallet', 'image/jpeg']);
    const k2 = buildPayloadCacheKey(['lost', 'black wallet', 'image/jpeg']);
    const k3 = buildPayloadCacheKey(['found', 'black wallet', 'image/jpeg']);
    expect(k1).toBe(k2);
    expect(k1).not.toBe(k3);

    const mockFetch = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          analysis: {
            title: 'Bellroy Apex Wallet',
            category: 'Keys & ID',
            brand: 'Bellroy',
            primaryColor: 'Black',
            secondaryColor: 'Caramel',
            distinguishingMarks: 'Slim leather',
            serialNumber: '',
            condition: 'Good',
            estimatedValueUsd: 95,
            highValue: false,
            aiTags: ['Bellroy', 'Wallet'],
            hiddenDetails: [],
            summaryText: 'Black Bellroy wallet',
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    );
    vi.stubGlobal('fetch', mockFetch);

    const first = await analyzeIntakeCached({
      type: 'lost',
      description: '  Black Bellroy Leather Wallet  ',
    });
    const second = await analyzeIntakeCached({
      type: 'lost',
      description: 'black bellroy leather wallet',
    });

    expect(first.brand).toBe('Bellroy');
    expect(second.brand).toBe('Bellroy');
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });
});
