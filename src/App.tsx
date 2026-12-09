import { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import { Bell, Crosshair, MapPin, ShieldCheck, X } from 'lucide-react';
import { auth, googleAuthProvider } from './lib/firebase';
import { Campus3DScene } from './components/Campus3DScene';
import { IntakeForm } from './components/IntakeForm';
import { LiveFeed } from './components/LiveFeed';
import { ProfileView } from './components/ProfileView';
import { RecoveryPassModal } from './components/RecoveryPassModal';
import { SecurityPortal } from './components/SecurityPortal';
import { VerificationModal } from './components/VerificationModal';
import { useLiveLocation } from './hooks/useLiveLocation';
import { buildDeterministicEmbedding, rankMatchesForItem } from './agents/matchingLogic';
import { generateHandoffCode } from './agents/verificationLogic';
import { findNearestZone } from './data/campusZones';
import { formatDistanceMeters } from './agents/locationLogic';
import type { VisionIntakeResult } from './agents/geminiService';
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
} from './types';

type ActiveView = 'feed' | 'map' | 'intake' | 'security' | 'profile';

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [activeView, setActiveView] = useState<ActiveView>('feed');
  const [loading, setLoading] = useState(true);
  const [feedError, setFeedError] = useState<string | null>(null);

  const [items, setItems] = useState<DetectiveItem[]>([]);
  const [matches, setMatches] = useState<DetectiveMatch[]>([]);
  const [sessions, setSessions] = useState<RecoverySessionSummary[]>([]);
  const [disputes, setDisputes] = useState<DisputeCase[]>([]);
  const [highValueItems, setHighValueItems] = useState<DetectiveItem[]>([]);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [watchlistAlerts, setWatchlistAlerts] = useState<WatchlistAlert[]>([]);
  const [alertsDrawerOpen, setAlertsDrawerOpen] = useState(false);

  const [analytics, setAnalytics] = useState<FeedAnalytics>({
    totalCases: 0,
    activeScanning: 0,
    highConfidenceMatches: 0,
    recoveredItems: 0,
    avgConfidenceScore: 0,
    disputeCount: 0,
  });

  const [selectedZoneId, setSelectedZoneId] = useState<string | null>(null);

  // Current Location & Live GPS hook
  const { location: liveLocation, toggleLiveLocation, refreshCurrentLocation } = useLiveLocation();

  // Verification modal state
  const [activeMatch, setActiveMatch] = useState<DetectiveMatch | null>(null);
  const [activeSession, setActiveSession] = useState<ActiveVerificationSession | null>(null);
  const [verifyingSubmit, setVerifyingSubmit] = useState(false);
  const [verifyError, setVerifyError] = useState<string | null>(null);

  // Recovery Pass modal state
  const [recoveryPassData, setRecoveryPassData] = useState<{
    match: DetectiveMatch;
    handoffCode: string;
    handoffLocation: string;
    handoffType: string;
  } | null>(null);

  const navigateView = useCallback((view: ActiveView) => {
    setActiveView(view);
    window.scrollTo({ top: 0, behavior: 'instant' });
  }, []);

  const loadFeed = useCallback(async (currentUser: User | null) => {
    setFeedError(null);
    try {
      const headers: Record<string, string> = {};
      if (currentUser) {
        const token = await currentUser.getIdToken();
        headers.Authorization = `Bearer ${token}`;
      }
      const res = await fetch('/api/feed', { headers });
      if (!res.ok) {
        throw new Error('Failed to load Lost & Found feed.');
      }
      const data = (await res.json()) as FeedPayload;
      setItems(data.items);
      setMatches(data.matches);
      setSessions(data.sessions || []);
      setDisputes(data.disputes);
      setHighValueItems(data.highValueItems);
      setAnalytics(data.analytics);
      setProfile(data.profile || null);
      setWatchlistAlerts(data.watchlistAlerts || []);
    } catch (err: any) {
      setFeedError(err.message || 'Unable to connect to Lost & Found server.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      if (nextUser) {
        try {
          const token = await nextUser.getIdToken();
          await fetch('/api/auth/sync', {
            method: 'POST',
            headers: { Authorization: `Bearer ${token}` },
          });
        } catch {
          // Non-fatal profile sync
        }
      }
      await loadFeed(nextUser);
    });
    return () => unsubscribe();
  }, [loadFeed]);

  const handleSignIn = async () => {
    try {
      await signInWithPopup(auth, googleAuthProvider);
    } catch (err: any) {
      setFeedError(err.message || 'Google sign-in failed.');
    }
  };

  const handleSignOut = async () => {
    await signOut(auth);
  };

  const handleSaveProfile = async (updates: {
    displayName: string;
    campusId: string;
    department: string;
    phone: string;
    bio: string;
    avatarColor: string;
    preferredHandoff: 'smart_locker' | 'security_desk' | 'supervised_meetup';
  }) => {
    if (user) {
      const token = await user.getIdToken();
      const res = await fetch('/api/profile', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(updates),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Could not update profile.');
      }
      setProfile(data.profile);
    } else {
      setProfile((prev) =>
        prev
          ? { ...prev, ...updates }
          : {
              id: 0,
              uid: 'preview-user',
              email: 'maya.lin@northbridge.edu',
              role: 'member',
              verifiedPerson: true,
              recoveriesCount: 3,
              isPreview: true,
              ...updates,
            }
      );
    }
  };

  const handleAddWatchlistAlert = async (zoneId: string, label: string) => {
    if (user) {
      const token = await user.getIdToken();
      const res = await fetch('/api/watchlist', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ zoneId, label, notifyLiveLocation: true }),
      });
      const data = await res.json();
      if (res.ok && data.alert) {
        setWatchlistAlerts((prev) => [data.alert, ...prev]);
      }
    } else {
      setWatchlistAlerts((prev) => [
        {
          id: Date.now(),
          zoneId,
          itemId: null,
          label,
          notifyLiveLocation: true,
          createdAt: new Date().toISOString(),
        },
        ...prev,
      ]);
    }
  };

  const handleRemoveWatchlistAlert = async (alertId: number) => {
    if (user) {
      const token = await user.getIdToken();
      await fetch(`/api/watchlist/${alertId}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
    }
    setWatchlistAlerts((prev) => prev.filter((a) => a.id !== alertId));
  };

  const handleToggleWatchZone = async (zoneId: string, label: string) => {
    const existing = watchlistAlerts.find((a) => a.zoneId === zoneId);
    if (existing) {
      await handleRemoveWatchlistAlert(existing.id);
    } else {
      await handleAddWatchlistAlert(zoneId, label);
    }
  };

  const handleAnalyzeVision = async (payload: {
    type: 'lost' | 'found';
    description: string;
    imageBase64?: string;
    imageMimeType?: string;
  }): Promise<VisionIntakeResult> => {
    const res = await fetch('/api/intake/analyze', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || 'Vision & Intake Agent error.');
    }
    return data.analysis;
  };

  const handleSubmitReport = async (payload: {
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
  }) => {
    if (user) {
      const token = await user.getIdToken();
      const res = await fetch('/api/items', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Could not submit report.');
      }
      await loadFeed(user);
      navigateView('feed');
      return;
    }

    const previewId = Date.now();
    const analysis = payload.preAnalyzed;
    const newItem: DetectiveItem = {
      id: previewId,
      caseCode: `${payload.type === 'lost' ? 'LF' : 'FD'}-${Math.floor(5000 + Math.random() * 4000)}`,
      userId: profile?.id || 0,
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
      aiTags: analysis?.aiTags || ['Preview Intake', payload.locationZone],
      imageUrl: payload.type === 'found' ? '' : payload.imageUrl,
      photoLocked: payload.type === 'found',
      locationZone: payload.locationZone,
      locationName: payload.locationName,
      latitude: payload.latitude,
      longitude: payload.longitude,
      occurredAt: payload.occurredAt,
      createdAt: new Date().toISOString(),
      isPreview: true,
      reporter: profile
        ? {
            displayName: profile.displayName,
            department: profile.department,
            maskedCampusId: profile.campusId,
            avatarColor: profile.avatarColor,
            verifiedPerson: profile.verifiedPerson,
            recoveriesCount: profile.recoveriesCount,
            role: profile.role,
          }
        : undefined,
    };

    const sourceSummary = `${newItem.title} ${newItem.category} ${newItem.brand} ${newItem.primaryColor} ${newItem.description}`;
    const sourceVec = buildDeterministicEmbedding(sourceSummary, 768);
    const poolCandidates = items.map((i) => ({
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

    if (ranked.length > 0 && ranked[0].confidenceScore >= 75) {
      newItem.status = 'matched';
      const top = ranked[0];
      const previewMatch: DetectiveMatch = {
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
      setMatches((prev) => [previewMatch, ...prev]);
    }

    setItems((prev) => [newItem, ...prev]);
    setAnalytics((prev) => ({
      ...prev,
      totalCases: prev.totalCases + 1,
      activeScanning: newItem.status === 'scanning' ? prev.activeScanning + 1 : prev.activeScanning,
    }));
    navigateView('feed');
  };

  const handleStartVerification = async (match: DetectiveMatch) => {
    setVerifyError(null);
    setActiveMatch(match);

    try {
      if (user) {
        const token = await user.getIdToken();
        const res = await fetch('/api/verifications/start', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ matchId: match.id }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Could not start verification.');

        setActiveSession({
          ...data.session,
          isDemo: false,
          unlockedImageUrl: data.unlockedImageUrl || null,
        });
      } else {
        const res = await fetch('/api/demo/verify/start', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ matchId: match.id }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Could not start verification.');

        setActiveSession({
          ...data.session,
          isDemo: true,
        });
      }
    } catch (err: any) {
      setVerifyError(err.message || 'Verification startup failed.');
    }
  };

  const handleSubmitVerificationAnswer = async (answerText: string) => {
    if (!activeSession) return;
    setVerifyingSubmit(true);
    setVerifyError(null);
    try {
      if (!activeSession.isDemo && user) {
        const token = await user.getIdToken();
        const res = await fetch(`/api/verifications/${activeSession.id}/answer`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ answerText }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Failed to evaluate answer.');

        setActiveSession({
          ...data.session,
          isDemo: false,
          unlockedImageUrl: data.unlockedImageUrl || null,
        });
        await loadFeed(user);
      } else {
        const res = await fetch('/api/demo/verify/answer', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ sessionId: activeSession.id, answerText }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Failed to evaluate answer.');

        const updated = { ...data.session, isDemo: true } as ActiveVerificationSession;
        setActiveSession(updated);

        if (updated.status === 'passed' && updated.unlockedImageUrl && activeMatch) {
          setItems((prev) =>
            prev.map((item) => {
              if (item.id === activeMatch.foundItemId) {
                return {
                  ...item,
                  status: 'recovered',
                  photoLocked: false,
                  imageUrl: updated.unlockedImageUrl || item.imageUrl,
                };
              }
              if (item.id === activeMatch.lostItemId) {
                return { ...item, status: 'recovered' };
              }
              return item;
            })
          );
          setMatches((prev) =>
            prev.map((m) => (m.id === activeMatch.id ? { ...m, status: 'verified' } : m))
          );
          setSessions((prev) => [
            {
              id: Number(updated.id) || Date.now(),
              matchId: activeMatch.id,
              status: 'passed',
              score: updated.score,
              handoffType: updated.handoffType,
              handoffLocation: updated.handoffLocation,
              handoffCode: updated.handoffCode,
              unlockedAt: new Date().toISOString(),
            },
            ...prev,
          ]);
          setAnalytics((prev) => ({
            ...prev,
            recoveredItems: prev.recoveredItems + 2,
          }));
        } else if (updated.status === 'escalated' && activeMatch) {
          setMatches((prev) =>
            prev.map((m) => (m.id === activeMatch.id ? { ...m, status: 'disputed' } : m))
          );
        }
      }
    } catch (err: any) {
      setVerifyError(err.message || 'Verification evaluation failed.');
    } finally {
      setVerifyingSubmit(false);
    }
  };

  const handleResolveDispute = async (
    disputeId: number,
    resolution: 'approve_release' | 'reject_claim'
  ) => {
    if (user) {
      const token = await user.getIdToken();
      const res = await fetch(`/api/admin/disputes/${disputeId}/resolve`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ resolution }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to resolve dispute.');
      await loadFeed(user);
    } else {
      setDisputes((prev) => prev.filter((d) => d.id !== disputeId));
      setAnalytics((prev) => ({
        ...prev,
        disputeCount: Math.max(0, prev.disputeCount - 1),
        recoveredItems:
          resolution === 'approve_release' ? prev.recoveredItems + 1 : prev.recoveredItems,
      }));
    }
  };

  const handleOpenRecoveryPass = (match: DetectiveMatch, sessionSummary?: RecoverySessionSummary) => {
    const found = items.find((i) => i.id === match.foundItemId);
    const zone = found
      ? findNearestZone(found.latitude, found.longitude)
      : findNearestZone(37.8719, -122.2595);

    setRecoveryPassData({
      match,
      handoffCode: sessionSummary?.handoffCode || generateHandoffCode(match.id, 713),
      handoffLocation: sessionSummary?.handoffLocation || zone.handoffSpot,
      handoffType: sessionSummary?.handoffType || (found?.highValue ? 'security_desk' : 'smart_locker'),
    });
  };

  const navLinks = [
    { id: 'feed', label: 'Live Feed' },
    { id: 'map', label: '3D Campus' },
    { id: 'intake', label: 'Report Item' },
    { id: 'security', label: 'Security Desk' },
    { id: 'profile', label: 'Profile' },
  ] as const;

  const activeHighMatches = matches.filter((m) => m.confidenceScore >= 75 && m.status !== 'rejected');

  return (
    <div className="min-h-screen bg-transparent text-[#F5F2EB] flex flex-col">
      {/* 3-Zone Top Bar Contract */}
      <header className="bg-[#0B0B0F]/95 border-b border-amber-500/20 sticky top-0 z-30">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Single text element wordmark */}
          <button
            type="button"
            onClick={() => navigateView('feed')}
            className="text-base sm:text-lg font-bold tracking-tight gold-shimmer-text whitespace-nowrap shrink-0 text-left"
          >
            The Lost &amp; Found Detective
          </button>

          {/* Zone 2: 5 concise single-line nav links */}
          <nav aria-label="Primary navigation" className="hidden md:flex items-center gap-6 text-sm font-medium">
            {navLinks.map((nav) => (
              <button
                key={nav.id}
                type="button"
                onClick={() => navigateView(nav.id)}
                className={`py-1 transition-colors whitespace-nowrap shrink-0 border-b-2 ${
                  activeView === nav.id
                    ? 'text-amber-400 border-amber-400 font-semibold'
                    : 'text-[#A89F91] border-transparent hover:text-[#F5F2EB]'
                }`}
              >
                {nav.label}
              </button>
            ))}
          </nav>

          {/* Zone 3: 1 primary action */}
          <div className="shrink-0">
            {user ? (
              <button
                type="button"
                onClick={handleSignOut}
                className="px-4 py-2 text-xs font-medium text-[#F5F2EB] bg-[#16161C] border border-amber-500/30 rounded-lg hover:bg-[#1F1F27] transition-colors whitespace-nowrap shrink-0"
              >
                Sign out ({user.displayName?.split(' ')[0] || 'Account'})
              </button>
            ) : (
              <button
                type="button"
                onClick={handleSignIn}
                className="px-4 py-2 text-xs font-semibold text-[#09090B] bg-gradient-to-r from-amber-400 to-yellow-500 rounded-lg hover:from-amber-300 hover:to-yellow-400 transition-all shadow-sm whitespace-nowrap shrink-0"
              >
                Sign in with Google
              </button>
            )}
          </div>
        </div>

        {/* Mobile navigation row */}
        <nav
          aria-label="Mobile navigation"
          className="md:hidden border-t border-amber-500/15 px-4 py-2 flex items-center justify-between gap-2 overflow-x-auto text-xs font-medium"
        >
          {navLinks.map((nav) => (
            <button
              key={nav.id}
              type="button"
              onClick={() => navigateView(nav.id)}
              className={`px-2.5 py-1.5 rounded-md whitespace-nowrap shrink-0 ${
                activeView === nav.id
                  ? 'bg-amber-500/15 text-amber-300 font-semibold border border-amber-500/30'
                  : 'text-[#A89F91]'
              }`}
            >
              {nav.label}
            </button>
          ))}
        </nav>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-7 space-y-7">
        {/* Current Location & Person Identity Workspace Bar (inside main workspace, below header) */}
        <div className="bg-[#111116] border border-amber-500/20 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 panel-3d-elevated">
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <button
              type="button"
              onClick={toggleLiveLocation}
              className={`px-3.5 py-1.5 rounded-lg font-semibold border transition-all flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                liveLocation.enabled
                  ? 'bg-gradient-to-r from-amber-500 to-yellow-500 text-[#09090B] border-amber-400 hover:from-amber-400 hover:to-yellow-400'
                  : 'bg-[#181820] text-amber-300 border-amber-500/30 hover:bg-[#20202A]'
              }`}
            >
              <Crosshair className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{liveLocation.enabled ? 'Current Location On' : 'Use Current Location'}</span>
            </button>

            {liveLocation.enabled && liveLocation.nearestZone ? (
              <span className="text-[#F5F2EB] flex flex-wrap items-center gap-1.5 font-mono tabular-nums">
                <MapPin className="w-3.5 h-3.5 text-amber-400 shrink-0" aria-hidden="true" />
                {liveLocation.deviceLatitude !== null && liveLocation.deviceLongitude !== null && (
                  <span className="text-amber-300">
                    {liveLocation.deviceLatitude.toFixed(4)}, {liveLocation.deviceLongitude.toFixed(4)}
                  </span>
                )}
                <span className="text-[#A89F91]">·</span>
                <span>
                  {liveLocation.nearestZone.shortLabel} ({formatDistanceMeters(liveLocation.distanceToZoneMeters ?? 0)})
                </span>
                <span className="text-[#A89F91] hidden sm:inline">
                  · {liveLocation.sourceLabel}
                </span>
                <button
                  type="button"
                  onClick={refreshCurrentLocation}
                  className="ml-1 text-amber-400 hover:text-amber-300 font-sans font-medium underline underline-offset-2"
                >
                  Refresh
                </button>
              </span>
            ) : (
              <span className="text-[#A89F91]">
                Share your current location to see exact GPS coordinates and walking proximity across campus.
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-3 text-xs">
            {profile && (
              <button
                type="button"
                onClick={() => navigateView('profile')}
                className="px-2.5 py-1 rounded-lg bg-[#17171E] border border-amber-500/20 hover:border-amber-400/50 text-[#F5F2EB] font-medium flex items-center gap-2 whitespace-nowrap transition-colors"
              >
                <span
                  className="w-5 h-5 rounded-full text-[10px] font-bold text-[#09090B] bg-gradient-to-br from-amber-300 to-amber-500 flex items-center justify-center shrink-0"
                  aria-hidden="true"
                >
                  {profile.displayName
                    .split(/\s+/)
                    .slice(0, 2)
                    .map((n) => n[0])
                    .join('')
                    .toUpperCase()}
                </span>
                <span>{profile.displayName}</span>
                <span className="text-[#A89F91] font-mono tabular-nums hidden lg:inline">
                  · {profile.campusId} · {profile.department.split('·')[0].trim()}
                </span>
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" aria-hidden="true" />
              </button>
            )}

            <button
              type="button"
              onClick={() => setAlertsDrawerOpen((prev) => !prev)}
              className="px-3 py-1.5 rounded-lg border border-amber-500/25 bg-[#17171E] hover:bg-[#1F1F29] text-amber-200 font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
            >
              <Bell className="w-3.5 h-3.5 text-amber-400" aria-hidden="true" />
              <span>
                Alerts ({watchlistAlerts.length + activeHighMatches.length})
              </span>
            </button>
          </div>
        </div>

        {/* Collapsible Watchlist & Match Alert Panel */}
        {alertsDrawerOpen && (
          <section
            aria-label="Live match and watchlist alerts"
            className="bg-[#111116] border border-amber-500/25 rounded-xl p-4 space-y-3 panel-3d-elevated"
          >
            <div className="flex items-center justify-between border-b border-amber-500/15 pb-2">
              <h2 className="text-sm font-semibold text-amber-200">
                Notification &amp; Watchlist Coordinator
              </h2>
              <button
                type="button"
                onClick={() => setAlertsDrawerOpen(false)}
                aria-label="Close alerts panel"
                className="p-1 text-[#A89F91] hover:text-[#F5F2EB] rounded"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
              <div className="space-y-2">
                <p className="font-semibold text-[#E2DBD0]">Active Match Notifications</p>
                {activeHighMatches.slice(0, 3).map((m) => {
                  const lost = items.find((i) => i.id === m.lostItemId);
                  return (
                    <div
                      key={m.id}
                      className="flex items-center justify-between gap-2 p-2.5 bg-[#181820] border border-amber-500/15 rounded-lg"
                    >
                      <span className="truncate text-[#F5F2EB]">
                        {m.confidenceScore}% match for {lost?.title || `Match #${m.id}`}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setAlertsDrawerOpen(false);
                          handleStartVerification(m);
                        }}
                        className="font-semibold text-amber-400 hover:underline whitespace-nowrap shrink-0"
                      >
                        Verify
                      </button>
                    </div>
                  );
                })}
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <p className="font-semibold text-[#E2DBD0]">Watched Campus Zones</p>
                  <button
                    type="button"
                    onClick={() => {
                      setAlertsDrawerOpen(false);
                      navigateView('profile');
                    }}
                    className="text-amber-400 font-medium hover:underline"
                  >
                    Manage in Profile
                  </button>
                </div>
                {watchlistAlerts.length === 0 ? (
                  <p className="text-[#A89F91]">No zone watches active.</p>
                ) : (
                  watchlistAlerts.map((w) => (
                    <div
                      key={w.id}
                      className="flex items-center justify-between gap-2 p-2.5 bg-[#181820] border border-amber-500/15 rounded-lg"
                    >
                      <span className="truncate text-[#F5F2EB]">{w.label}</span>
                      <button
                        type="button"
                        onClick={() => handleRemoveWatchlistAlert(w.id)}
                        className="text-[#A89F91] hover:text-red-400 font-medium"
                      >
                        Remove
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>
          </section>
        )}

        {feedError && (
          <div className="px-4 py-3 rounded-xl bg-red-950/60 border border-red-500/30 text-sm text-red-200">
            {feedError}
          </div>
        )}

        {loading ? (
          <div className="space-y-6" aria-busy="true">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              {[1, 2, 3, 4].map((n) => (
                <div key={n} className="h-24 bg-[#111116] border border-amber-500/15 rounded-xl animate-pulse" />
              ))}
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
              {[1, 2, 3].map((n) => (
                <div key={n} className="h-72 bg-[#111116] border border-amber-500/15 rounded-xl animate-pulse" />
              ))}
            </div>
          </div>
        ) : (
          <>
            {activeView === 'feed' && (
              <>
                <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
                  <div>
                    <h1
                      className="text-2xl sm:text-3xl font-bold tracking-tight gold-shimmer-text"
                      style={{ textWrap: 'balance' }}
                    >
                      3D Spatial Lost &amp; Found Detective
                    </h1>
                    <p className="text-sm text-[#A89F91] mt-1 max-w-2xl">
                      Real-time campus 3D twin with live GPS proximity tracking, multimodal Vision Intake, and blind ownership recovery.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => navigateView('intake')}
                    className="px-4 py-2.5 text-sm font-semibold bg-gradient-to-r from-amber-400 to-yellow-500 text-[#09090B] rounded-lg hover:from-amber-300 hover:to-yellow-400 transition-all shadow-sm whitespace-nowrap shrink-0 self-start sm:self-auto"
                  >
                    Report Lost or Found Item
                  </button>
                </div>

                {/* Live Interactive 3D Campus Spatial Twin */}
                <Campus3DScene
                  mode="explore"
                  compact
                  items={items}
                  matches={matches}
                  selectedZoneId={selectedZoneId}
                  liveLocation={liveLocation}
                  onToggleLiveLocation={toggleLiveLocation}
                  onSelectZone={(zone) =>
                    setSelectedZoneId((prev) => (prev === zone.id ? null : zone.id))
                  }
                />

                <LiveFeed
                  items={items}
                  matches={matches}
                  sessions={sessions}
                  analytics={analytics}
                  selectedZoneId={selectedZoneId}
                  liveLocation={liveLocation}
                  watchlistAlerts={watchlistAlerts}
                  onClearZoneFilter={() => setSelectedZoneId(null)}
                  onStartVerification={handleStartVerification}
                  onNavigateIntake={() => navigateView('intake')}
                  onOpenRecoveryPass={handleOpenRecoveryPass}
                  onToggleWatchZone={handleToggleWatchZone}
                />
              </>
            )}

            {activeView === 'map' && (
              <section aria-labelledby="map-view-heading" className="space-y-6">
                <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
                  <div>
                    <h1 id="map-view-heading" className="text-2xl font-bold tracking-tight gold-shimmer-text">
                      3D Animated Campus Spatial Twin
                    </h1>
                    <p className="text-sm text-[#A89F91] mt-1">
                      Inspect 3D building hubs, patrol drones, golden case beacons, spatial match arcs, and live GPS tracking.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => navigateView('intake')}
                    className="px-4 py-2 text-sm font-semibold bg-gradient-to-r from-amber-400 to-yellow-500 text-[#09090B] rounded-lg hover:from-amber-300 hover:to-yellow-400 transition-all whitespace-nowrap shrink-0 self-start sm:self-auto"
                  >
                    Pin a New Report
                  </button>
                </div>

                <Campus3DScene
                  mode="explore"
                  items={items}
                  matches={matches}
                  selectedZoneId={selectedZoneId}
                  liveLocation={liveLocation}
                  onToggleLiveLocation={toggleLiveLocation}
                  onSelectZone={(zone) =>
                    setSelectedZoneId((prev) => (prev === zone.id ? null : zone.id))
                  }
                />

                <LiveFeed
                  items={items}
                  matches={matches}
                  sessions={sessions}
                  analytics={analytics}
                  selectedZoneId={selectedZoneId}
                  liveLocation={liveLocation}
                  watchlistAlerts={watchlistAlerts}
                  onClearZoneFilter={() => setSelectedZoneId(null)}
                  onStartVerification={handleStartVerification}
                  onNavigateIntake={() => navigateView('intake')}
                  onOpenRecoveryPass={handleOpenRecoveryPass}
                  onToggleWatchZone={handleToggleWatchZone}
                />
              </section>
            )}

            {activeView === 'intake' && (
              <IntakeForm
                isAuthenticated={Boolean(user)}
                liveLocation={liveLocation}
                onToggleLiveLocation={toggleLiveLocation}
                onRefreshCurrentLocation={refreshCurrentLocation}
                onSignIn={handleSignIn}
                onAnalyzeVision={handleAnalyzeVision}
                onSubmitReport={handleSubmitReport}
              />
            )}

            {activeView === 'security' && (
              <SecurityPortal
                highValueItems={highValueItems}
                disputes={disputes}
                analytics={analytics}
                isAuthenticated={Boolean(user)}
                onSignIn={handleSignIn}
                onResolveDispute={handleResolveDispute}
              />
            )}

            {activeView === 'profile' && (
              <ProfileView
                profile={profile}
                items={items}
                watchlistAlerts={watchlistAlerts}
                liveLocation={liveLocation}
                isAuthenticated={Boolean(user)}
                onSignIn={handleSignIn}
                onToggleLiveLocation={toggleLiveLocation}
                onRefreshCurrentLocation={refreshCurrentLocation}
                onSaveProfile={handleSaveProfile}
                onAddWatchlistAlert={handleAddWatchlistAlert}
                onRemoveWatchlistAlert={handleRemoveWatchlistAlert}
              />
            )}
          </>
        )}
      </main>

      {/* Quiet Footer */}
      <footer className="border-t border-amber-500/15 bg-[#0B0B0F] mt-12">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-5 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-[#A89F91]">
          <span>Northbridge Campus &amp; Event Recovery Network</span>
          <span>Blind ownership protection · All found evidence sealed until verified</span>
        </div>
      </footer>

      {/* Interactive Ownership Verification Modal */}
      {activeMatch && activeSession && (
        <VerificationModal
          match={activeMatch}
          lostItem={items.find((i) => i.id === activeMatch.lostItemId)}
          foundItem={items.find((i) => i.id === activeMatch.foundItemId)}
          session={activeSession}
          liveLocation={liveLocation}
          submitting={verifyingSubmit}
          error={verifyError}
          onSubmitAnswer={handleSubmitVerificationAnswer}
          onOpenRecoveryPass={
            activeSession.handoffCode
              ? () => {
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
                }
              : undefined
          }
          onClose={() => {
            setActiveMatch(null);
            setActiveSession(null);
            setVerifyError(null);
          }}
        />
      )}

      {/* Smart Recovery QR Pickup Pass Modal */}
      {recoveryPassData && (
        <RecoveryPassModal
          match={recoveryPassData.match}
          lostItem={items.find((i) => i.id === recoveryPassData.match.lostItemId)}
          foundItem={items.find((i) => i.id === recoveryPassData.match.foundItemId)}
          handoffCode={recoveryPassData.handoffCode}
          handoffLocation={recoveryPassData.handoffLocation}
          handoffType={recoveryPassData.handoffType}
          profile={profile}
          liveLocation={liveLocation}
          onClose={() => setRecoveryPassData(null)}
        />
      )}
    </div>
  );
}
