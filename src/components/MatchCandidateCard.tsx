import React from 'react';
import { motion } from 'motion/react';
import { CheckCircle2, QrCode, ShieldAlert, ShieldCheck } from 'lucide-react';
import type { DetectiveItem, DetectiveMatch, RecoverySessionSummary } from '../types';
import { TiltCard3D } from './TiltCard3D';

export interface MatchCandidateCardProps {
  match: DetectiveMatch;
  index?: number;
  tiltEnabled?: boolean;
  lostItem: DetectiveItem;
  foundItem: DetectiveItem;
  liveDistanceLabel: string | null;
  passedSession?: RecoverySessionSummary;
  onStartVerification: (match: DetectiveMatch) => void;
  onOpenRecoveryPass: (match: DetectiveMatch, session?: RecoverySessionSummary) => void;
}

/**
 * Memoized interactive 3D-tilting card displaying a high-confidence lost/found match pair and verification CTA.
 */
export const MatchCandidateCard: React.FC<MatchCandidateCardProps> = React.memo(
  ({
    match,
    index = 0,
    tiltEnabled = true,
    lostItem,
    foundItem,
    liveDistanceLabel,
    passedSession,
    onStartVerification,
    onOpenRecoveryPass,
  }) => {
    const isRecovered = match.status === 'verified' || foundItem.status === 'recovered';
    const isDisputed = match.status === 'disputed';

    return (
      <motion.div
        initial={{ opacity: 0, y: 12, rotateX: 4 }}
        animate={{ opacity: 1, y: 0, rotateX: 0 }}
        transition={{
          duration: 0.34,
          delay: Math.min(index * 0.05, 0.2),
          ease: [0.16, 1, 0.3, 1],
        }}
        className="h-full"
      >
        <TiltCard3D
          as="article"
          enabled={tiltEnabled}
          maxTiltDeg={7}
          className="h-full bg-[#111116] border border-amber-500/20 rounded-xl p-5 card-3d flex flex-col justify-between space-y-4"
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
                <span>{isRecovered ? 'Recovered' : isDisputed ? 'Disputed' : 'Match Found'}</span>
              </span>
            </div>

            <h3 className="text-base font-semibold text-[#F5F2EB] leading-snug">{lostItem.title}</h3>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="text-[#D4CCB8] font-medium">Match Confidence</span>
                <span className="font-mono tabular-nums font-semibold text-amber-300">
                  {match.confidenceScore}%
                </span>
              </div>
              <div className="h-2 w-full bg-[#1C1C24] rounded-full overflow-hidden">
                <motion.div
                  initial={{ scaleX: 0 }}
                  animate={{ scaleX: 1 }}
                  transition={{ duration: 0.65, ease: [0.16, 1, 0.3, 1] }}
                  style={{ width: `${match.confidenceScore}%`, transformOrigin: 'left center' }}
                  className={`h-full rounded-full ${
                    isRecovered
                      ? 'bg-emerald-500'
                      : isDisputed
                      ? 'bg-red-500'
                      : 'bg-gradient-to-r from-amber-500 to-yellow-400'
                  }`}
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
              {liveDistanceLabel && (
                <span className="font-mono tabular-nums text-amber-300 font-medium whitespace-nowrap shrink-0">
                  {liveDistanceLabel}
                </span>
              )}
            </div>

            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] text-[#A89F91] truncate">
                {foundItem.reporter ? `Finder: ${foundItem.reporter.displayName}` : 'Verified intake'}
              </span>

              {isRecovered ? (
                <button
                  type="button"
                  onClick={() => onOpenRecoveryPass(match, passedSession)}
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
        </TiltCard3D>
      </motion.div>
    );
  }
);

MatchCandidateCard.displayName = 'MatchCandidateCard';
