import React from 'react';
import { motion } from 'motion/react';
import {
  Bell,
  Bookmark,
  CheckCircle2,
  Clock,
  Lock,
  MapPin,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  UserCheck,
} from 'lucide-react';
import type { DetectiveItem, DetectiveMatch, ItemStatus } from '../types';
import { TiltCard3D } from './TiltCard3D';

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

export interface FeedItemCardProps {
  item: DetectiveItem;
  index?: number;
  tiltEnabled?: boolean;
  linkedMatch?: DetectiveMatch;
  liveDistanceLabel: string | null;
  isWatchingZone: boolean;
  isBookmarked: boolean;
  imageFailed: boolean;
  onImageError: (itemId: number) => void;
  onToggleWatchZone: (zoneId: string, label: string) => void;
  onToggleBookmark: (itemId: number) => void;
  onInspectItem: (item: DetectiveItem) => void;
  onStartVerification: (match: DetectiveMatch) => void;
}

/**
 * Memoized interactive 3D-tilting case card displaying photo (sealed for unverified Found items),
 * extracted attributes, reporter details, zone watch toggle, and bookmark controls.
 */
export const FeedItemCard: React.FC<FeedItemCardProps> = React.memo(
  ({
    item,
    index = 0,
    tiltEnabled = true,
    linkedMatch,
    liveDistanceLabel,
    isWatchingZone,
    isBookmarked,
    imageFailed,
    onImageError,
    onToggleWatchZone,
    onToggleBookmark,
    onInspectItem,
    onStartVerification,
  }) => {
    const statusInfo = STATUS_META[item.status] || STATUS_META.scanning;
    const StatusIcon = statusInfo.Icon;

    return (
      <motion.div
        initial={{ opacity: 0, y: 14, rotateX: 4 }}
        animate={{ opacity: 1, y: 0, rotateX: 0 }}
        transition={{
          duration: 0.34,
          delay: Math.min(index * 0.04, 0.24),
          ease: [0.16, 1, 0.3, 1],
        }}
        className="h-full"
      >
        <TiltCard3D
          as="article"
          enabled={tiltEnabled}
          maxTiltDeg={6.5}
          className="h-full bg-[#111116] border border-amber-500/20 rounded-xl overflow-hidden card-3d flex flex-col justify-between group"
        >
          <div>
            <button
              type="button"
              onClick={() => onInspectItem(item)}
              aria-label={`Inspect case ${item.title}`}
              className="w-full text-left focus:outline-2 focus:outline-amber-400 block"
            >
              {item.photoLocked ? (
                <div className="aspect-[4/3] bg-[#0B0B0F] border-b border-amber-500/15 flex flex-col items-center justify-center p-6 text-center">
                  <div className="w-10 h-10 rounded-full bg-[#17171E] border border-amber-500/30 flex items-center justify-center mb-2.5 animate-float-3d">
                    <Lock className="w-4 h-4 text-amber-400" aria-hidden="true" />
                  </div>
                  <p className="text-xs font-semibold text-[#F5F2EB]">Found Evidence Sealed</p>
                  <p className="text-[11px] text-[#A89F91] mt-1 max-w-[220px]">
                    Photo unlocks only after ownership verification confirms the claimant&apos;s
                    details.
                  </p>
                </div>
              ) : item.imageUrl && !imageFailed ? (
                <div className="overflow-hidden border-b border-amber-500/15 bg-[#09090D]">
                  <img
                    src={item.imageUrl}
                    alt={item.title}
                    referrerPolicy="no-referrer"
                    onError={() => onImageError(item.id)}
                    className="w-full aspect-[4/3] object-cover transition-transform duration-500 ease-out group-hover:scale-[1.04]"
                  />
                </div>
              ) : (
                <div className="aspect-[4/3] bg-[#0B0B0F] border-b border-amber-500/15 flex flex-col items-center justify-center p-6 text-center">
                  <p className="text-xs font-medium text-amber-200">{item.category}</p>
                  <p className="text-xs text-[#A89F91] mt-1">{item.title}</p>
                </div>
              )}

              <div className="p-5 pb-3 space-y-2.5">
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

                <h3 className="text-base font-semibold text-[#F5F2EB] leading-snug group-hover:text-amber-300 transition-colors">
                  {item.title}
                </h3>

                <p className="text-xs text-[#C7BFAE] line-clamp-2 leading-relaxed">
                  {item.description}
                </p>

                <p className="text-xs text-[#A89F91] pt-0.5">
                  {item.brand} · {item.primaryColor} · {item.aiTags.slice(0, 3).join(' · ')}
                </p>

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

                  {liveDistanceLabel && (
                    <span className="font-mono tabular-nums text-[11px] font-semibold text-amber-300 whitespace-nowrap shrink-0">
                      {liveDistanceLabel}
                    </span>
                  )}
                </div>
              </div>
            </button>
          </div>

          <div className="px-5 py-3 border-t border-amber-500/15 flex items-center justify-between gap-2 text-xs">
            <span className="text-[#A89F91] flex items-center gap-1 truncate">
              <MapPin className="w-3.5 h-3.5 text-amber-400/80 shrink-0" aria-hidden="true" />
              <span className="truncate">{item.locationName}</span>
            </span>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => onToggleBookmark(item.id)}
                title={isBookmarked ? 'Remove saved case' : 'Save case bookmark'}
                aria-label={isBookmarked ? `Remove bookmark ${item.caseCode}` : `Save case ${item.caseCode}`}
                className={`p-1.5 rounded-md transition-colors ${
                  isBookmarked
                    ? 'text-amber-300 bg-amber-500/20'
                    : 'text-[#A89F91] hover:text-amber-300 hover:bg-[#1C1C24]'
                }`}
              >
                <Bookmark
                  className="w-3.5 h-3.5"
                  fill={isBookmarked ? 'currentColor' : 'none'}
                  aria-hidden="true"
                />
              </button>

              <button
                type="button"
                onClick={() =>
                  onToggleWatchZone(
                    item.locationZone,
                    `${item.locationName.split('·')[0].trim()} Watch`
                  )
                }
                title={isWatchingZone ? 'Watching zone alerts' : 'Alert me on zone matches'}
                aria-label={`Watch zone ${item.locationZone}`}
                className={`p-1.5 rounded-md transition-colors ${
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
                  className="font-semibold text-amber-400 hover:text-amber-300 hover:underline whitespace-nowrap shrink-0 pl-1"
                >
                  {linkedMatch.confidenceScore}% Match · Verify
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => onInspectItem(item)}
                  className="font-mono tabular-nums text-amber-300/80 hover:text-amber-200 hover:underline whitespace-nowrap shrink-0 pl-1"
                >
                  Inspect
                </button>
              )}
            </div>
          </div>
        </TiltCard3D>
      </motion.div>
    );
  }
);

FeedItemCard.displayName = 'FeedItemCard';
