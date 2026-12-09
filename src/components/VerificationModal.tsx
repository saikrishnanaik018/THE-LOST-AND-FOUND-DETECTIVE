import React, { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Lock,
  MapPin,
  QrCode,
  Send,
  ShieldAlert,
  ShieldCheck,
  Unlock,
  X,
} from 'lucide-react';
import { estimateWalkMinutes, formatDistanceMeters } from '../agents/locationLogic';
import { haversineMeters } from '../agents/matchingLogic';
import type {
  ActiveVerificationSession,
  DetectiveItem,
  DetectiveMatch,
  LiveLocationState,
} from '../types';

interface VerificationModalProps {
  match: DetectiveMatch;
  lostItem?: DetectiveItem;
  foundItem?: DetectiveItem;
  session: ActiveVerificationSession;
  liveLocation?: LiveLocationState;
  submitting: boolean;
  error: string | null;
  onSubmitAnswer: (answer: string) => Promise<void>;
  onOpenRecoveryPass?: () => void;
  onClose: () => void;
}

export const VerificationModal: React.FC<VerificationModalProps> = ({
  match,
  lostItem,
  foundItem,
  session,
  liveLocation,
  submitting,
  error,
  onSubmitAnswer,
  onOpenRecoveryPass,
  onClose,
}) => {
  const [answer, setAnswer] = useState('');
  const [imgFailed, setImgFailed] = useState(false);
  const chatBottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    chatBottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [session.messages.length]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!answer.trim() || submitting) return;
    const text = answer.trim();
    setAnswer('');
    await onSubmitAnswer(text);
  };

  const unlockedPhoto =
    session.unlockedImageUrl ||
    (session.status === 'passed' || session.status === 'resolved' ? foundItem?.imageUrl : null);

  const liveDistanceMeters =
    liveLocation?.enabled &&
    liveLocation.latitude !== null &&
    liveLocation.longitude !== null &&
    foundItem
      ? haversineMeters(
          liveLocation.latitude,
          liveLocation.longitude,
          foundItem.latitude,
          foundItem.longitude
        )
      : null;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="verification-modal-title"
    >
      <div className="bg-[#111116] border border-amber-500/30 rounded-xl w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-amber-500/20 bg-[#0D0D12]">
          <div>
            <h2 id="verification-modal-title" className="text-lg font-semibold text-[#F5F2EB]">
              Ownership Verification &amp; Recovery Handoff
            </h2>
            <p className="text-xs text-[#A89F91] mt-0.5 font-mono tabular-nums">
              Match #{match.id} · Confidence {match.confidenceScore}% · Lost {lostItem?.caseCode || 'N/A'} / Found{' '}
              {foundItem?.caseCode || 'N/A'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close verification modal"
            className="p-2 rounded-lg text-[#A89F91] hover:text-[#F5F2EB] hover:bg-[#1B1B24] transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body split: Evidence Seal Status (left) + Agent Chat (right) */}
        <div className="flex-1 overflow-y-auto grid grid-cols-1 md:grid-cols-12 divide-y md:divide-y-0 md:divide-x divide-amber-500/15">
          {/* Left Column: Sealed Evidence & Match Metrics */}
          <div className="md:col-span-5 p-5 bg-[#0C0C10] space-y-5">
            <div>
              <p className="text-xs font-medium text-[#A89F91] mb-2">Found Intake Evidence Photo</p>
              {unlockedPhoto && !imgFailed ? (
                <div className="border border-emerald-500/40 rounded-lg overflow-hidden bg-[#15151C]">
                  <img
                    src={unlockedPhoto}
                    alt={foundItem?.title || 'Verified found belonging'}
                    referrerPolicy="no-referrer"
                    onError={() => setImgFailed(true)}
                    className="w-full aspect-[4/3] object-cover"
                  />
                  <div className="px-3 py-2 bg-emerald-950/60 border-t border-emerald-500/30 flex items-center gap-2 text-xs font-medium text-emerald-300">
                    <Unlock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>Evidence photo unlocked after verification</span>
                  </div>
                </div>
              ) : (
                <div className="border border-amber-500/20 rounded-lg bg-[#15151C] aspect-[4/3] flex flex-col items-center justify-center p-5 text-center">
                  <div className="w-11 h-11 rounded-full bg-[#1E1E28] border border-amber-500/30 flex items-center justify-center mb-3">
                    <Lock className="w-5 h-5 text-amber-400" aria-hidden="true" />
                  </div>
                  <p className="text-sm font-semibold text-[#F5F2EB]">Evidence Photo Sealed</p>
                  <p className="text-xs text-[#A89F91] mt-1 leading-relaxed max-w-xs">
                    To prevent false claims, the found item photograph stays hidden until you answer the Verification Agent&apos;s security prompts.
                  </p>
                </div>
              )}
            </div>

            <div className="space-y-2 border-t border-amber-500/15 pt-4">
              <p className="text-xs font-medium text-[#A89F91]">Spatial-Temporal Alignment</p>
              <div className="grid grid-cols-3 gap-2 text-center bg-[#15151C] border border-amber-500/20 rounded-lg p-3">
                <div>
                  <p className="text-[11px] text-[#A89F91]">Visual</p>
                  <p className="text-sm font-semibold font-mono tabular-nums text-amber-300">
                    {match.visualSimilarity}%
                  </p>
                </div>
                <div>
                  <p className="text-[11px] text-[#A89F91]">Spatial</p>
                  <p className="text-sm font-semibold font-mono tabular-nums text-amber-300">
                    {match.spatialScore}%
                  </p>
                </div>
                <div>
                  <p className="text-[11px] text-[#A89F91]">Temporal</p>
                  <p className="text-sm font-semibold font-mono tabular-nums text-amber-300">
                    {match.temporalScore}%
                  </p>
                </div>
              </div>
              <p className="text-xs text-[#C7BFAE] leading-relaxed">{match.reasoning}</p>
            </div>

            {/* Handoff Details once passed */}
            {session.status === 'passed' && session.handoffCode && (
              <div className="border border-emerald-500/35 bg-emerald-950/35 rounded-lg p-4 space-y-2.5">
                <div className="flex items-center gap-2 text-emerald-300 font-semibold text-sm">
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" aria-hidden="true" />
                  <span>Recovery Handoff Scheduled</span>
                </div>
                <p className="text-xs text-emerald-200 flex items-start gap-1.5">
                  <MapPin className="w-3.5 h-3.5 mt-0.5 shrink-0" aria-hidden="true" />
                  <span>{session.handoffLocation}</span>
                </p>
                {liveDistanceMeters !== null && (
                  <p className="text-[11px] font-mono tabular-nums text-amber-300">
                    {formatDistanceMeters(liveDistanceMeters)} · {estimateWalkMinutes(liveDistanceMeters)} min walk from your GPS
                  </p>
                )}
                <div className="pt-1.5 flex items-center justify-between border-t border-emerald-500/25">
                  <span className="text-xs text-emerald-200">
                    {session.handoffType === 'security_desk' ? 'Desk Release Pass' : 'Smart Locker PIN'}
                  </span>
                  <span className="font-mono tabular-nums text-base font-bold text-amber-300">
                    {session.handoffCode}
                  </span>
                </div>
                {onOpenRecoveryPass && (
                  <button
                    type="button"
                    onClick={onOpenRecoveryPass}
                    className="w-full py-2 px-3 text-xs font-semibold bg-gradient-to-r from-amber-400 to-yellow-500 text-[#09090B] rounded-lg hover:from-amber-300 hover:to-yellow-400 transition-all flex items-center justify-center gap-1.5"
                  >
                    <QrCode className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Open QR Pickup Pass</span>
                  </button>
                )}
              </div>
            )}

            {session.status === 'escalated' && (
              <div className="border border-amber-500/40 bg-amber-950/40 rounded-lg p-4 space-y-1.5">
                <div className="flex items-center gap-2 text-amber-200 font-semibold text-sm">
                  <ShieldAlert className="w-4 h-4 text-amber-400 shrink-0" aria-hidden="true" />
                  <span>Escalated to Security Desk</span>
                </div>
                <p className="text-xs text-amber-200/80 leading-relaxed">
                  Automated corroboration scored {session.score}%. A campus dispatcher will verify your photo ID or serial proof at {session.handoffLocation}.
                </p>
              </div>
            )}
          </div>

          {/* Right Column: Interactive Verification Chat */}
          <div className="md:col-span-7 flex flex-col min-h-[400px] bg-[#111116]">
            <div className="px-5 py-3 border-b border-amber-500/15 flex items-center justify-between bg-[#0E0E13]">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-amber-400" aria-hidden="true" />
                <span className="text-sm font-semibold text-[#F5F2EB]">Ownership Verification Agent</span>
              </div>
              <span className="text-xs font-mono tabular-nums text-amber-300">
                Score: {session.score}% · Q{Math.min(session.currentQuestionIndex + 1, session.questions.length)}/
                {session.questions.length}
              </span>
            </div>

            <div className="flex-1 p-5 space-y-4 overflow-y-auto bg-[#111116]">
              {session.messages.map((msg) => (
                <div
                  key={msg.id}
                  className={`flex flex-col ${msg.role === 'claimant' ? 'items-end' : 'items-start'}`}
                >
                  <span className="text-[11px] text-[#A89F91] mb-1">
                    {msg.role === 'agent' ? 'Verification Agent' : 'You'}
                  </span>
                  <div
                    className={`max-w-[88%] rounded-xl px-4 py-2.5 text-sm leading-relaxed ${
                      msg.role === 'claimant'
                        ? 'bg-gradient-to-r from-amber-400 to-yellow-500 text-[#09090B] font-medium'
                        : 'bg-[#181820] text-[#F5F2EB] border border-amber-500/20'
                    }`}
                  >
                    <p>{msg.text}</p>
                    {msg.evaluation && (
                      <p className="mt-1.5 pt-1.5 border-t border-amber-500/20 text-xs font-mono tabular-nums text-amber-300">
                        Detail check: {msg.evaluation.score}% ({msg.evaluation.passed ? 'Corroborated' : 'Mismatch'})
                      </p>
                    )}
                  </div>
                </div>
              ))}
              <div ref={chatBottomRef} />
            </div>

            {error && (
              <div className="mx-5 mb-2 px-3 py-2 rounded-lg bg-red-950/60 border border-red-500/30 text-xs text-red-200">
                {error}
              </div>
            )}

            {session.status === 'in_progress' ? (
              <form onSubmit={handleSubmit} className="p-4 border-t border-amber-500/15 bg-[#0D0D12] space-y-2">
                <label htmlFor="verification-answer-input" className="block text-xs font-medium text-[#D4CCB8]">
                  Describe the specific detail from memory
                </label>
                <div className="flex items-center gap-2">
                  <input
                    id="verification-answer-input"
                    type="text"
                    value={answer}
                    onChange={(e) => setAnswer(e.target.value)}
                    placeholder="e.g., Teal geometric mountain sticker inside the right hinge..."
                    disabled={submitting}
                    className="flex-1 px-3.5 py-2.5 text-sm bg-[#16161D] text-[#F5F2EB] placeholder:text-[#7D7466] border border-amber-500/25 rounded-lg focus:outline-2 focus:outline-amber-400"
                  />
                  <button
                    type="submit"
                    disabled={submitting || !answer.trim()}
                    className="px-4 py-2.5 bg-gradient-to-r from-amber-400 to-yellow-500 text-[#09090B] text-sm font-semibold rounded-lg hover:from-amber-300 hover:to-yellow-400 disabled:opacity-50 transition-all flex items-center gap-1.5 whitespace-nowrap shrink-0"
                  >
                    <Send className="w-4 h-4" aria-hidden="true" />
                    <span>{submitting ? 'Evaluating...' : 'Submit Answer'}</span>
                  </button>
                </div>
              </form>
            ) : (
              <div className="p-4 border-t border-amber-500/15 bg-[#0D0D12] flex items-center justify-between">
                <span className="text-xs text-[#C7BFAE]">
                  Verification session complete ({session.status === 'passed' ? 'Approved' : 'Escalated to Security'}).
                </span>
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 bg-[#1D1D26] border border-amber-500/30 text-[#F5F2EB] text-sm font-medium rounded-lg hover:bg-[#262632] transition-colors"
                >
                  Done
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
