import React, { useCallback, useMemo, useState } from 'react';
import { motion } from 'motion/react';
import { Bookmark, Search } from 'lucide-react';
import { haversineMeters } from '../agents/matchingLogic';
import { estimateWalkMinutes, formatDistanceMeters } from '../agents/locationLogic';
import { useDebouncedValue } from '../hooks/useDebouncedValue';
import { sortFeedItems, type FeedSortOption } from '../services/motionPhysics';
import type {
  DetectiveItem,
  DetectiveMatch,
  FeedAnalytics,
  ItemStatus,
  LiveLocationState,
  RecoverySessionSummary,
  WatchlistAlert,
} from '../types';
import { FeedItemCard } from './FeedItemCard';
import { MatchCandidateCard } from './MatchCandidateCard';
import { TiltCard3D } from './TiltCard3D';

export interface LiveFeedProps {
  items: DetectiveItem[];
  matches: DetectiveMatch[];
  sessions: RecoverySessionSummary[];
  analytics: FeedAnalytics;
  selectedZoneId: string | null;
  liveLocation: LiveLocationState;
  watchlistAlerts: WatchlistAlert[];
  savedCaseIds: Set<number>;
  tiltEnabled: boolean;
  onClearZoneFilter: () => void;
  onStartVerification: (match: DetectiveMatch) => void;
  onNavigateIntake: () => void;
  onOpenRecoveryPass: (match: DetectiveMatch, session?: RecoverySessionSummary) => void;
  onToggleWatchZone: (zoneId: string, label: string) => void;
  onToggleBookmark: (itemId: number) => void;
  onInspectItem: (item: DetectiveItem) => void;
}

const STATUS_TABS: ReadonlyArray<{ id: 'all' | ItemStatus; label: string }> = [
  { id: 'all', label: 'All Status' },
  { id: 'matched', label: 'Match Found' },
  { id: 'scanning', label: 'Scanning' },
  { id: 'verifying', label: 'Verifying' },
  { id: 'recovered', label: 'Recovered' },
];

/**
 * Animated 3D-tilting dashboard feed presenting KPI recovery metrics, spatial-temporal match cards,
 * debounced search, sort selector, saved case bookmarks, and O(1) indexed case listings.
 */
