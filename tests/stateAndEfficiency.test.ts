import { afterEach, describe, expect, it, vi } from 'vitest';
import { feedReducer, INITIAL_FEED_STATE } from '../src/services/feedReducer';
import { createDebouncedScheduler } from '../src/hooks/useDebouncedValue';
import {
  compressImageBlob,
  computeTargetDimensions,
  estimateBase64Bytes,
} from '../src/services/imageOptimizer';
import {
  answerLocalVerificationSession,
  buildClientFallbackFeed,
  buildClientVisionFallback,
  startLocalVerificationSession,
} from '../src/data/fallbackFeed';
import { ApiClientError, fetchWithTimeout } from '../src/services/apiClient';
import type {
  ActiveVerificationSession,
  DetectiveItem,
  DetectiveMatch,
  DisputeCase,
  WatchlistAlert,
} from '../src/types';

function makeSampleItem(overrides: Partial<DetectiveItem> = {}): DetectiveItem {
  return {
    id: 1,
    caseCode: 'LF-901',
    userId: 1,
    type: 'lost',
    title: 'Sony WH-1000XM5 Headphones',
    description: 'Black over-ear wireless headphones',
    category: 'Electronics',
    brand: 'Sony',
    primaryColor: 'Black',
    secondaryColor: 'Silver',
    distinguishingMarks: 'Scuff on right cup',
    serialNumber: '',
    condition: 'Good',
    estimatedValueUsd: 350,
    highValue: true,
    aiTags: ['Sony', 'Audio'],
    imageUrl: '/src/assets/images/headphones.jpg',
    photoLocked: false,
    locationZone: 'alder-library',
    locationName: 'Alder Library',
    latitude: 37.8719,
    longitude: -122.2595,
    occurredAt: '2026-12-07T09:00:00Z',
    createdAt: '2026-12-07T09:05:00Z',
    status: 'scanning',
    ...overrides,
  };
}

function makeSampleMatch(overrides: Partial<DetectiveMatch> = {}): DetectiveMatch {
  return {
    id: 10,
    lostItemId: 1,
    foundItemId: 2,
    visualSimilarity: 92,
    spatialScore: 95,
    temporalScore: 98,
    confidenceScore: 94,
    reasoning: 'Strong multimodal match.',
    status: 'pending',
    createdAt: '2026-12-07T11:30:00Z',
    ...overrides,
  };
}

function makeSampleDispute(overrides: Partial<DisputeCase> = {}): DisputeCase {
  return {
    id: 50,
    matchId: 10,
    status: 'escalated',
    score: 35,
    handoffLocation: 'North Quad',
    disputeNote: 'Awaiting officer inspection',
    messages: [],
    createdAt: '2026-12-08T10:00:00Z',
    foundItemTitle: 'Sony Headphones',
    foundCaseCode: 'FD-902',
    lostCaseCode: 'LF-901',
    estimatedValueUsd: 350,
    ...overrides,
  };
}

