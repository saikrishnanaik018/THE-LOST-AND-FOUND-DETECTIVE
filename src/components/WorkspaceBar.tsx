import React from 'react';
import { Bell, Crosshair, MapPin, ShieldCheck, Sparkles, X } from 'lucide-react';
import type {
  DetectiveItem,
  DetectiveMatch,
  LiveLocationState,
  UserProfile,
  WatchlistAlert,
} from '../types';
import type { ActiveView } from './AppHeader';

export interface WorkspaceBarProps {
  liveLocation: LiveLocationState;
  profile: UserProfile | null;
  watchlistAlerts: WatchlistAlert[];
  activeHighMatches: DetectiveMatch[];
  itemById: Map<number, DetectiveItem>;
  alertsDrawerOpen: boolean;
  tiltEnabled: boolean;
  onToggleTiltMode: () => void;
  onToggleLiveLocation: () => void;
  onRefreshCurrentLocation: () => void;
  onNavigate: (view: ActiveView) => void;
  onToggleAlertsDrawer: () => void;
  onCloseAlertsDrawer: () => void;
  onStartVerification: (match: DetectiveMatch) => void;
  onRemoveWatchlistAlert: (alertId: number) => void;
}

/**
 * Displays live GPS device coordinates, active user identity pill, 3D tilt mode toggle, and alerts drawer.
 */
export const WorkspaceBar: React.FC<WorkspaceBarProps> = React.memo(
  ({
    liveLocation,
    profile,
    watchlistAlerts,
    activeHighMatches,
    itemById,
    alertsDrawerOpen,
    tiltEnabled,
    onToggleTiltMode,
    onToggleLiveLocation,
    onRefreshCurrentLocation,
    onNavigate,
    onToggleAlertsDrawer,
    onCloseAlertsDrawer,
    onStartVerification,
    onRemoveWatchlistAlert,
  }) => {
    const initials = profile?.displayName
      ? profile.displayName
          .split(/\s+/)
          .slice(0, 2)
          .map((n) => n[0])
          .join('')
          .toUpperCase()
      : '';

    return (
      <>
        <div className="bg-[#111116] border border-amber-500/20 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 panel-3d-elevated">
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <button
              type="button"
              onClick={onToggleLiveLocation}
              className={`px-3.5 py-1.5 rounded-lg font-semibold border transition-all flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                liveLocation.enabled
                  ? 'bg-gradient-to-r from-amber-500 to-yellow-500 text-[#09090B] border-amber-400 hover:from-amber-400 hover:to-yellow-400'
                  : 'bg-[#181820] text-amber-300 border-amber-500/30 hover:bg-[#20202A]'
              }`}
            >
              <Crosshair className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{liveLocation.enabled ? 'Current Location On' : 'Use Current Location'}</span>
            </button>

            {liveLocation.enabled &&
            liveLocation.latitude !== null &&
            liveLocation.longitude !== null ? (
              <span className="text-[#F5F2EB] flex flex-wrap items-center gap-1.5 font-mono tabular-nums">
                <MapPin className="w-3.5 h-3.5 text-amber-400 shrink-0" aria-hidden="true" />
                <span className="text-amber-300">
                  {liveLocation.latitude.toFixed(5)}, {liveLocation.longitude.toFixed(5)}
                </span>
                {liveLocation.accuracyMeters !== null && (
                  <span className="text-[#A89F91]">(±{liveLocation.accuracyMeters}m)</span>
                )}
                <span className="text-[#A89F91] hidden sm:inline">
                  · {liveLocation.sourceLabel}
                </span>
                <button
                  type="button"
                  onClick={onRefreshCurrentLocation}
                  className="ml-1 text-amber-400 hover:text-amber-300 font-sans font-medium underline underline-offset-2"
                >
                  Refresh
                </button>
              </span>
            ) : (
              <span className="text-[#A89F91] flex flex-wrap items-center gap-2">
                <span>{liveLocation.sourceLabel}</span>
                <button
                  type="button"
                  onClick={onRefreshCurrentLocation}
                  className="text-amber-400 hover:text-amber-300 font-medium underline underline-offset-2"
                >
                  Retry GPS
                </button>
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2.5 text-xs">
            <button
              type="button"
              onClick={onToggleTiltMode}
              title={tiltEnabled ? 'Switch to calm motion' : 'Enable interactive 3D tilt'}
              className={`px-2.5 py-1.5 rounded-lg border font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
                tiltEnabled
                  ? 'bg-amber-500/15 border-amber-500/35 text-amber-300 hover:bg-amber-500/20'
                  : 'bg-[#17171E] border-amber-500/20 text-[#A89F91] hover:text-[#F5F2EB]'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{tiltEnabled ? '3D Tilt On' : 'Calm UI'}</span>
            </button>

            {profile && (
              <button
                type="button"
                onClick={() => onNavigate('profile')}
                className="px-2.5 py-1 rounded-lg bg-[#17171E] border border-amber-500/20 hover:border-amber-400/50 text-[#F5F2EB] font-medium flex items-center gap-2 whitespace-nowrap transition-colors"
              >
                <span
                  className="w-5 h-5 rounded-full text-[10px] font-bold text-[#09090B] bg-gradient-to-br from-amber-300 to-amber-500 flex items-center justify-center shrink-0"
                  aria-hidden="true"
                >
                  {initials}
                </span>
                <span>{profile.displayName}</span>
                {profile.username && (
                  <span className="text-amber-300/80 font-mono hidden md:inline">
                    @{profile.username}
                  </span>
                )}
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" aria-hidden="true" />
              </button>
            )}

            <button
              type="button"
              onClick={onToggleAlertsDrawer}
              className="px-3 py-1.5 rounded-lg border border-amber-500/25 bg-[#17171E] hover:bg-[#1F1F29] text-amber-200 font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
            >
              <Bell className="w-3.5 h-3.5 text-amber-400" aria-hidden="true" />
              <span>Alerts ({watchlistAlerts.length + activeHighMatches.length})</span>
            </button>
          </div>
        </div>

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
                onClick={onCloseAlertsDrawer}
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
                  const lost = itemById.get(m.lostItemId);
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
                          onCloseAlertsDrawer();
                          onStartVerification(m);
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
                  <p className="font-semibold text-[#E2DBD0]">Watched Zones</p>
                  <button
                    type="button"
                    onClick={() => {
                      onCloseAlertsDrawer();
                      onNavigate('profile');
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
                        onClick={() => onRemoveWatchlistAlert(w.id)}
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
      </>
    );
  }
);

WorkspaceBar.displayName = 'WorkspaceBar';
