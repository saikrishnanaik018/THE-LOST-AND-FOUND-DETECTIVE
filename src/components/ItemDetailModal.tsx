import React, { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import {
  Bell,
  Bookmark,
  Check,
  CheckCircle2,
  Compass,
  Lock,
  MapPin,
  QrCode,
  Share2,
  ShieldCheck,
  UserCheck,
  X,
} from 'lucide-react';
import { buildCaseShareHash } from '../services/motionPhysics';
import type {
  DetectiveItem,
  DetectiveMatch,
  ItemStatus,
  RecoverySessionSummary,
} from '../types';

export interface ItemDetailModalProps {
  item: DetectiveItem;
  linkedMatch?: DetectiveMatch;
  passedSession?: RecoverySessionSummary;
  liveDistanceLabel: string | null;
  isBookmarked: boolean;
  isWatchingZone: boolean;
  onToggleBookmark: (itemId: number) => void;
  onToggleWatchZone: (zoneId: string, label: string) => void;
  onFocusZoneOnMap: (zoneId: string) => void;
  onStartVerification: (match: DetectiveMatch) => void;
  onOpenRecoveryPass: (match: DetectiveMatch, session?: RecoverySessionSummary) => void;
  onClose: () => void;
}

const PROGRESS_STEPS: ReadonlyArray<{ key: ItemStatus; label: string }> = [
  { key: 'scanning', label: 'Indexed' },
  { key: 'matched', label: 'Matched' },
  { key: 'verifying', label: 'Verifying' },
  { key: 'recovered', label: 'Recovered' },
];

function getStepProgressIndex(status: ItemStatus): number {
  if (status === 'recovered') return 3;
  if (status === 'verifying' || status === 'disputed') return 2;
  if (status === 'matched') return 1;
  return 0;
}

/**
 * Interactive 3D-sprung Case Dossier modal displaying full metadata, timeline stages,
 * location jump, bookmarking, and direct share links.
 */
export const ItemDetailModal: React.FC<ItemDetailModalProps> = ({
  item,
  linkedMatch,
  passedSession,
  liveDistanceLabel,
  isBookmarked,
  isWatchingZone,
  onToggleBookmark,
  onToggleWatchZone,
  onFocusZoneOnMap,
  onStartVerification,
  onOpenRecoveryPass,
  onClose,
}) => {
  const [copiedLink, setCopiedLink] = useState(false);
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const activeStep = getStepProgressIndex(item.status);
  const isRecovered = item.status === 'recovered' || linkedMatch?.status === 'verified';

  const handleCopyShareLink = async () => {
    const shareHash = buildCaseShareHash(item.caseCode);
    const fullUrl =
      typeof window !== 'undefined'
        ? `${window.location.origin}${window.location.pathname}${shareHash}`
        : shareHash;

    try {
      await navigator.clipboard.writeText(fullUrl);
      if (typeof window !== 'undefined') {
        window.history.replaceState(null, '', shareHash);
      }
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2200);
    } catch {
      if (typeof window !== 'undefined') {
        window.location.hash = shareHash;
      }
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2200);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="case-dossier-title"
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.94, rotateX: 8, y: 14 }}
        animate={{ opacity: 1, scale: 1, rotateX: 0, y: 0 }}
        transition={{ type: 'spring', stiffness: 320, damping: 28 }}
        className="w-full max-w-2xl bg-[#111116] border border-amber-500/30 rounded-2xl overflow-hidden shadow-2xl panel-3d-elevated my-auto"
      >
        {/* Modal Header */}
        <div className="px-6 py-4 border-b border-amber-500/20 bg-[#15151C] flex items-center justify-between gap-4">
          <div className="min-w-0">
            <p className="text-xs font-mono tabular-nums text-amber-400">
              {item.type === 'lost' ? 'Lost Item Report' : 'Found Item Intake'} · {item.caseCode}
            </p>
            <h2 id="case-dossier-title" className="text-lg font-bold text-[#F5F2EB] truncate">
              {item.title}
            </h2>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onToggleBookmark(item.id)}
              aria-label={isBookmarked ? 'Remove bookmark' : 'Bookmark case'}
              className={`p-2 rounded-lg border text-xs transition-colors ${
                isBookmarked
                  ? 'bg-amber-500/20 border-amber-400 text-amber-300'
                  : 'bg-[#191922] border-amber-500/20 text-[#A89F91] hover:text-amber-300'
              }`}
            >
              <Bookmark className="w-4 h-4" fill={isBookmarked ? 'currentColor' : 'none'} />
            </button>

            <button
              type="button"
              onClick={handleCopyShareLink}
              aria-label="Copy shareable case link"
              className="px-3 py-2 rounded-lg border border-amber-500/20 bg-[#191922] hover:border-amber-400/50 text-xs font-medium text-[#E5DEC9] flex items-center gap-1.5 transition-colors whitespace-nowrap"
            >
              {copiedLink ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
                  <span className="text-emerald-300">Link Copied</span>
                </>
              ) : (
                <>
                  <Share2 className="w-3.5 h-3.5 text-amber-400" aria-hidden="true" />
                  <span>Share Case</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close case dossier"
              className="p-2 rounded-lg text-[#A89F91] hover:text-[#F5F2EB] hover:bg-[#1E1E28] transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Visual + Metadata Split */}
        <div className="p-6 space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-5 gap-5 items-start">
            <div className="md:col-span-2 rounded-xl overflow-hidden border border-amber-500/20 bg-[#0A0A0E]">
              {item.photoLocked ? (
                <div className="aspect-[4/3] flex flex-col items-center justify-center p-5 text-center">
                  <div className="w-11 h-11 rounded-full bg-[#17171E] border border-amber-500/35 flex items-center justify-center mb-2.5 animate-float-3d">
                    <Lock className="w-4 h-4 text-amber-400" aria-hidden="true" />
                  </div>
                  <p className="text-xs font-semibold text-[#F5F2EB]">Found Photo Sealed</p>
                  <p className="text-[11px] text-[#A89F91] mt-1">
                    Unlocks automatically once blind ownership verification passes.
                  </p>
                </div>
              ) : item.imageUrl && !imgFailed ? (
                <img
                  src={item.imageUrl}
                  alt={item.title}
                  referrerPolicy="no-referrer"
                  onError={() => setImgFailed(true)}
                  className="w-full aspect-[4/3] object-cover"
                />
              ) : (
                <div className="aspect-[4/3] flex flex-col items-center justify-center p-5 text-center">
                  <p className="text-xs font-semibold text-amber-300">{item.category}</p>
                  <p className="text-xs text-[#A89F91] mt-1">{item.title}</p>
                </div>
              )}
            </div>

            <div className="md:col-span-3 space-y-3 text-sm">
              <p className="text-[#E5DEC9] leading-relaxed">{item.description}</p>

              <div className="grid grid-cols-2 gap-3 pt-2 border-t border-amber-500/15 text-xs">
                <div>
                  <span className="text-[#A89F91] block">Brand &amp; Category</span>
                  <span className="text-[#F5F2EB] font-medium">
                    {item.brand} · {item.category}
                  </span>
                </div>
                <div>
                  <span className="text-[#A89F91] block">Color &amp; Condition</span>
                  <span className="text-[#F5F2EB] font-medium">
                    {item.primaryColor} · {item.condition}
                  </span>
                </div>
                <div>
                  <span className="text-[#A89F91] block">Estimated Value</span>
                  <span className="text-amber-300 font-mono tabular-nums font-semibold">
                    ${item.estimatedValueUsd}
                    {item.highValue ? ' (Custody Tracked)' : ''}
                  </span>
                </div>
                <div>
                  <span className="text-[#A89F91] block">Reported Location</span>
                  <span className="text-[#F5F2EB] font-medium">{item.locationName}</span>
                </div>
              </div>

              {item.distinguishingMarks && (
                <p className="text-xs text-[#C7BFAE] pt-1">
                  <span className="text-[#A89F91]">Distinguishing notes:</span>{' '}
                  {item.distinguishingMarks}
                </p>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-amber-500/15 text-xs">
                <span className="flex items-center gap-1.5 text-[#D4CCB8]">
                  <UserCheck className="w-3.5 h-3.5 text-amber-400" aria-hidden="true" />
                  <span>{item.reporter?.displayName || 'Campus Member'}</span>
                  {item.reporter?.maskedCampusId && (
                    <span className="font-mono text-[#A89F91]">
                      · {item.reporter.maskedCampusId}
                    </span>
                  )}
                </span>

                <span className="flex items-center gap-1.5 font-mono tabular-nums text-amber-300">
                  <MapPin className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>
                    {item.latitude.toFixed(4)}, {item.longitude.toFixed(4)}
                  </span>
                  {liveDistanceLabel && <span className="text-[#A89F91]">· {liveDistanceLabel}</span>}
                </span>
              </div>
            </div>
          </div>

          {/* Recovery Progress Timeline */}
          <div className="pt-4 border-t border-amber-500/15 space-y-2.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-[#F5F2EB]">Recovery Pipeline Status</span>
              <span className="text-[#A89F91] font-mono tabular-nums">
                {linkedMatch ? `${linkedMatch.confidenceScore}% Match Score` : 'Active Pool Scan'}
              </span>
            </div>

            <div className="grid grid-cols-4 gap-2">
              {PROGRESS_STEPS.map((step, idx) => {
                const reached = idx <= activeStep;
                return (
                  <div
                    key={step.key}
                    className={`px-3 py-2 rounded-lg border text-xs flex items-center gap-1.5 transition-colors ${
                      reached
                        ? 'bg-amber-500/15 border-amber-400/50 text-amber-200 font-semibold'
                        : 'bg-[#16161D] border-amber-500/15 text-[#7D7466]'
                    }`}
                  >
                    <CheckCircle2
                      className={`w-3.5 h-3.5 shrink-0 ${
                        reached ? 'text-amber-400' : 'text-[#524C42]'
                      }`}
                      aria-hidden="true"
                    />
                    <span className="truncate">{step.label}</span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Footer Action Bar */}
          <div className="pt-4 border-t border-amber-500/15 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => onFocusZoneOnMap(item.locationZone)}
                className="px-3.5 py-2 text-xs font-semibold bg-[#181822] border border-amber-500/25 text-amber-200 hover:border-amber-400 rounded-lg flex items-center gap-1.5 transition-colors whitespace-nowrap"
              >
                <Compass className="w-3.5 h-3.5 text-amber-400" aria-hidden="true" />
                <span>Focus Zone on Map &amp; 3D</span>
              </button>

              <button
                type="button"
                onClick={() =>
                  onToggleWatchZone(
                    item.locationZone,
                    `${item.locationName.split('·')[0].trim()} Watch`
                  )
                }
                className={`px-3.5 py-2 text-xs font-medium rounded-lg border flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                  isWatchingZone
                    ? 'bg-amber-500/20 border-amber-400 text-amber-300'
                    : 'bg-[#181822] border-amber-500/20 text-[#D4CCB8] hover:border-amber-400'
                }`}
              >
                <Bell className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{isWatchingZone ? 'Watching Zone' : 'Watch Zone'}</span>
              </button>
            </div>

            {linkedMatch && (
              isRecovered ? (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenRecoveryPass(linkedMatch, passedSession);
                  }}
                  className="px-4 py-2 text-xs font-semibold bg-emerald-600 text-white rounded-lg hover:bg-emerald-500 transition-colors flex items-center gap-1.5 whitespace-nowrap"
                >
                  <QrCode className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Open Recovery Pass</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onStartVerification(linkedMatch);
                  }}
                  className="px-4 py-2 text-xs font-semibold bg-gradient-to-r from-amber-400 to-yellow-500 text-[#09090B] rounded-lg hover:from-amber-300 hover:to-yellow-400 transition-all flex items-center gap-1.5 whitespace-nowrap"
                >
                  <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Verify Ownership ({linkedMatch.confidenceScore}%)</span>
                </button>
              )
            )}
          </div>
        </div>
      </motion.div>
    </div>
  );
};
