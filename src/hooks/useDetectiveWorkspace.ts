import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import type { VisionIntakeResult } from '../agents/geminiService';
import { buildDeterministicEmbedding, rankMatchesForItem } from '../agents/matchingLogic';
import { generateHandoffCode } from '../agents/verificationLogic';
import { findNearestZone } from '../data/campusZones';
import {
  answerLocalVerificationSession,
  buildClientFallbackFeed,
  buildClientVisionFallback,
  startLocalVerificationSession,
} from '../data/fallbackFeed';
import {
  ApiClientError,
  analyzeIntakeCached,
  answerDemoVerificationApi,
  answerVerificationApi,
  createWatchlistAlertApi,
  deleteWatchlistAlertApi,
  fetchFeedApi,
  resolveDisputeApi,
  saveProfileApi,
  startDemoVerificationApi,
  startVerificationApi,
  submitItemApi,
  type IntakeAnalysisPayload,
  type SubmitItemPayload,
} from '../services/apiClient';
import { feedReducer, INITIAL_FEED_STATE } from '../services/feedReducer';
import { getErrorMessage } from '../services/validation';
import type {
  ActiveVerificationSession,
  DetectiveItem,
  DetectiveMatch,
  RecoverySessionSummary,
  UserProfile,
} from '../types';

export interface RecoveryPassPayload {
  match: DetectiveMatch;
  handoffCode: string;
  handoffLocation: string;
  handoffType: string;
}

/**
 * Central workspace hook coordinating authentication state (in-memory token),
 * feed synchronization, report submission, verification sessions, and dispute resolution.
 */
