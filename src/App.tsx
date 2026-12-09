import { useCallback, useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion, MotionConfig } from 'motion/react';
import { haversineMeters } from './agents/matchingLogic';
import { estimateWalkMinutes, formatDistanceMeters } from './agents/locationLogic';
import { AnimatedBackdrop } from './components/AnimatedBackdrop';
import { AppHeader, type ActiveView } from './components/AppHeader';
import { AuthModal } from './components/AuthModal';
import { IntakeForm } from './components/IntakeForm';
import { ItemDetailModal } from './components/ItemDetailModal';
import { LiveFeed } from './components/LiveFeed';
import { ProfileView } from './components/ProfileView';
import { RecoveryPassModal } from './components/RecoveryPassModal';
import { SecurityPortal } from './components/SecurityPortal';
import { SpatialExplorer } from './components/SpatialExplorer';
import { SplashIntro } from './components/SplashIntro';
import { VerificationModal } from './components/VerificationModal';
import { WorkspaceBar } from './components/WorkspaceBar';
import type { CampusZone } from './data/campusZones';
import { useDetectiveWorkspace } from './hooks/useDetectiveWorkspace';
import { useLiveLocation } from './hooks/useLiveLocation';
import { useMotionMode, useSavedCases } from './hooks/useMotionPreferences';
import { parseCaseHashCode } from './services/motionPhysics';
import type { DetectiveItem } from './types';

/**
 * Root application shell orchestrating motion choreography, spatial views, case inspection,
 * intake, verification, and security custody resolution.
 */
