import type { VisionIntakeResult } from '../agents/geminiService';
import type {
  ActiveVerificationSession,
  DetectiveItem,
  DetectiveMatch,
  FeedPayload,
  UserProfile,
  WatchlistAlert,
} from '../types';
import { buildPayloadCacheKey, TimedResponseCache } from './cache';

const DEFAULT_TIMEOUT_MS = 12_000;
const AI_INTAKE_TIMEOUT_MS = 24_000;

/** Typed error surfaced by HTTP requests with status code and timeout distinction. */
export class ApiClientError extends Error {
  readonly status: number;
  readonly isTimeout: boolean;

  constructor(message: string, status = 500, isTimeout = false) {
    super(message);
    this.name = 'ApiClientError';
    this.status = status;
    this.isTimeout = isTimeout;
  }
}

export interface RequestWithTimeoutOptions extends RequestInit {
  timeoutMs?: number;
  token?: string | null;
}

const intakeAnalysisCache = new TimedResponseCache<VisionIntakeResult>({
  ttlMs: 5 * 60 * 1000,
  maxEntries: 40,
});

/**
 * Executes a `fetch` call guarded by an `AbortController` timeout and standardized JSON error parsing.
 */
export async function fetchWithTimeout<T>(
  url: string,
  options: RequestWithTimeoutOptions = {}
): Promise<T> {
  const { timeoutMs = DEFAULT_TIMEOUT_MS, token, headers: rawHeaders, ...rest } = options;
  const controller = new AbortController();
  const timerId = setTimeout(() => controller.abort(), timeoutMs);

  const headers = new Headers(rawHeaders);
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  if (rest.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  try {
    const response = await fetch(url, {
      ...rest,
      headers,
      signal: controller.signal,
    });

    const text = await response.text();
    let parsed: Record<string, unknown> = {};
    if (text) {
      try {
        parsed = JSON.parse(text) as Record<string, unknown>;
      } catch {
        parsed = {};
      }
    }

    if (!response.ok) {
      const serverMsg =
        typeof parsed.error === 'string' && parsed.error.trim()
          ? parsed.error
          : `Request failed with status ${response.status}.`;
      throw new ApiClientError(serverMsg, response.status, false);
    }

    return parsed as unknown as T;
  } catch (err: unknown) {
    if (err instanceof ApiClientError) {
      throw err;
    }
    if (err instanceof Error && err.name === 'AbortError') {
      throw new ApiClientError('Request timed out. Please try again.', 408, true);
    }
    throw new ApiClientError(
      err instanceof Error ? err.message : 'Network connection failed.',
      0,
      false
    );
  } finally {
    clearTimeout(timerId);
  }
}

export interface IntakeAnalysisPayload {
  type: 'lost' | 'found';
  description: string;
  imageBase64?: string;
  imageMimeType?: string;
}

/**
 * Analyzes an intake description and optional compressed photo, caching identical requests.
 */
export async function analyzeIntakeCached(payload: IntakeAnalysisPayload): Promise<VisionIntakeResult> {
  const imageDigest = payload.imageBase64
    ? `${payload.imageBase64.length}:${payload.imageBase64.slice(0, 32)}:${payload.imageBase64.slice(-24)}`
    : '';
  const key = buildPayloadCacheKey([
    payload.type,
    payload.description.trim().toLowerCase(),
    payload.imageMimeType,
    imageDigest,
  ]);

  const cached = intakeAnalysisCache.get(key);
  if (cached) {
    return cached;
  }

  const data = await fetchWithTimeout<{ analysis: VisionIntakeResult }>('/api/intake/analyze', {
    method: 'POST',
    body: JSON.stringify(payload),
    timeoutMs: AI_INTAKE_TIMEOUT_MS,
  });

  intakeAnalysisCache.set(key, data.analysis);
  return data.analysis;
}

export function clearIntakeAnalysisCache(): void {
  intakeAnalysisCache.clear();
}

export function fetchFeedApi(token: string | null): Promise<FeedPayload> {
  return fetchWithTimeout<FeedPayload>('/api/feed', { token });
}

export function saveProfileApi(
  token: string,
  updates: {
    displayName: string;
    campusId: string;
    department: string;
    phone: string;
    bio: string;
    avatarColor: string;
    preferredHandoff: 'smart_locker' | 'security_desk' | 'supervised_meetup';
  }
): Promise<{ profile: UserProfile }> {
  return fetchWithTimeout<{ profile: UserProfile }>('/api/profile', {
    method: 'PUT',
    token,
    body: JSON.stringify(updates),
  });
}

export function createWatchlistAlertApi(
  token: string,
  payload: { zoneId: string; label: string; notifyLiveLocation: boolean }
): Promise<{ alert: WatchlistAlert }> {
  return fetchWithTimeout<{ alert: WatchlistAlert }>('/api/watchlist', {
    method: 'POST',
    token,
    body: JSON.stringify(payload),
  });
}

export function deleteWatchlistAlertApi(token: string, alertId: number): Promise<{ ok: boolean }> {
  return fetchWithTimeout<{ ok: boolean }>(`/api/watchlist/${alertId}`, {
    method: 'DELETE',
    token,
  });
}

export interface SubmitItemPayload {
  type: 'lost' | 'found';
  description: string;
  imageUrl: string;
  imageBase64?: string;
  imageMimeType?: string;
  locationZone: string;
  locationName: string;
  latitude: number;
  longitude: number;
  occurredAt: string;
  preAnalyzed?: VisionIntakeResult;
}

export function submitItemApi(
  token: string,
  payload: SubmitItemPayload
): Promise<{ item: DetectiveItem; matches: DetectiveMatch[] }> {
  return fetchWithTimeout<{ item: DetectiveItem; matches: DetectiveMatch[] }>('/api/items', {
    method: 'POST',
    token,
    body: JSON.stringify(payload),
    timeoutMs: AI_INTAKE_TIMEOUT_MS,
  });
}

export function startVerificationApi(
  token: string,
  matchId: number
): Promise<{ session: ActiveVerificationSession; unlockedImageUrl?: string | null }> {
  return fetchWithTimeout('/api/verifications/start', {
    method: 'POST',
    token,
    body: JSON.stringify({ matchId }),
  });
}

export function answerVerificationApi(
  token: string,
  sessionId: number | string,
  answerText: string
): Promise<{ session: ActiveVerificationSession; unlockedImageUrl?: string | null }> {
  return fetchWithTimeout(`/api/verifications/${sessionId}/answer`, {
    method: 'POST',
    token,
    body: JSON.stringify({ answerText }),
  });
}

export function startDemoVerificationApi(
  matchId: number
): Promise<{ session: ActiveVerificationSession }> {
  return fetchWithTimeout('/api/demo/verify/start', {
    method: 'POST',
    body: JSON.stringify({ matchId }),
  });
}

export function answerDemoVerificationApi(
  sessionId: number | string,
  answerText: string
): Promise<{ session: ActiveVerificationSession }> {
  return fetchWithTimeout('/api/demo/verify/answer', {
    method: 'POST',
    body: JSON.stringify({ sessionId, answerText }),
  });
}

export function resolveDisputeApi(
  token: string,
  disputeId: number,
  resolution: 'approve_release' | 'reject_claim'
): Promise<{ session: ActiveVerificationSession }> {
  return fetchWithTimeout(`/api/admin/disputes/${disputeId}/resolve`, {
    method: 'POST',
    token,
    body: JSON.stringify({ resolution }),
  });
}

export function authenticateUserApi(
  mode: 'login' | 'signup',
  body: Record<string, string | undefined>
): Promise<{ token: string; user: UserProfile }> {
  const endpoint = mode === 'login' ? '/api/auth/login' : '/api/auth/register';
  return fetchWithTimeout<{ token: string; user: UserProfile }>(endpoint, {
    method: 'POST',
    body: JSON.stringify(body),
  });
}