export const LiveFeed: React.FC<LiveFeedProps> = React.memo(
  ({
    items,
    matches,
    sessions,
    analytics,
    selectedZoneId,
    liveLocation,
    watchlistAlerts,
    savedCaseIds,
    tiltEnabled,
    onClearZoneFilter,
    onStartVerification,
    onNavigateIntake,
    onOpenRecoveryPass,
    onToggleWatchZone,
    onToggleBookmark,
    onInspectItem,
  }) => {
    const [searchQuery, setSearchQuery] = useState('');
    const debouncedSearchQuery = useDebouncedValue(searchQuery, 200);
    const [statusFilter, setStatusFilter] = useState<'all' | ItemStatus>('all');
    const [typeFilter, setTypeFilter] = useState<'all' | 'lost' | 'found'>('all');
    const [sortBy, setSortBy] = useState<FeedSortOption>('newest');
    const [savedOnly, setSavedOnly] = useState(false);
    const [failedImages, setFailedImages] = useState<Record<number, boolean>>({});

    const itemById = useMemo(() => new Map(items.map((item) => [item.id, item])), [items]);

    const passedSessionByMatchId = useMemo(() => {
      const map = new Map<number, RecoverySessionSummary>();
      for (const s of sessions) {
        if ((s.status === 'passed' || s.status === 'resolved') && !map.has(s.matchId)) {
          map.set(s.matchId, s);
        }
      }
      return map;
    }, [sessions]);

    const bestMatchByItemId = useMemo(() => {
      const map = new Map<number, DetectiveMatch>();
      for (const m of matches) {
        if (m.confidenceScore < 75) continue;
        if (!map.has(m.lostItemId)) map.set(m.lostItemId, m);
        if (!map.has(m.foundItemId)) map.set(m.foundItemId, m);
      }
      return map;
    }, [matches]);

    const watchedZoneIds = useMemo(
      () => new Set(watchlistAlerts.map((a) => a.zoneId)),
      [watchlistAlerts]
    );

    const filteredItems = useMemo(() => {
      const q = debouncedSearchQuery.trim().toLowerCase();
      const matching = items.filter((item) => {
        if (selectedZoneId && item.locationZone !== selectedZoneId) return false;
        if (savedOnly && !savedCaseIds.has(item.id)) return false;
        if (statusFilter !== 'all' && item.status !== statusFilter) return false;
        if (typeFilter !== 'all' && item.type !== typeFilter) return false;
        if (q) {
          const hay = `${item.caseCode} ${item.title} ${item.brand} ${item.category} ${item.locationName} ${item.reporter?.displayName || ''} ${item.aiTags.join(' ')}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      });

      const userCoords =
        liveLocation.enabled && liveLocation.latitude !== null && liveLocation.longitude !== null
          ? { latitude: liveLocation.latitude, longitude: liveLocation.longitude }
          : null;

      return sortFeedItems(matching, sortBy, {
        matchByItemId: bestMatchByItemId,
        userCoords,
      });
    }, [
      items,
      selectedZoneId,
      savedOnly,
      savedCaseIds,
      statusFilter,
      typeFilter,
      debouncedSearchQuery,
      sortBy,
      bestMatchByItemId,
      liveLocation.enabled,
      liveLocation.latitude,
      liveLocation.longitude,
    ]);

    const highConfidenceMatches = useMemo(
      () => matches.filter((m) => m.confidenceScore >= 75),
      [matches]
    );

    const getDistanceLabel = useCallback(
      (lat: number, lng: number): string | null => {
        if (!liveLocation.enabled || liveLocation.latitude === null || liveLocation.longitude === null) {
          return null;
        }
        const meters = haversineMeters(liveLocation.latitude, liveLocation.longitude, lat, lng);
        return `${formatDistanceMeters(meters)} (${estimateWalkMinutes(meters)}m walk)`;
      },
      [liveLocation.enabled, liveLocation.latitude, liveLocation.longitude]
    );

    const handleImageError = useCallback((itemId: number) => {
      setFailedImages((prev) => (prev[itemId] ? prev : { ...prev, [itemId]: true }));
    }, []);

    const kpiCards = useMemo(
      () => [
        {
          label: 'Active Indexed Cases',
          value: String(analytics.totalCases),
          sub: `${analytics.activeScanning} currently scanning`,
          valueClass: 'text-[#F5F2EB]',
        },
        {
          label: 'High-Confidence Matches',
          value: String(analytics.highConfidenceMatches),
          sub: 'Threshold > 75% confidence',
          valueClass: 'text-amber-400',
        },
        {
          label: 'Avg Match Confidence',
          value: `${analytics.avgConfidenceScore}%`,
          sub: 'Visual · Spatial · Temporal',
          valueClass: 'text-[#F5F2EB]',
        },
        {
          label: 'Verified & Recovered',
          value: String(analytics.recoveredItems),
          sub: `${analytics.disputeCount} in Security Desk queue`,
          valueClass: 'text-emerald-400',
        },
      ],
      [analytics]
    );

    return (
      <div className="space-y-8 scene-3d-stage">
        {/* 3D Tilting KPI Strip */}
        <section aria-label="Platform recovery metrics" className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {kpiCards.map((kpi, idx) => (
            <motion.div
              key={kpi.label}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.3, delay: idx * 0.05, ease: [0.16, 1, 0.3, 1] }}
            >
              <TiltCard3D
                enabled={tiltEnabled}
                maxTiltDeg={8}
                className="bg-[#111116] border border-amber-500/20 rounded-xl p-4 card-3d h-full"
              >
                <p className="text-xs text-[#A89F91]">{kpi.label}</p>
                <p className={`text-2xl font-bold font-mono tabular-nums mt-1 ${kpi.valueClass}`}>
                  {kpi.value}
                </p>
                <p className="text-xs text-[#A89F91] mt-1 font-mono tabular-nums">{kpi.sub}</p>
              </TiltCard3D>
            </motion.div>
          ))}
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
                  Ranked pairs exceeding 75% multimodal confidence. Found photos remain sealed until
                  ownership verification passes.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
              {highConfidenceMatches.map((match, idx) => {
                const lostItem = itemById.get(match.lostItemId);
                const foundItem = itemById.get(match.foundItemId);
                if (!lostItem || !foundItem) return null;

                return (
                  <MatchCandidateCard
                    key={match.id}
                    match={match}
                    index={idx}
                    tiltEnabled={tiltEnabled}
                    lostItem={lostItem}
                    foundItem={foundItem}
                    liveDistanceLabel={getDistanceLabel(foundItem.latitude, foundItem.longitude)}
                    passedSession={passedSessionByMatchId.get(match.id)}
                    onStartVerification={onStartVerification}
                    onOpenRecoveryPass={onOpenRecoveryPass}
                  />
                );
              })}
            </div>
          </section>
        )}

        {/* Live Detective Feed Controls & Grid */}
        <section aria-labelledby="feed-heading" className="space-y-4">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div>
              <h2 id="feed-heading" className="text-lg font-semibold text-[#F5F2EB]">
                Live Detective Feed
              </h2>
              <p className="text-xs text-[#A89F91] mt-0.5">
                Real-time intake log with extracted item attributes, reporter details, and interactive
                case inspection.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <div className="relative">
                <Search
                  className="w-4 h-4 text-[#A89F91] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search case, person, tag..."
                  aria-label="Search live detective feed"
                  className="pl-9 pr-3 py-1.5 text-sm bg-[#111116] text-[#F5F2EB] placeholder:text-[#7D7466] border border-amber-500/25 rounded-lg focus:outline-2 focus:outline-amber-400 w-52"
                />
              </div>

              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as FeedSortOption)}
                aria-label="Sort cases"
                className="px-2.5 py-1.5 text-xs font-medium bg-[#111116] text-[#F5F2EB] border border-amber-500/25 rounded-lg focus:outline-2 focus:outline-amber-400"
              >
                <option value="newest">Sort: Newest</option>
                <option value="value_desc">Sort: Highest Value</option>
                <option value="confidence_desc">Sort: Best Match</option>
                {liveLocation.enabled && liveLocation.latitude !== null && (
                  <option value="nearest">Sort: Nearest GPS</option>
                )}
              </select>

              <button
                type="button"
                onClick={() => setSavedOnly((prev) => !prev)}
                className={`px-2.5 py-1.5 text-xs font-medium rounded-lg border flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                  savedOnly
                    ? 'bg-amber-500/20 border-amber-400 text-amber-200 font-semibold'
                    : 'bg-[#16161C] border-amber-500/20 text-[#A89F91] hover:text-[#F5F2EB]'
                }`}
              >
                <Bookmark
                  className="w-3.5 h-3.5"
                  fill={savedOnly ? 'currentColor' : 'none'}
                  aria-hidden="true"
                />
                <span>Saved ({savedCaseIds.size})</span>
              </button>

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

              <div className="flex items-center gap-1 p-1 bg-[#16161C] border border-amber-500/15 rounded-lg overflow-x-auto">
                {STATUS_TABS.map((tab) => (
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
              <button
                type="button"
                onClick={onClearZoneFilter}
                className="font-semibold text-amber-300 hover:underline"
              >
                Show all zones
              </button>
            </div>
          )}

          {filteredItems.length === 0 ? (
            <div className="bg-[#111116] border border-amber-500/20 rounded-xl p-10 text-center space-y-3">
              <p className="text-sm font-medium text-[#F5F2EB]">
                {savedOnly
                  ? 'No saved cases yet.'
                  : 'No cases match the selected filters.'}
              </p>
              <p className="text-xs text-[#A89F91]">
                {savedOnly
                  ? 'Tap the bookmark icon on any case card to pin it here for quick follow-up.'
                  : 'Clear your search filter or submit a new Lost or Found report for open case matching.'}
              </p>
              {savedOnly ? (
                <button
                  type="button"
                  onClick={() => setSavedOnly(false)}
                  className="px-4 py-2 text-xs font-semibold bg-gradient-to-r from-amber-400 to-yellow-500 text-[#09090B] rounded-lg hover:from-amber-300 hover:to-yellow-400 transition-all"
                >
                  Show All Cases
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onNavigateIntake}
                  className="px-4 py-2 text-xs font-semibold bg-gradient-to-r from-amber-400 to-yellow-500 text-[#09090B] rounded-lg hover:from-amber-300 hover:to-yellow-400 transition-all"
                >
                  Report a Lost or Found Item
                </button>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {filteredItems.map((item, idx) => (
                <FeedItemCard
                  key={item.id}
                  item={item}
                  index={idx}
                  tiltEnabled={tiltEnabled}
                  linkedMatch={bestMatchByItemId.get(item.id)}
                  liveDistanceLabel={getDistanceLabel(item.latitude, item.longitude)}
                  isWatchingZone={watchedZoneIds.has(item.locationZone)}
                  isBookmarked={savedCaseIds.has(item.id)}
                  imageFailed={Boolean(failedImages[item.id])}
                  onImageError={handleImageError}
                  onToggleWatchZone={onToggleWatchZone}
                  onToggleBookmark={onToggleBookmark}
                  onInspectItem={onInspectItem}
                  onStartVerification={onStartVerification}
                />
              ))}
            </div>
          )}
        </section>
      </div>
    );
  }
);

LiveFeed.displayName = 'LiveFeed';
