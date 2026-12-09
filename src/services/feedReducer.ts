import type {
  ActiveVerificationSession,
  DetectiveItem,
  DetectiveMatch,
  DisputeCase,
  FeedAnalytics,
  FeedPayload,
  RecoverySessionSummary,
  UserProfile,
  WatchlistAlert,
} from '../types';

/** Centralized client state for feed cases, matches, disputes, alerts, and user profile. */
export interface FeedState {
  loading: boolean;
  error: string | null;
  items: DetectiveItem[];
  matches: DetectiveMatch[];
  sessions: RecoverySessionSummary[];
  disputes: DisputeCase[];
  highValueItems: DetectiveItem[];
  profile: UserProfile | null;
  watchlistAlerts: WatchlistAlert[];
  analytics: FeedAnalytics;
}

export const INITIAL_FEED_STATE: FeedState = {
  loading: true,
  error: null,
  items: [],
  matches: [],
  sessions: [],
  disputes: [],
  highValueItems: [],
  profile: null,
  watchlistAlerts: [],
  analytics: {
    totalCases: 0,
    activeScanning: 0,
    highConfidenceMatches: 0,
    recoveredItems: 0,
    avgConfidenceScore: 0,
    disputeCount: 0,
  },
};

export type FeedAction =
  | { type: 'LOAD_START' }
  | { type: 'LOAD_SUCCESS'; payload: FeedPayload }
  | { type: 'LOAD_ERROR'; error: string }
  | { type: 'CLEAR_ERROR' }
  | { type: 'SET_PROFILE'; profile: UserProfile | null }
  | { type: 'ADD_WATCHLIST_ALERT'; alert: WatchlistAlert }
  | { type: 'REMOVE_WATCHLIST_ALERT'; alertId: number }
  | { type: 'ADD_PREVIEW_REPORT'; item: DetectiveItem; match?: DetectiveMatch | null }
  | {
      type: 'APPLY_VERIFICATION_OUTCOME';
      match: DetectiveMatch;
      session: ActiveVerificationSession;
    }
  | {
      type: 'RESOLVE_DISPUTE_OPTIMISTIC';
      disputeId: number;
      resolution: 'approve_release' | 'reject_claim';
    };

/**
 * Pure state reducer governing feed loading, optimistic previews, verification unlocks, and dispute resolution.
 */
export function feedReducer(state: FeedState, action: FeedAction): FeedState {
  switch (action.type) {
    case 'LOAD_START':
      return {
        ...state,
        error: null,
      };

    case 'LOAD_SUCCESS':
      return {
        ...state,
        loading: false,
        error: null,
        items: action.payload.items,
        matches: action.payload.matches,
        sessions: action.payload.sessions || [],
        disputes: action.payload.disputes || [],
        highValueItems: action.payload.highValueItems || [],
        analytics: action.payload.analytics,
        profile: action.payload.profile || null,
        watchlistAlerts: action.payload.watchlistAlerts || [],
      };

    case 'LOAD_ERROR':
      return {
        ...state,
        loading: false,
        error: action.error,
      };

    case 'CLEAR_ERROR':
      return {
        ...state,
        error: null,
      };

    case 'SET_PROFILE':
      return {
        ...state,
        profile: action.profile,
      };

    case 'ADD_WATCHLIST_ALERT':
      return {
        ...state,
        watchlistAlerts: [action.alert, ...state.watchlistAlerts],
      };

    case 'REMOVE_WATCHLIST_ALERT':
      return {
        ...state,
        watchlistAlerts: state.watchlistAlerts.filter((a) => a.id !== action.alertId),
      };

    case 'ADD_PREVIEW_REPORT': {
      const nextItems = [action.item, ...state.items];
      const nextMatches = action.match ? [action.match, ...state.matches] : state.matches;
      const nextHighValue = action.item.highValue
        ? [action.item, ...state.highValueItems]
        : state.highValueItems;

      return {
        ...state,
        items: nextItems,
        matches: nextMatches,
        highValueItems: nextHighValue,
        analytics: {
          ...state.analytics,
          totalCases: state.analytics.totalCases + 1,
          activeScanning:
            action.item.status === 'scanning'
              ? state.analytics.activeScanning + 1
              : state.analytics.activeScanning,
          highConfidenceMatches:
            action.match && action.match.confidenceScore >= 75
              ? state.analytics.highConfidenceMatches + 1
              : state.analytics.highConfidenceMatches,
        },
      };
    }

    case 'APPLY_VERIFICATION_OUTCOME': {
      const { match, session } = action;
      if (session.status === 'passed' && session.unlockedImageUrl) {
        return {
          ...state,
          items: state.items.map((item) => {
            if (item.id === match.foundItemId) {
              return {
                ...item,
                status: 'recovered',
                photoLocked: false,
                imageUrl: session.unlockedImageUrl || item.imageUrl,
              };
            }
            if (item.id === match.lostItemId) {
              return { ...item, status: 'recovered' };
            }
            return item;
          }),
          matches: state.matches.map((m) =>
            m.id === match.id ? { ...m, status: 'verified' } : m
          ),
          sessions: [
            {
              id: Number(session.id) || Date.now(),
              matchId: match.id,
              status: 'passed',
              score: session.score,
              handoffType: session.handoffType,
              handoffLocation: session.handoffLocation,
              handoffCode: session.handoffCode,
              unlockedAt: new Date().toISOString(),
            },
            ...state.sessions,
          ],
          analytics: {
            ...state.analytics,
            recoveredItems: state.analytics.recoveredItems + 2,
          },
        };
      }

      if (session.status === 'escalated') {
        return {
          ...state,
          matches: state.matches.map((m) =>
            m.id === match.id ? { ...m, status: 'disputed' } : m
          ),
          analytics: {
            ...state.analytics,
            disputeCount: state.analytics.disputeCount + 1,
          },
        };
      }

      return state;
    }

    case 'RESOLVE_DISPUTE_OPTIMISTIC':
      return {
        ...state,
        disputes: state.disputes.filter((d) => d.id !== action.disputeId),
        analytics: {
          ...state.analytics,
          disputeCount: Math.max(0, state.analytics.disputeCount - 1),
          recoveredItems:
            action.resolution === 'approve_release'
              ? state.analytics.recoveredItems + 1
              : state.analytics.recoveredItems,
        },
      };

    default:
      return state;
  }
}