export default function App() {
  const [activeView, setActiveView] = useState<ActiveView>('feed');
  const [selectedZoneId, setSelectedZoneId] = useState<string | null>(null);
  const [alertsDrawerOpen, setAlertsDrawerOpen] = useState(false);
  const [inspectedItem, setInspectedItem] = useState<DetectiveItem | null>(null);
  const [showIntro, setShowIntro] = useState(true);

  const { tiltEnabled, toggleMotionMode } = useMotionMode();
  const { savedIds, toggleSavedCase } = useSavedCases();

  const {
    location: liveLocation,
    toggleLiveLocation,
    refreshCurrentLocation,
    setManualMapLocation,
  } = useLiveLocation();

  const workspace = useDetectiveWorkspace();
  const { state } = workspace;

  // Support deep-linking directly to shared `#case=LF-xxx` dossiers
  useEffect(() => {
    if (!state.items.length || typeof window === 'undefined') return;
    const requestedCode = parseCaseHashCode(window.location.hash);
    if (!requestedCode) return;
    const matchItem = state.items.find(
      (i) => i.caseCode.toLowerCase() === requestedCode.toLowerCase()
    );
    if (matchItem) {
      setInspectedItem(matchItem);
    }
  }, [state.items]);

  const navigateView = useCallback((view: ActiveView) => {
    setActiveView(view);
    window.scrollTo({ top: 0, behavior: 'instant' });
  }, []);

  const handleToggleZoneSelection = useCallback((zone: CampusZone) => {
    setSelectedZoneId((prev) => (prev === zone.id ? null : zone.id));
  }, []);

  const handleClearZoneFilter = useCallback(() => {
    setSelectedZoneId(null);
  }, []);

  const handleNavigateIntake = useCallback(() => {
    navigateView('intake');
  }, [navigateView]);

  const handleToggleAlertsDrawer = useCallback(() => {
    setAlertsDrawerOpen((prev) => !prev);
  }, []);

  const handleCloseAlertsDrawer = useCallback(() => {
    setAlertsDrawerOpen(false);
  }, []);

  const handleFocusZoneOnMap = useCallback(
    (zoneId: string) => {
      setInspectedItem(null);
      setSelectedZoneId(zoneId);
      navigateView('map');
    },
    [navigateView]
  );

  const handleDismissIntro = useCallback(() => {
    setShowIntro(false);
  }, []);

  const handleReportSubmitAndRedirect = useCallback(
    async (payload: Parameters<typeof workspace.handleSubmitReport>[0]) => {
      await workspace.handleSubmitReport(payload, () => navigateView('feed'));
    },
    [navigateView, workspace]
  );

  const inspectedLinkedMatch = useMemo(() => {
    if (!inspectedItem) return undefined;
    return state.matches.find(
      (m) =>
        m.confidenceScore >= 75 &&
        (m.lostItemId === inspectedItem.id || m.foundItemId === inspectedItem.id)
    );
  }, [inspectedItem, state.matches]);

  const inspectedPassedSession = useMemo(() => {
    if (!inspectedLinkedMatch) return undefined;
    return state.sessions.find(
      (s) =>
        s.matchId === inspectedLinkedMatch.id &&
        (s.status === 'passed' || s.status === 'resolved')
    );
  }, [inspectedLinkedMatch, state.sessions]);

  const inspectedDistanceLabel = useMemo(() => {
    if (
      !inspectedItem ||
      !liveLocation.enabled ||
      liveLocation.latitude === null ||
      liveLocation.longitude === null
    ) {
      return null;
    }
    const meters = haversineMeters(
      liveLocation.latitude,
      liveLocation.longitude,
      inspectedItem.latitude,
      inspectedItem.longitude
    );
    return `${formatDistanceMeters(meters)} (${estimateWalkMinutes(meters)}m walk)`;
  }, [inspectedItem, liveLocation.enabled, liveLocation.latitude, liveLocation.longitude]);

  const watchedZoneIds = useMemo(
    () => new Set(state.watchlistAlerts.map((a) => a.zoneId)),
    [state.watchlistAlerts]
  );

  return (
    <MotionConfig reducedMotion="user">
      <div className="min-h-screen bg-transparent text-[#F5F2EB] flex flex-col relative isolate">
        <AnimatedBackdrop enabled={tiltEnabled} />

        <AnimatePresence>
          {showIntro && <SplashIntro onComplete={handleDismissIntro} />}
        </AnimatePresence>

        <AppHeader
          activeView={activeView}
          authUser={workspace.authUser}
          onNavigate={navigateView}
          onOpenAuth={workspace.handleOpenAuth}
          onSignOut={workspace.handleSignOut}
        />

        <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-7 space-y-7">
          <WorkspaceBar
            liveLocation={liveLocation}
            profile={state.profile}
            watchlistAlerts={state.watchlistAlerts}
            activeHighMatches={workspace.activeHighMatches}
            itemById={workspace.itemById}
            alertsDrawerOpen={alertsDrawerOpen}
            tiltEnabled={tiltEnabled}
            onToggleTiltMode={toggleMotionMode}
            onToggleLiveLocation={toggleLiveLocation}
            onRefreshCurrentLocation={refreshCurrentLocation}
            onNavigate={navigateView}
            onToggleAlertsDrawer={handleToggleAlertsDrawer}
            onCloseAlertsDrawer={handleCloseAlertsDrawer}
            onStartVerification={workspace.handleStartVerification}
            onRemoveWatchlistAlert={workspace.handleRemoveWatchlistAlert}
          />

          {state.error && (
            <div
              role="alert"
              className="px-4 py-3 rounded-xl bg-red-950/60 border border-red-500/30 text-sm text-red-200"
            >
              {state.error}
            </div>
          )}

          {state.loading ? (
            <div className="space-y-6" aria-busy="true">
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                {[1, 2, 3, 4].map((n) => (
                  <div
                    key={n}
                    className="h-24 bg-[#111116] border border-amber-500/15 rounded-xl animate-pulse"
                  />
                ))}
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
                {[1, 2, 3].map((n) => (
                  <div
                    key={n}
                    className="h-72 bg-[#111116] border border-amber-500/15 rounded-xl animate-pulse"
                  />
                ))}
              </div>
            </div>
          ) : (
            <motion.div
              key={activeView}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
              className="space-y-7"
            >
              {activeView === 'feed' && (
                <>
                  <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
                    <div>
                      <h1
                        className="text-2xl sm:text-3xl font-bold tracking-tight gold-shimmer-text"
                        style={{ textWrap: 'balance' }}
                      >
                        The Lost &amp; Found Detective
                      </h1>
                      <p className="text-sm text-[#A89F91] mt-1 max-w-2xl">
                        Real-time GPS map location, photo intake, and blind ownership recovery across
                        public spaces and campuses.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={handleNavigateIntake}
                      className="px-4 py-2.5 text-sm font-semibold bg-gradient-to-r from-amber-400 to-yellow-500 text-[#09090B] rounded-lg hover:from-amber-300 hover:to-yellow-400 transition-all shadow-sm whitespace-nowrap shrink-0 self-start sm:self-auto"
                    >
                      Report Lost or Found Item
                    </button>
                  </div>

                  <SpatialExplorer
                    compact
                    items={state.items}
                    matches={state.matches}
                    selectedZoneId={selectedZoneId}
                    liveLocation={liveLocation}
                    onRefreshCurrentLocation={refreshCurrentLocation}
                    onSetMapLocation={setManualMapLocation}
                    onSelectZone={handleToggleZoneSelection}
                  />

                  <LiveFeed
                    items={state.items}
                    matches={state.matches}
                    sessions={state.sessions}
                    analytics={state.analytics}
                    selectedZoneId={selectedZoneId}
                    liveLocation={liveLocation}
                    watchlistAlerts={state.watchlistAlerts}
                    savedCaseIds={savedIds}
                    tiltEnabled={tiltEnabled}
                    onClearZoneFilter={handleClearZoneFilter}
                    onStartVerification={workspace.handleStartVerification}
                    onNavigateIntake={handleNavigateIntake}
                    onOpenRecoveryPass={workspace.handleOpenRecoveryPass}
                    onToggleWatchZone={workspace.handleToggleWatchZone}
                    onToggleBookmark={toggleSavedCase}
                    onInspectItem={setInspectedItem}
                  />
                </>
              )}

              {activeView === 'map' && (
                <section aria-labelledby="map-view-heading" className="space-y-6">
                  <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
                    <div>
                      <h1
                        id="map-view-heading"
                        className="text-2xl font-bold tracking-tight gold-shimmer-text"
                      >
                        Live GPS &amp; Spatial Map
                      </h1>
                      <p className="text-sm text-[#A89F91] mt-1">
                        Inspect real device GPS coordinates, search street locations, and browse
                        reported belongings on the map.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={handleNavigateIntake}
                      className="px-4 py-2 text-sm font-semibold bg-gradient-to-r from-amber-400 to-yellow-500 text-[#09090B] rounded-lg hover:from-amber-300 hover:to-yellow-400 transition-all whitespace-nowrap shrink-0 self-start sm:self-auto"
                    >
                      Pin a New Report
                    </button>
                  </div>

                  <SpatialExplorer
                    compact={false}
                    items={state.items}
                    matches={state.matches}
                    selectedZoneId={selectedZoneId}
                    liveLocation={liveLocation}
                    onRefreshCurrentLocation={refreshCurrentLocation}
                    onSetMapLocation={setManualMapLocation}
                    onSelectZone={handleToggleZoneSelection}
                  />

                  <LiveFeed
                    items={state.items}
                    matches={state.matches}
                    sessions={state.sessions}
                    analytics={state.analytics}
                    selectedZoneId={selectedZoneId}
                    liveLocation={liveLocation}
                    watchlistAlerts={state.watchlistAlerts}
                    savedCaseIds={savedIds}
                    tiltEnabled={tiltEnabled}
                    onClearZoneFilter={handleClearZoneFilter}
                    onStartVerification={workspace.handleStartVerification}
                    onNavigateIntake={handleNavigateIntake}
                    onOpenRecoveryPass={workspace.handleOpenRecoveryPass}
                    onToggleWatchZone={workspace.handleToggleWatchZone}
                    onToggleBookmark={toggleSavedCase}
                    onInspectItem={setInspectedItem}
                  />
                </section>
              )}

              {activeView === 'intake' && (
                <IntakeForm
                  isAuthenticated={Boolean(workspace.authToken)}
                  liveLocation={liveLocation}
                  onToggleLiveLocation={toggleLiveLocation}
                  onRefreshCurrentLocation={refreshCurrentLocation}
                  onSetMapLocation={setManualMapLocation}
                  onSignIn={workspace.handleOpenAuth}
                  onAnalyzeVision={workspace.handleAnalyzeVision}
                  onSubmitReport={handleReportSubmitAndRedirect}
                />
              )}

              {activeView === 'security' && (
                <SecurityPortal
                  highValueItems={state.highValueItems}
                  disputes={state.disputes}
                  analytics={state.analytics}
                  isAuthenticated={Boolean(workspace.authToken)}
                  onSignIn={workspace.handleOpenAuth}
                  onResolveDispute={workspace.handleResolveDispute}
                />
              )}

              {activeView === 'profile' && (
                <ProfileView
                  profile={state.profile}
                  items={state.items}
                  watchlistAlerts={state.watchlistAlerts}
                  liveLocation={liveLocation}
                  isAuthenticated={Boolean(workspace.authToken)}
                  onSignIn={workspace.handleOpenAuth}
                  onToggleLiveLocation={toggleLiveLocation}
                  onRefreshCurrentLocation={refreshCurrentLocation}
                  onSaveProfile={workspace.handleSaveProfile}
                  onAddWatchlistAlert={workspace.handleAddWatchlistAlert}
                  onRemoveWatchlistAlert={workspace.handleRemoveWatchlistAlert}
                />
              )}
            </motion.div>
          )}
        </main>

        <footer className="border-t border-amber-500/15 bg-[#0B0B0F] mt-12">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 py-5 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-[#A89F91]">
            <span>Northbridge &amp; Public Recovery Network</span>
            <span>Blind ownership protection · All found evidence sealed until verified</span>
          </div>
        </footer>

        {inspectedItem && (
          <ItemDetailModal
            item={inspectedItem}
            linkedMatch={inspectedLinkedMatch}
            passedSession={inspectedPassedSession}
            liveDistanceLabel={inspectedDistanceLabel}
            isBookmarked={savedIds.has(inspectedItem.id)}
            isWatchingZone={watchedZoneIds.has(inspectedItem.locationZone)}
            onToggleBookmark={toggleSavedCase}
            onToggleWatchZone={workspace.handleToggleWatchZone}
            onFocusZoneOnMap={handleFocusZoneOnMap}
            onStartVerification={workspace.handleStartVerification}
            onOpenRecoveryPass={workspace.handleOpenRecoveryPass}
            onClose={() => setInspectedItem(null)}
          />
        )}

        {workspace.authModalOpen && (
          <AuthModal
            onSuccess={workspace.handleAuthSuccess}
            onClose={workspace.handleCloseAuth}
          />
        )}

        {workspace.activeMatch && workspace.activeSession && (
          <VerificationModal
            match={workspace.activeMatch}
            lostItem={workspace.itemById.get(workspace.activeMatch.lostItemId)}
            foundItem={workspace.itemById.get(workspace.activeMatch.foundItemId)}
            session={workspace.activeSession}
            liveLocation={liveLocation}
            submitting={workspace.verifyingSubmit}
            error={workspace.verifyError}
            onSubmitAnswer={workspace.handleSubmitVerificationAnswer}
            onOpenRecoveryPass={workspace.handleOpenPassFromVerification}
            onClose={workspace.handleCloseVerification}
          />
        )}

        {workspace.recoveryPassData && (
          <RecoveryPassModal
            match={workspace.recoveryPassData.match}
            lostItem={workspace.itemById.get(workspace.recoveryPassData.match.lostItemId)}
            foundItem={workspace.itemById.get(workspace.recoveryPassData.match.foundItemId)}
            handoffCode={workspace.recoveryPassData.handoffCode}
            handoffLocation={workspace.recoveryPassData.handoffLocation}
            handoffType={workspace.recoveryPassData.handoffType}
            profile={state.profile}
            liveLocation={liveLocation}
            onClose={workspace.closeRecoveryPass}
          />
        )}
      </div>
    </MotionConfig>
  );
}