export function useDetectiveWorkspace() {
  const [state, dispatch] = useReducer(feedReducer, INITIAL_FEED_STATE);
  // Server-verified session token held strictly in memory (never localStorage/sessionStorage)
  const [authToken, setAuthToken] = useState<string | null>(null);
  const [authUser, setAuthUser] = useState<UserProfile | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);

  const [activeMatch, setActiveMatch] = useState<DetectiveMatch | null>(null);
  const [activeSession, setActiveSession] = useState<ActiveVerificationSession | null>(null);
  const [verifyingSubmit, setVerifyingSubmit] = useState(false);
  const [verifyError, setVerifyError] = useState<string | null>(null);
  const [recoveryPassData, setRecoveryPassData] = useState<RecoveryPassPayload | null>(null);
  const localMatchIdsRef = useRef<Set<number>>(new Set());

  const loadFeed = useCallback(async (token: string | null) => {
    dispatch({ type: 'LOAD_START' });
    try {
      const payload = await fetchFeedApi(token);
      dispatch({ type: 'LOAD_SUCCESS', payload });
    } catch (err: unknown) {
      if (err instanceof ApiClientError && (err.status === 404 || err.status === 0)) {
        dispatch({ type: 'LOAD_SUCCESS', payload: buildClientFallbackFeed() });
        return;
      }
      dispatch({
        type: 'LOAD_ERROR',
        error: getErrorMessage(err, 'Unable to connect to Lost & Found server.'),
      });
    }
  }, []);

  useEffect(() => {
    void loadFeed(authToken);
  }, [authToken, loadFeed]);

  const itemById = useMemo(
    () => new Map(state.items.map((item) => [item.id, item])),
    [state.items]
  );

  const activeHighMatches = useMemo(
    () => state.matches.filter((m) => m.confidenceScore >= 75 && m.status !== 'rejected'),
    [state.matches]
  );

  const handleOpenAuth = useCallback(() => {
    setAuthModalOpen(true);
  }, []);

  const handleCloseAuth = useCallback(() => {
    setAuthModalOpen(false);
  }, []);

  const handleAuthSuccess = useCallback((token: string, loggedInUser: UserProfile) => {
    setAuthToken(token);
    setAuthUser(loggedInUser);
    dispatch({ type: 'SET_PROFILE', profile: loggedInUser });
    setAuthModalOpen(false);
  }, []);

  const handleSignOut = useCallback(() => {
    setAuthToken(null);
    setAuthUser(null);
  }, []);

  const handleSaveProfile = useCallback(
    async (updates: {
      displayName: string;
      campusId: string;
      department: string;
      phone: string;
      bio: string;
      avatarColor: string;
      preferredHandoff: 'smart_locker' | 'security_desk' | 'supervised_meetup';
    }) => {
      if (authToken) {
        const data = await saveProfileApi(authToken, updates);
        dispatch({ type: 'SET_PROFILE', profile: data.profile });
        setAuthUser(data.profile);
        return;
      }

      const fallbackProfile: UserProfile = state.profile
        ? { ...state.profile, ...updates }
        : {
            id: 0,
            uid: 'preview-user',
            email: 'member@campus.local',
            role: 'member',
            verifiedPerson: true,
            recoveriesCount: 0,
            isPreview: true,
            ...updates,
          };
      dispatch({ type: 'SET_PROFILE', profile: fallbackProfile });
    },
    [authToken, state.profile]
  );

  const handleAddWatchlistAlert = useCallback(
    async (zoneId: string, label: string) => {
      if (authToken) {
        try {
          const data = await createWatchlistAlertApi(authToken, {
            zoneId,
            label,
            notifyLiveLocation: true,
          });
          if (data.alert) {
            dispatch({ type: 'ADD_WATCHLIST_ALERT', alert: data.alert });
          }
        } catch {
          // Ignore transient alert subscription errors cleanly
        }
        return;
      }

      dispatch({
        type: 'ADD_WATCHLIST_ALERT',
        alert: {
          id: Date.now(),
          zoneId,
          itemId: null,
          label,
          notifyLiveLocation: true,
          createdAt: new Date().toISOString(),
        },
      });
    },
    [authToken]
  );

  const handleRemoveWatchlistAlert = useCallback(
    async (alertId: number) => {
      if (authToken) {
        try {
          await deleteWatchlistAlertApi(authToken, alertId);
        } catch {
          return;
        }
      }
      dispatch({ type: 'REMOVE_WATCHLIST_ALERT', alertId });
    },
    [authToken]
  );

  const handleToggleWatchZone = useCallback(
    async (zoneId: string, label: string) => {
      const existing = state.watchlistAlerts.find((a) => a.zoneId === zoneId);
      if (existing) {
        await handleRemoveWatchlistAlert(existing.id);
      } else {
        await handleAddWatchlistAlert(zoneId, label);
      }
    },
    [state.watchlistAlerts, handleAddWatchlistAlert, handleRemoveWatchlistAlert]
  );

  const handleAnalyzeVision = useCallback(
    async (payload: IntakeAnalysisPayload): Promise<VisionIntakeResult> => {
      try {
        return await analyzeIntakeCached(payload);
      } catch (err: unknown) {
        if (err instanceof ApiClientError && (err.status === 404 || err.status === 0)) {
          return buildClientVisionFallback({
            type: payload.type,
            description: payload.description,
          });
        }
        throw err;
      }
    },
    []
  );

  const handleSubmitReport = useCallback(
    async (payload: SubmitItemPayload, onComplete?: () => void) => {
      if (authToken) {
        await submitItemApi(authToken, payload);
        await loadFeed(authToken);
        onComplete?.();
        return;
      }

      const previewId = Date.now();
      const analysis = payload.preAnalyzed;
      const newItem: DetectiveItem = {
        id: previewId,
        caseCode: `${payload.type === 'lost' ? 'LF' : 'FD'}-${Math.floor(5000 + Math.random() * 4000)}`,
        userId: state.profile?.id || 0,
        type: payload.type,
        status: 'scanning',
        title: analysis?.title || payload.description.slice(0, 48),
        description: payload.description,
        category: analysis?.category || 'Personal Belonging',
        brand: analysis?.brand || 'Reported',
        primaryColor: analysis?.primaryColor || 'Dark',
        secondaryColor: analysis?.secondaryColor || 'None',
        distinguishingMarks: analysis?.distinguishingMarks || '',
        serialNumber: '',
        condition: analysis?.condition || 'Good',
        estimatedValueUsd: analysis?.estimatedValueUsd || 120,
        highValue: Boolean(analysis?.highValue),
        aiTags: analysis?.aiTags || ['Intake', payload.locationZone],
        imageUrl: payload.type === 'found' ? '' : payload.imageUrl,
        photoLocked: payload.type === 'found',
        locationZone: payload.locationZone,
        locationName: payload.locationName,
        latitude: payload.latitude,
        longitude: payload.longitude,
        occurredAt: payload.occurredAt,
        createdAt: new Date().toISOString(),
        isPreview: true,
        reporter: state.profile
          ? {
              displayName: state.profile.displayName,
              department: state.profile.department,
              maskedCampusId: state.profile.campusId,
              avatarColor: state.profile.avatarColor,
              verifiedPerson: state.profile.verifiedPerson,
              recoveriesCount: state.profile.recoveriesCount,
              role: state.profile.role,
            }
          : undefined,
      };

      const sourceSummary = `${newItem.title} ${newItem.category} ${newItem.brand} ${newItem.primaryColor} ${newItem.description}`;
      const sourceVec = buildDeterministicEmbedding(sourceSummary, 768);
      const poolCandidates = state.items.map((i) => ({
        id: i.id,
        caseCode: i.caseCode,
        type: i.type,
        title: i.title,
        category: i.category,
        brand: i.brand,
        primaryColor: i.primaryColor,
        locationZone: i.locationZone,
        locationName: i.locationName,
        latitude: i.latitude,
        longitude: i.longitude,
        occurredAt: new Date(i.occurredAt),
        embedding: buildDeterministicEmbedding(
          `${i.title} ${i.category} ${i.brand} ${i.primaryColor} ${i.aiTags.join(' ')} ${i.description}`,
          768
        ),
      }));

      const ranked = rankMatchesForItem(
        {
          id: newItem.id,
          caseCode: newItem.caseCode,
          type: newItem.type,
          title: newItem.title,
          category: newItem.category,
          brand: newItem.brand,
          primaryColor: newItem.primaryColor,
          locationZone: newItem.locationZone,
          locationName: newItem.locationName,
          latitude: newItem.latitude,
          longitude: newItem.longitude,
          occurredAt: new Date(newItem.occurredAt),
          embedding: sourceVec,
        },
        poolCandidates,
        55
      );

      let previewMatch: DetectiveMatch | null = null;
      if (ranked.length > 0 && ranked[0].confidenceScore >= 75) {
        newItem.status = 'matched';
        const top = ranked[0];
        previewMatch = {
          id: Date.now() + 1,
          lostItemId: top.lostItemId,
          foundItemId: top.foundItemId,
          confidenceScore: top.confidenceScore,
          visualSimilarity: top.visualSimilarity,
          spatialScore: top.spatialScore,
          temporalScore: top.temporalScore,
          reasoning: top.reasoning,
          status: 'pending',
          createdAt: new Date().toISOString(),
        };
        localMatchIdsRef.current.add(previewMatch.id);
      }

      dispatch({ type: 'ADD_PREVIEW_REPORT', item: newItem, match: previewMatch });
      onComplete?.();
    },
    [authToken, loadFeed, state.items, state.profile]
  );

  const handleStartVerification = useCallback(
    async (match: DetectiveMatch) => {
      setVerifyError(null);
      setActiveMatch(match);
      const foundItem = itemById.get(match.foundItemId);

      if (localMatchIdsRef.current.has(match.id)) {
        setActiveSession(startLocalVerificationSession({ match, foundItem }));
        return;
      }

      try {
        if (authToken) {
          const data = await startVerificationApi(authToken, match.id);
          setActiveSession({
            ...data.session,
            isDemo: false,
            unlockedImageUrl: data.unlockedImageUrl || null,
          });
        } else {
          const data = await startDemoVerificationApi(match.id);
          setActiveSession({
            ...data.session,
            isDemo: true,
          });
        }
      } catch (err: unknown) {
        if (err instanceof ApiClientError && (err.status === 404 || err.status === 0)) {
          setActiveSession(startLocalVerificationSession({ match, foundItem }));
          return;
        }
        setVerifyError(getErrorMessage(err, 'Verification startup failed.'));
      }
    },
    [authToken, itemById]
  );

  const handleSubmitVerificationAnswer = useCallback(
    async (answerText: string) => {
      if (!activeSession) return;
      setVerifyingSubmit(true);
      setVerifyError(null);
      const isLocalSession = String(activeSession.id).startsWith('local-');
      const foundItem = activeMatch ? itemById.get(activeMatch.foundItemId) : undefined;

      try {
        if (isLocalSession) {
          const updated = answerLocalVerificationSession({
            session: activeSession,
            foundItem,
            answerText,
          });
          setActiveSession(updated);
          if (activeMatch) {
            dispatch({
              type: 'APPLY_VERIFICATION_OUTCOME',
              match: activeMatch,
              session: updated,
            });
          }
          return;
        }

        if (!activeSession.isDemo && authToken) {
          const data = await answerVerificationApi(authToken, activeSession.id, answerText);
          setActiveSession({
            ...data.session,
            isDemo: false,
            unlockedImageUrl: data.unlockedImageUrl || null,
          });
          await loadFeed(authToken);
        } else {
          const data = await answerDemoVerificationApi(activeSession.id, answerText);
          const updated: ActiveVerificationSession = { ...data.session, isDemo: true };
          setActiveSession(updated);
          if (activeMatch) {
            dispatch({
              type: 'APPLY_VERIFICATION_OUTCOME',
              match: activeMatch,
              session: updated,
            });
          }
        }
      } catch (err: unknown) {
        if (err instanceof ApiClientError && (err.status === 404 || err.status === 0)) {
          const updated = answerLocalVerificationSession({
            session: activeSession,
            foundItem,
            answerText,
          });
          setActiveSession(updated);
          if (activeMatch) {
            dispatch({
              type: 'APPLY_VERIFICATION_OUTCOME',
              match: activeMatch,
              session: updated,
            });
          }
          return;
        }
        setVerifyError(getErrorMessage(err, 'Verification evaluation failed.'));
      } finally {
        setVerifyingSubmit(false);
      }
    },
    [activeMatch, activeSession, authToken, itemById, loadFeed]
  );

  const handleCloseVerification = useCallback(() => {
    setActiveMatch(null);
    setActiveSession(null);
    setVerifyError(null);
  }, []);

  const handleResolveDispute = useCallback(
    async (disputeId: number, resolution: 'approve_release' | 'reject_claim') => {
      if (authToken) {
        await resolveDisputeApi(authToken, disputeId, resolution);
        await loadFeed(authToken);
      } else {
        dispatch({ type: 'RESOLVE_DISPUTE_OPTIMISTIC', disputeId, resolution });
      }
    },
    [authToken, loadFeed]
  );

  const handleOpenRecoveryPass = useCallback(
    (match: DetectiveMatch, sessionSummary?: RecoverySessionSummary) => {
      const found = itemById.get(match.foundItemId);
      const zone = found
        ? findNearestZone(found.latitude, found.longitude)
        : findNearestZone(37.8719, -122.2595);

      setRecoveryPassData({
        match,
        handoffCode: sessionSummary?.handoffCode || generateHandoffCode(match.id, 713),
        handoffLocation: sessionSummary?.handoffLocation || zone.handoffSpot,
        handoffType:
          sessionSummary?.handoffType || (found?.highValue ? 'security_desk' : 'smart_locker'),
      });
    },
    [itemById]
  );

  const handleOpenPassFromVerification = useMemo(() => {
    if (!activeMatch || !activeSession?.handoffCode) return undefined;
    return () => {
      const matchRef = activeMatch;
      const code = activeSession.handoffCode!;
      const loc = activeSession.handoffLocation;
      const hType = activeSession.handoffType;
      setActiveMatch(null);
      setActiveSession(null);
      setRecoveryPassData({
        match: matchRef,
        handoffCode: code,
        handoffLocation: loc,
        handoffType: hType,
      });
    };
  }, [activeMatch, activeSession]);

  return {
    state,
    authToken,
    authUser,
    authModalOpen,
    activeMatch,
    activeSession,
    verifyingSubmit,
    verifyError,
    recoveryPassData,
    itemById,
    activeHighMatches,
    handleOpenAuth,
    handleCloseAuth,
    handleAuthSuccess,
    handleSignOut,
    handleSaveProfile,
    handleAddWatchlistAlert,
    handleRemoveWatchlistAlert,
    handleToggleWatchZone,
    handleAnalyzeVision,
    handleSubmitReport,
    handleStartVerification,
    handleSubmitVerificationAnswer,
    handleCloseVerification,
    handleResolveDispute,
    handleOpenRecoveryPass,
    handleOpenPassFromVerification,
    closeRecoveryPass: useCallback(() => setRecoveryPassData(null), []),
  };
}
