import React, { useMemo, useState } from 'react';
import {
  Bell,
  CheckCircle2,
  Clock,
  Lock,
  MapPin,
  QrCode,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  UserCheck,
} from 'lucide-react';
import { haversineMeters } from '../agents/matchingLogic';
import { estimateWalkMinutes, formatDistanceMeters } from '../agents/locationLogic';
import type {
  DetectiveItem,
  DetectiveMatch,
  FeedAnalytics,
  ItemStatus,
  LiveLocationState,
  RecoverySessionSummary,
  WatchlistAlert,
} from '../types';

interface LiveFeedProps {
  items: DetectiveItem[];
  matches: DetectiveMatch[];
  sessions: RecoverySessionSummary[];
  analytics: FeedAnalytics;
  selectedZoneId: string | null;
  liveLocation: LiveLocationState;
  watchlistAlerts: WatchlistAlert[];
  onClearZoneFilter: () => void;
  onStartVerification: (match: DetectiveMatch) => void;
  onNavigateIntake: () => void;
  onOpenRecoveryPass: (match: DetectiveMatch, session?: RecoverySessionSummary) => void;
  onToggleWatchZone: (zoneId: string, label: string) => void;
}

const STATUS_META: Record<
  ItemStatus,
  { label: string; textClass: string; Icon: React.ComponentType<{ className?: string }> }
> = {
  scanning: { label: 'Scanning', textClass: 'text-[#A89F91]', Icon: Clock },
  matched: { label: 'Match Found', textClass: 'text-amber-400', Icon: Sparkles },
  verifying: { label: 'Verifying', textClass: 'text-yellow-300', Icon: ShieldCheck },
  recovered: { label: 'Recovered', textClass: 'text-emerald-400', Icon: CheckCircle2 },
  disputed: { label: 'Disputed', textClass: 'text-red-400', Icon: ShieldAlert },
};