describe('State Management, Error States, Debouncing & Image Optimization', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it('transitions feedReducer through load, error, preview report, and watchlist states', () => {
    const startState = feedReducer(
      { ...INITIAL_FEED_STATE, error: 'Previous error' },
      { type: 'LOAD_START' }
    );
    expect(startState.error).toBeNull();

    const errorState = feedReducer(startState, {
      type: 'LOAD_ERROR',
      error: 'Unable to reach PostgreSQL feed.',
    });
    expect(errorState.loading).toBe(false);
    expect(errorState.error).toBe('Unable to reach PostgreSQL feed.');

    const cleared = feedReducer(errorState, { type: 'CLEAR_ERROR' });
    expect(cleared.error).toBeNull();

    const lost = makeSampleItem({ id: 1, status: 'scanning', highValue: true });
    const found = makeSampleItem({
      id: 2,
      type: 'found',
      photoLocked: true,
      imageUrl: '',
      highValue: false,
    });
    const match = makeSampleMatch({ id: 10, lostItemId: 1, foundItemId: 2 });

    const loaded = feedReducer(cleared, {
      type: 'LOAD_SUCCESS',
      payload: {
        items: [lost, found],
        matches: [match],
        sessions: [],
        disputes: [],
        highValueItems: [lost],
        zones: [],
        profile: null,
        watchlistAlerts: [],
        analytics: {
          totalCases: 2,
          activeScanning: 1,
          highConfidenceMatches: 1,
          recoveredItems: 0,
          avgConfidenceScore: 94,
          disputeCount: 0,
        },
      },
    });
    expect(loaded.loading).toBe(false);
    expect(loaded.items).toHaveLength(2);

    const previewItem = makeSampleItem({ id: 3, highValue: true });
    const previewed = feedReducer(loaded, {
      type: 'ADD_PREVIEW_REPORT',
      item: previewItem,
      match: makeSampleMatch({ id: 11, confidenceScore: 82 }),
    });
    expect(previewed.items[0].id).toBe(3);
    expect(previewed.analytics.totalCases).toBe(3);
    expect(previewed.analytics.activeScanning).toBe(2);
    expect(previewed.analytics.highConfidenceMatches).toBe(2);

    const alert: WatchlistAlert = {
      id: 7,
      zoneId: 'alder-library',
      itemId: null,
      label: 'Library Watch',
      notifyLiveLocation: true,
      createdAt: '2026-12-08T10:00:00Z',
    };
    const withAlert = feedReducer(previewed, { type: 'ADD_WATCHLIST_ALERT', alert });
    expect(withAlert.watchlistAlerts).toHaveLength(1);
    const withoutAlert = feedReducer(withAlert, {
      type: 'REMOVE_WATCHLIST_ALERT',
      alertId: 7,
    });
    expect(withoutAlert.watchlistAlerts).toHaveLength(0);
  });

  it('unlocks sealed photos on passed verification and flags disputes on escalation', () => {
    const lost = makeSampleItem({ id: 1, type: 'lost', status: 'matched' });
    const found = makeSampleItem({
      id: 2,
      type: 'found',
      status: 'matched',
      photoLocked: true,
      imageUrl: '',
    });
    const match = makeSampleMatch({ id: 10, lostItemId: 1, foundItemId: 2 });

    const base = {
      ...INITIAL_FEED_STATE,
      loading: false,
      items: [lost, found],
      matches: [match],
      disputes: [makeSampleDispute({ id: 50, matchId: 10 })],
      analytics: {
        totalCases: 2,
        activeScanning: 0,
        highConfidenceMatches: 1,
        recoveredItems: 0,
        avgConfidenceScore: 94,
        disputeCount: 1,
      },
    };

    const passedSession: ActiveVerificationSession = {
      id: 88,
      isDemo: false,
      matchId: 10,
      status: 'passed',
      score: 91,
      questions: [],
      messages: [],
      currentQuestionIndex: 1,
      handoffType: 'security_desk',
      handoffLocation: 'North Quad Desk',
      handoffCode: 'NB-4821',
      unlockedImageUrl: '/src/assets/images/headphones.jpg',
    };

    const passedState = feedReducer(base, {
      type: 'APPLY_VERIFICATION_OUTCOME',
      match,
      session: passedSession,
    });

    const unlockedFound = passedState.items.find((i) => i.id === 2);
    expect(unlockedFound?.photoLocked).toBe(false);
    expect(unlockedFound?.status).toBe('recovered');
    expect(unlockedFound?.imageUrl).toBe('/src/assets/images/headphones.jpg');
    expect(passedState.matches[0].status).toBe('verified');
    expect(passedState.sessions).toHaveLength(1);
    expect(passedState.analytics.recoveredItems).toBe(2);

    const escalatedSession: ActiveVerificationSession = {
      id: 89,
      isDemo: false,
      matchId: 10,
      status: 'escalated',
      score: 25,
      questions: [],
      messages: [],
      currentQuestionIndex: 2,
      handoffType: 'security_desk',
      handoffLocation: 'North Quad Desk',
      handoffCode: null,
      unlockedImageUrl: null,
    };

    const escalatedState = feedReducer(base, {
      type: 'APPLY_VERIFICATION_OUTCOME',
      match,
      session: escalatedSession,
    });
    expect(escalatedState.matches[0].status).toBe('disputed');
    expect(escalatedState.analytics.disputeCount).toBe(2);

    const resolvedState = feedReducer(escalatedState, {
      type: 'RESOLVE_DISPUTE_OPTIMISTIC',
      disputeId: 50,
      resolution: 'approve_release',
    });
    expect(resolvedState.disputes).toHaveLength(0);
    expect(resolvedState.analytics.disputeCount).toBe(1);
    expect(resolvedState.analytics.recoveredItems).toBe(1);
  });

  it('debounces rapid invocations and cancels pending scheduled callbacks', async () => {
    vi.useFakeTimers();
    const scheduler = createDebouncedScheduler(200);
    const spy = vi.fn();

    scheduler.schedule(() => spy('a'));
    scheduler.schedule(() => spy('b'));
    scheduler.schedule(() => spy('c'));

    await vi.advanceTimersByTimeAsync(199);
    expect(spy).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(1);
    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy).toHaveBeenCalledWith('c');

    scheduler.schedule(() => spy('cancelled'));
    scheduler.cancel();
    await vi.advanceTimersByTimeAsync(250);
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it('calculates scaled dimensions, estimates base64 byte sizes, and skips tiny blobs safely', async () => {
    expect(computeTargetDimensions(4000, 2000, 1024)).toEqual({ width: 1024, height: 512 });
    expect(computeTargetDimensions(800, 600, 1024)).toEqual({ width: 800, height: 600 });
    expect(computeTargetDimensions(0, -10, 1024)).toEqual({ width: 1024, height: 1024 });

    expect(estimateBase64Bytes('')).toBe(0);
    expect(estimateBase64Bytes('SGVsbG8=')).toBe(5);

    class MockFileReader {
      result: string | ArrayBuffer | null = null;
      onloadend: (() => void) | null = null;
      onerror: (() => void) | null = null;
      readAsDataURL(blob: Blob) {
        this.result = `data:${blob.type || 'image/jpeg'};base64,SGVsbG8=`;
        this.onloadend?.();
      }
    }
    vi.stubGlobal('FileReader', MockFileReader);

    const tinyBlob = new Blob(['Hello'], { type: 'image/jpeg' });
    const res = await compressImageBlob(tinyBlob);
    expect(res.wasCompressed).toBe(false);
    expect(res.base64).toBe('SGVsbG8=');
    expect(res.mimeType).toBe('image/jpeg');
  });

  it('guards fetchWithTimeout against HTTP JSON errors and AbortError timeouts', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ ok: true, count: 4 }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      )
    );
    const ok = await fetchWithTimeout<{ ok: boolean; count: number }>('/api/feed', {
      token: 'jwt-123',
    });
    expect(ok).toEqual({ ok: true, count: 4 });

    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ error: 'Authentication required.' }), {
          status: 401,
          headers: { 'Content-Type': 'application/json' },
        })
      )
    );
    await expect(fetchWithTimeout('/api/profile')).rejects.toMatchObject({
      name: 'ApiClientError',
      status: 401,
      message: 'Authentication required.',
      isTimeout: false,
    });

    const abortErr = new Error('The operation was aborted');
    abortErr.name = 'AbortError';
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(abortErr));
    await expect(fetchWithTimeout('/api/slow', { timeoutMs: 50 })).rejects.toMatchObject<
      Partial<ApiClientError>
    >({
      status: 408,
      isTimeout: true,
    });
  });

  it('builds static fallback feed with sealed found items and completes local verification cleanly', () => {
    const fallback = buildClientFallbackFeed();
    expect(fallback.items.length).toBeGreaterThanOrEqual(5);
    const sealedFound = fallback.items.find((i) => i.type === 'found' && i.photoLocked);
    expect(sealedFound).toBeDefined();
    expect(sealedFound?.imageUrl).toBe('');

    const tags = buildClientVisionFallback({
      type: 'lost',
      description: 'Matte black Sony headphones near Alder Library',
    });
    expect(tags.brand).toBe('Sony');
    expect(tags.usedFallback).toBe(true);

    const firstMatch = fallback.matches[0];
    const foundMatchItem = fallback.items.find((i) => i.id === firstMatch.foundItemId);
    let session = startLocalVerificationSession({ match: firstMatch, foundItem: foundMatchItem });
    expect(session.status).toBe('in_progress');
    expect(session.questions.length).toBeGreaterThan(0);

    session = answerLocalVerificationSession({
      session,
      foundItem: foundMatchItem,
      answerText: 'Teal geometric mountain sticker inside the right hinge',
    });
    session = answerLocalVerificationSession({
      session,
      foundItem: foundMatchItem,
      answerText: 'Spiral notebook and architecture books on the wooden desk',
    });
    expect(session.status).toBe('passed');
    expect(session.handoffCode).toBeTruthy();
  });
});
