import React from 'react';
import { CheckCircle2, Download, MapPin, ShieldCheck, X } from 'lucide-react';
import { buildDeterministicQrGrid, estimateWalkMinutes, formatDistanceMeters } from '../agents/locationLogic';
import { haversineMeters } from '../agents/matchingLogic';
import type { DetectiveItem, DetectiveMatch, LiveLocationState, UserProfile } from '../types';

interface RecoveryPassModalProps {
  match: DetectiveMatch;
  lostItem?: DetectiveItem;
  foundItem?: DetectiveItem;
  handoffCode: string;
  handoffLocation: string;
  handoffType: string;
  profile: UserProfile | null;
  liveLocation: LiveLocationState;
  onClose: () => void;
}

export const RecoveryPassModal: React.FC<RecoveryPassModalProps> = ({
  match,
  lostItem,
  foundItem,
  handoffCode,
  handoffLocation,
  handoffType,
  profile,
  liveLocation,
  onClose,
}) => {
  const qrGrid = buildDeterministicQrGrid(`${handoffCode}-${match.id}`, 15);

  const liveDistanceMeters =
    liveLocation.enabled &&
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

  const handleDownloadPass = () => {
    const lines = [
      'NORTHBRIDGE LOST & FOUND DETECTIVE — OFFICIAL RECOVERY PASS',
      '==============================================================',
      `Release Code : ${handoffCode}`,
      `Claimant     : ${profile?.displayName || 'Verified Campus Member'} (${profile?.campusId || 'NB-VERIFIED'})`,
      `Item         : ${foundItem?.title || lostItem?.title || 'Verified Belonging'}`,
      `Case Pair    : ${lostItem?.caseCode || 'N/A'} <-> ${foundItem?.caseCode || 'N/A'}`,
      `Handoff Type : ${handoffType === 'security_desk' ? 'Campus Security Desk Release' : '24/7 Smart Locker PIN'}`,
      `Pickup Spot  : ${handoffLocation}`,
      liveDistanceMeters !== null
        ? `Live Walk    : ${formatDistanceMeters(liveDistanceMeters)} (~${estimateWalkMinutes(liveDistanceMeters)} min walk from current GPS)`
        : 'Live Walk    : Enable Live GPS to calculate turn distance',
      `Issued At    : ${new Date().toISOString()}`,
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `recovery-pass-${handoffCode}.txt`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="recovery-pass-title"
    >
      <div className="bg-[#111116] border border-amber-500/35 rounded-xl w-full max-w-lg overflow-hidden shadow-2xl">
        <div className="px-6 py-4 border-b border-amber-500/20 bg-[#0D0D12] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-amber-400" aria-hidden="true" />
            <h2 id="recovery-pass-title" className="text-base font-semibold text-[#F5F2EB]">
              Smart Recovery Pickup Pass
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close recovery pass"
            className="p-1.5 rounded-lg text-[#A89F91] hover:text-[#F5F2EB] hover:bg-[#1B1B24]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-5">
          {/* QR & PIN Block */}
          <div className="flex flex-col sm:flex-row items-center gap-5 bg-[#17171F] border border-amber-500/25 rounded-xl p-4">
            <svg
              viewBox="0 0 15 15"
              className="w-28 h-28 bg-white p-2 border border-amber-400/50 rounded-lg shrink-0"
              role="img"
              aria-label={`QR code for release pass ${handoffCode}`}
            >
              {qrGrid.map((row, r) =>
                row.map((filled, c) =>
                  filled ? (
                    <rect key={`${r}-${c}`} x={c} y={r} width={1} height={1} fill="#09090b" />
                  ) : null
                )
              )}
            </svg>

            <div className="space-y-1.5 text-center sm:text-left">
              <p className="text-xs text-[#A89F91]">
                {handoffType === 'security_desk' ? 'Security Desk Release Code' : 'Smart Locker PIN'}
              </p>
              <p className="text-2xl font-bold font-mono tabular-nums text-amber-300 tracking-wide">
                {handoffCode}
              </p>
              <p className="text-xs font-medium text-[#F5F2EB]">
                {foundItem?.title || lostItem?.title}
              </p>
              <p className="text-[11px] font-mono tabular-nums text-[#A89F91]">
                Claimant: {profile?.displayName || 'Campus Member'} · {profile?.campusId || 'NB-VERIFIED'}
              </p>
            </div>
          </div>

          {/* Pickup Location & Live Walk */}
          <div className="space-y-2 text-xs">
            <div className="flex items-start gap-2 text-[#F5F2EB]">
              <MapPin className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" aria-hidden="true" />
              <div>
                <p className="font-semibold">{handoffLocation}</p>
                {liveDistanceMeters !== null ? (
                  <p className="text-amber-300 font-mono tabular-nums mt-0.5">
                    Live GPS distance: {formatDistanceMeters(liveDistanceMeters)} (
                    {estimateWalkMinutes(liveDistanceMeters)} min walk from your location)
                  </p>
                ) : (
                  <p className="text-[#A89F91] mt-0.5">
                    Enable Live GPS for real-time walking ETA to this pickup kiosk.
                  </p>
                )}
              </div>
            </div>
          </div>

          {/* Chain of Custody Steps */}
          <div className="border-t border-amber-500/15 pt-3 space-y-2">
            <p className="text-xs font-semibold text-[#D4CCB8]">Chain of Custody</p>
            <div className="grid grid-cols-3 gap-2 text-[11px]">
              <div className="flex items-center gap-1 text-emerald-400 font-medium">
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>Intake Logged</span>
              </div>
              <div className="flex items-center gap-1 text-emerald-400 font-medium">
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>Blind Quiz Passed</span>
              </div>
              <div className="flex items-center gap-1 text-amber-300 font-medium">
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>Ready for Pickup</span>
              </div>
            </div>
          </div>
        </div>

        <div className="px-6 py-3.5 border-t border-amber-500/20 bg-[#0D0D12] flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={handleDownloadPass}
            className="px-4 py-2 text-xs font-semibold bg-[#181822] border border-amber-500/30 text-[#F5F2EB] rounded-lg hover:bg-[#21212E] flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5 text-amber-400" aria-hidden="true" />
            <span>Download Pass</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-semibold bg-gradient-to-r from-amber-400 to-yellow-500 text-[#09090B] rounded-lg hover:from-amber-300 hover:to-yellow-400"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