function formatTimeAgo(isoDate: string): string {
  const diffMs = Date.now() - new Date(isoDate).getTime();
  const hrs = Math.max(0, Math.round(diffMs / 3600000));
  if (hrs < 1) return 'Just now';
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.round(hrs / 24)}d ago`;
}

export const LiveFeed: React.FC<LiveFeedProps> = ({
  items,
  matches,
  sessions,
  analytics,
  selectedZoneId,
  liveLocation,
  watchlistAlerts,
  onClearZoneFilter,
  onStartVerification,
  onNavigateIntake,
  onOpenRecoveryPass,
  onToggleWatchZone,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | ItemStatus>('all');
  const [typeFilter, setTypeFilter] = useState<'all' | 'lost' | 'found'>('all');
  const [failedImages, setFailedImages] = useState<Record<number, boolean>>({});

  const filteredItems = useMemo(() => {
    return items.filter((item) => {
      if (selectedZoneId && item.locationZone !== selectedZoneId) return false;
      if (statusFilter !== 'all' && item.status !== statusFilter) return false;
      if (typeFilter !== 'all' && item.type !== typeFilter) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const hay = `${item.caseCode} ${item.title} ${item.brand} ${item.category} ${item.locationName} ${item.reporter?.displayName || ''} ${item.aiTags.join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [items, selectedZoneId, statusFilter, typeFilter, searchQuery]);

  const highConfidenceMatches = useMemo(() => {
    return matches.filter((m) => m.confidenceScore >= 75);
  }, [matches]);

  const getDistanceLabel = (lat: number, lng: number): string | null => {
    if (!liveLocation.enabled || liveLocation.latitude === null || liveLocation.longitude === null) {
      return null;
    }
    const meters = haversineMeters(liveLocation.latitude, liveLocation.longitude, lat, lng);
    return `${formatDistanceMeters(meters)} (${estimateWalkMinutes(meters)}m walk)`;
  };

  return (
    <div className="space-y-8 scene-3d-stage">
      {/* KPI Strip with 3D Tactile Depth */}
      <section aria-label="Platform recovery metrics" className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-[#111116] border border-amber-500/20 rounded-xl p-4 card-3d">
          <p className="text-xs text-[#A89F91]">Active Indexed Cases</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-[#F5F2EB] mt-1">
            {analytics.totalCases}
          </p>
          <p className="text-xs text-[#A89F91] mt-1 font-mono tabular-nums">
            {analytics.activeScanning} currently scanning
          </p>
        </div>

        <div className="bg-[#111116] border border-amber-500/20 rounded-xl p-4 card-3d">
          <p className="text-xs text-[#A89F91]">High-Confidence Matches</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-amber-400 mt-1">
            {analytics.highConfidenceMatches}
          </p>
          <p className="text-xs text-[#A89F91] mt-1">Threshold &gt; 75% confidence</p>
        </div>

        <div className="bg-[#111116] border border-amber-500/20 rounded-xl p-4 card-3d">
          <p className="text-xs text-[#A89F91]">Avg Match Confidence</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-[#F5F2EB] mt-1">
            {analytics.avgConfidenceScore}%
          </p>
          <p className="text-xs text-[#A89F91] mt-1">Visual · Spatial · Temporal</p>
        </div>

        <div className="bg-[#111116] border border-amber-500/20 rounded-xl p-4 card-3d">
          <p className="text-xs text-[#A89F91]">Verified &amp; Recovered</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-emerald-400 mt-1">
            {analytics.recoveredItems}
          </p>
          <p className="text-xs text-[#A89F91] mt-1 font-mono tabular-nums">
            {analytics.disputeCount} in Security Desk queue
          </p>
        </div>
      </section>

      {/* High-Confidence Matches Ready for Verification */}
      {highConfidenceMatches.length > 0 && (
        <section aria-labelledby="matches-heading" className="space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 id="matches-heading" className="text-lg font-semibold text-[#F5F2EB]">
                Spatial-Temporal Match Candidates
              </h2>
              <p className="text-xs text-[#A89F91] mt-0.5">
                Ranked pairs exceeding 75% multimodal confidence. Found photos remain sealed until ownership verification passes.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            {highConfidenceMatches.map((match) => {
              const lostItem = items.find((i) => i.id === match.lostItemId);
              const foundItem = items.find((i) => i.id === match.foundItemId);
              if (!lostItem || !foundItem) return null;

              const isRecovered = match.status === 'verified' || foundItem.status === 'recovered';
              const isDisputed = match.status === 'disputed';
              const liveDist = getDistanceLabel(foundItem.latitude, foundItem.longitude);
              const sessionForMatch = sessions.find(
                (s) => s.matchId === match.id && (s.status === 'passed' || s.status === 'resolved')
              );

              return (
                <article
                  key={match.id}
                  className="bg-[#111116] border border-amber-500/20 rounded-xl p-5 card-3d flex flex-col justify-between space-y-4"
                >
                  <div className="space-y-3">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-mono tabular-nums text-[#A89F91]">
                        {lostItem.caseCode} ↔ {foundItem.caseCode}
                      </span>
                      <span
                        className={`font-semibold flex items-center gap-1 ${
                          isRecovered
                            ? 'text-emerald-400'
                            : isDisputed
                            ? 'text-red-400'
                            : 'text-amber-400'
                        }`}
                      >
                        {isRecovered ? (
                          <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                        ) : isDisputed ? (
                          <ShieldAlert className="w-3.5 h-3.5" aria-hidden="true" />
                        ) : (
                          <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                        )}
                        <span>
                          {isRecovered ? 'Recovered' : isDisputed ? 'Disputed' : 'Match Found'}
                        </span>
                      </span>
                    </div>

                    <h3 className="text-base font-semibold text-[#F5F2EB] leading-snug">
                      {lostItem.title}
                    </h3>

                    {/* Confidence Meter */}
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-[#D4CCB8] font-medium">Match Confidence</span>
                        <span className="font-mono tabular-nums font-semibold text-amber-300">
                          {match.confidenceScore}%
                        </span>
                      </div>
                      <div className="h-2 w-full bg-[#1C1C24] rounded-full overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all duration-300 ${
                            isRecovered
                              ? 'bg-emerald-500'
                              : isDisputed
                              ? 'bg-red-500'
                              : 'bg-gradient-to-r from-amber-500 to-yellow-400'
                          }`}
                          style={{ width: `${match.confidenceScore}%` }}
                        />
                      </div>
                      <div className="flex items-center gap-2 text-[11px] font-mono tabular-nums text-[#A89F91]">
                        <span>Visual {match.visualSimilarity}%</span>
                        <span aria-hidden="true">·</span>
                        <span>Spatial {match.spatialScore}%</span>
                        <span aria-hidden="true">·</span>
                        <span>Time {match.temporalScore}%</span>
                      </div>
                    </div>

                    <p className="text-xs text-[#C7BFAE] leading-relaxed">{match.reasoning}</p>
                  </div>

                  <div className="pt-2.5 border-t border-amber-500/15 space-y-2">
                    <div className="flex items-center justify-between gap-2 text-xs text-[#A89F91]">
                      <span className="truncate">{foundItem.locationName}</span>
                      {liveDist && (
                        <span className="font-mono tabular-nums text-amber-300 font-medium whitespace-nowrap shrink-0">
                          {liveDist}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] text-[#A89F91] truncate">
                        {foundItem.reporter
                          ? `Finder: ${foundItem.reporter.displayName}`
                          : 'Verified intake'}
                      </span>

                      {isRecovered ? (
                        <button
                          type="button"
                          onClick={() => onOpenRecoveryPass(match, sessionForMatch)}
                          className="px-3.5 py-2 text-xs font-semibold bg-emerald-600 text-white rounded-lg hover:bg-emerald-500 transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0"
                        >
                          <QrCode className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Recovery Pass</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => onStartVerification(match)}
                          className="px-3.5 py-2 text-xs font-semibold bg-gradient-to-r from-amber-400 to-yellow-500 text-[#09090B] rounded-lg hover:from-amber-300 hover:to-yellow-400 transition-all whitespace-nowrap shrink-0"
                        >
                          Verify Ownership
                        </button>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      )}

      {/* Live Detective Feed Controls & Grid */}
      <section aria-labelledby="feed-heading" className="space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h2 id="feed-heading" className="text-lg font-semibold text-[#F5F2EB]">
              Live Detective Feed
            </h2>
            <p className="text-xs text-[#A89F91] mt-0.5">
              Real-time campus intake log with Vision Agent extracted attributes, person attribution, and live GPS distance.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {/* Search input */}
            <div className="relative">
              <Search className="w-4 h-4 text-[#A89F91] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden="true" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search case, person, tag..."
                aria-label="Search live detective feed"
                className="pl-9 pr-3 py-1.5 text-sm bg-[#111116] text-[#F5F2EB] placeholder:text-[#7D7466] border border-amber-500/25 rounded-lg focus:outline-2 focus:outline-amber-400 w-56"
              />
            </div>

            {/* Type filter segmented control */}
            <div className="flex items-center gap-1 p-1 bg-[#16161C] border border-amber-500/15 rounded-lg">
              {(['all', 'lost', 'found'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setTypeFilter(t)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    typeFilter === t
                      ? 'bg-gradient-to-r from-amber-400 to-yellow-500 text-[#09090B] font-semibold'
                      : 'text-[#A89F91] hover:text-[#F5F2EB]'
                  }`}
                >
                  {t === 'all' ? 'All Types' : t === 'lost' ? 'Lost' : 'Found'}
                </button>
              ))}
            </div>

            {/* Status filter segmented control */}
            <div className="flex items-center gap-1 p-1 bg-[#16161C] border border-amber-500/15 rounded-lg overflow-x-auto">
              {(
                [
                  { id: 'all', label: 'All Status' },
                  { id: 'matched', label: 'Match Found' },
                  { id: 'scanning', label: 'Scanning' },
                  { id: 'verifying', label: 'Verifying' },
                  { id: 'recovered', label: 'Recovered' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setStatusFilter(tab.id)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    statusFilter === tab.id
                      ? 'bg-gradient-to-r from-amber-400 to-yellow-500 text-[#09090B] font-semibold'
                      : 'text-[#A89F91] hover:text-[#F5F2EB]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {selectedZoneId && (
          <div className="flex items-center justify-between px-4 py-2 bg-amber-500/10 border border-amber-500/30 rounded-lg text-xs text-amber-200">
            <span>Filtered to campus zone: {selectedZoneId}</span>
            <button type="button" onClick={onClearZoneFilter} className="font-semibold text-amber-300 hover:underline">
              Show all zones
            </button>
          </div>
        )}

        {filteredItems.length === 0 ? (
          <div className="bg-[#111116] border border-amber-500/20 rounded-xl p-10 text-center space-y-3">
            <p className="text-sm font-medium text-[#F5F2EB]">No cases match the selected filters.</p>
            <p className="text-xs text-[#A89F91]">
              Clear your search filter or submit a new Lost or Found report for multi-agent matching.
            </p>
            <button
              type="button"
              onClick={onNavigateIntake}
              className="px-4 py-2 text-xs font-semibold bg-gradient-to-r from-amber-400 to-yellow-500 text-[#09090B] rounded-lg hover:from-amber-300 hover:to-yellow-400 transition-all"
            >
              Report a Lost or Found Item
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {filteredItems.map((item) => {
              const statusInfo = STATUS_META[item.status] || STATUS_META.scanning;
              const StatusIcon = statusInfo.Icon;
              const linkedMatch = matches.find(
                (m) => m.lostItemId === item.id || m.foundItemId === item.id
              );
              const liveDist = getDistanceLabel(item.latitude, item.longitude);
              const isWatchingZone = watchlistAlerts.some((a) => a.zoneId === item.locationZone);

              return (
                <article
                  key={item.id}
                  className="bg-[#111116] border border-amber-500/20 rounded-xl overflow-hidden card-3d flex flex-col justify-between"
                >
                  <div>
                    {/* Media slot */}
                    {item.photoLocked ? (
                      <div className="aspect-[4/3] bg-[#0B0B0F] border-b border-amber-500/15 flex flex-col items-center justify-center p-6 text-center">
                        <div className="w-10 h-10 rounded-full bg-[#17171E] border border-amber-500/30 flex items-center justify-center mb-2.5 animate-float-3d">
                          <Lock className="w-4 h-4 text-amber-400" aria-hidden="true" />
                        </div>
                        <p className="text-xs font-semibold text-[#F5F2EB]">Found Evidence Sealed</p>
                        <p className="text-[11px] text-[#A89F91] mt-1 max-w-[220px]">
                          Photo unlocks only after Verification Agent confirms ownership details.
                        </p>
                      </div>
                    ) : item.imageUrl && !failedImages[item.id] ? (
                      <img
                        src={item.imageUrl}
                        alt={item.title}
                        referrerPolicy="no-referrer"
                        onError={() =>
                          setFailedImages((prev) => ({ ...prev, [item.id]: true }))
                        }
                        className="w-full aspect-[4/3] object-cover border-b border-amber-500/15"
                      />
                    ) : (
                      <div className="aspect-[4/3] bg-[#0B0B0F] border-b border-amber-500/15 flex flex-col items-center justify-center p-6 text-center">
                        <p className="text-xs font-medium text-amber-200">{item.category}</p>
                        <p className="text-xs text-[#A89F91] mt-1">{item.title}</p>
                      </div>
                    )}

                    <div className="p-5 space-y-2.5">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-mono tabular-nums text-[#A89F91]">
                          {item.type === 'lost' ? 'Lost' : 'Found'} · {item.caseCode} ·{' '}
                          {formatTimeAgo(item.occurredAt)}
                        </span>
                        <span className={`font-semibold flex items-center gap-1 ${statusInfo.textClass}`}>
                          <StatusIcon className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>{statusInfo.label}</span>
                        </span>
                      </div>

                      <h3 className="text-base font-semibold text-[#F5F2EB] leading-snug">
                        {item.title}
                      </h3>

                      <p className="text-xs text-[#C7BFAE] line-clamp-2 leading-relaxed">
                        {item.description}
                      </p>

                      <p className="text-xs text-[#A89F91] pt-0.5">
                        {item.brand} · {item.primaryColor} · {item.aiTags.slice(0, 3).join(' · ')}
                      </p>

                      {/* Person attribution & live distance */}
                      <div className="pt-2 border-t border-amber-500/15 flex items-center justify-between gap-2 text-xs">
                        {item.reporter ? (
                          <span className="text-[#D4CCB8] flex items-center gap-1.5 truncate">
                            <UserCheck className="w-3.5 h-3.5 text-amber-400 shrink-0" aria-hidden="true" />
                            <span className="truncate font-medium text-[#F5F2EB]">
                              {item.reporter.displayName}
                            </span>
                            <span className="text-[#A89F91] truncate hidden sm:inline">
                              · {item.reporter.department.split('·')[0].trim()}
                            </span>
                          </span>
                        ) : (
                          <span className="text-[#A89F91]">Campus Member</span>
                        )}

                        {liveDist && (
                          <span className="font-mono tabular-nums text-[11px] font-semibold text-amber-300 whitespace-nowrap shrink-0">
                            {liveDist}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="px-5 py-3 border-t border-amber-500/15 flex items-center justify-between gap-2 text-xs">
                    <span className="text-[#A89F91] flex items-center gap-1 truncate">
                      <MapPin className="w-3.5 h-3.5 text-amber-400/80 shrink-0" aria-hidden="true" />
                      <span className="truncate">{item.locationName}</span>
                    </span>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          onToggleWatchZone(item.locationZone, `${item.locationName.split('·')[0].trim()} Watch`)
                        }
                        title={isWatchingZone ? 'Watching zone alerts' : 'Alert me on zone matches'}
                        aria-label={`Watch zone ${item.locationZone}`}
                        className={`p-1 rounded-md transition-colors ${
                          isWatchingZone
                            ? 'text-amber-300 bg-amber-500/20'
                            : 'text-[#A89F91] hover:text-amber-300 hover:bg-[#1C1C24]'
                        }`}
                      >
                        <Bell className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>

                      {linkedMatch && linkedMatch.confidenceScore >= 75 ? (
                        <button
                          type="button"
                          onClick={() => onStartVerification(linkedMatch)}
                          className="font-semibold text-amber-400 hover:text-amber-300 hover:underline whitespace-nowrap shrink-0"
                        >
                          {linkedMatch.confidenceScore}% Match · Verify
                        </button>
                      ) : (
                        <span className="font-mono tabular-nums text-[#7D7466] whitespace-nowrap shrink-0">
                          Scanning pool
                        </span>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
