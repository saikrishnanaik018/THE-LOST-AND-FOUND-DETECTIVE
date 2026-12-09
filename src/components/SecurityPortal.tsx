import React, { useState } from 'react';
import { CheckCircle2, ShieldAlert, XCircle } from 'lucide-react';
import { getErrorMessage } from '../services/validation';
import type { DetectiveItem, DisputeCase, FeedAnalytics } from '../types';

interface SecurityPortalProps {
  highValueItems: DetectiveItem[];
  disputes: DisputeCase[];
  analytics: FeedAnalytics;
  isAuthenticated: boolean;
  onSignIn: () => void;
  onResolveDispute: (disputeId: number, resolution: 'approve_release' | 'reject_claim') => Promise<void>;
}

export const SecurityPortal: React.FC<SecurityPortalProps> = ({
  highValueItems,
  disputes,
  analytics,
  isAuthenticated,
  onSignIn,
  onResolveDispute,
}) => {
  const [busyId, setBusyId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleAction = async (id: number, resolution: 'approve_release' | 'reject_claim') => {
    setError(null);
    setBusyId(id);
    try {
      await onResolveDispute(id, resolution);
    } catch (err: unknown) {
      setError(getErrorMessage(err, 'Unable to update dispute status.'));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <section aria-labelledby="security-portal-heading" className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 id="security-portal-heading" className="text-2xl font-bold tracking-tight text-[#F5F2EB]">
            Admin &amp; Security Desk Portal
          </h1>
          <p className="text-sm text-[#A89F91] mt-1">
            Custody overview for high-value belongings, escalated dispute resolution, and recovery metrics.
          </p>
        </div>

        {!isAuthenticated && (
          <button
            type="button"
            onClick={onSignIn}
            className="px-4 py-2 text-xs font-semibold bg-amber-500 text-[#070709] rounded-lg hover:bg-amber-400 transition-colors whitespace-nowrap shrink-0 self-start sm:self-auto"
          >
            Log in to Commit Decisions
          </button>
        )}
      </div>

      {error && (
        <div className="px-4 py-3 rounded-lg bg-rose-500/15 border border-rose-500/30 text-xs text-rose-200">
          {error}
        </div>
      )}

      {/* Dispute Resolution Queue */}
      <div className="space-y-3">
        <h2 className="text-lg font-semibold text-[#F5F2EB]">
          Dispute Resolution Queue ({disputes.length})
        </h2>

        {disputes.length === 0 ? (
          <div className="bg-[#111116] border border-amber-500/20 rounded-xl p-8 text-center">
            <p className="text-sm font-medium text-[#F5F2EB]">All escalated verification disputes resolved.</p>
            <p className="text-xs text-[#A89F91] mt-1">
              Claims falling below the 65% automated corroboration threshold appear here for dispatcher inspection.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {disputes.map((d) => (
              <div
                key={d.id}
                className="bg-[#111116] border border-amber-500/20 rounded-xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-5 card-3d"
              >
                <div className="space-y-2 max-w-2xl">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="font-semibold text-rose-400 flex items-center gap-1">
                      <ShieldAlert className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Escalated Claim</span>
                    </span>
                    <span aria-hidden="true" className="text-amber-500/30">·</span>
                    <span className="font-mono tabular-nums text-[#A89F91]">
                      {d.foundCaseCode} ↔ {d.lostCaseCode}
                    </span>
                    <span aria-hidden="true" className="text-amber-500/30">·</span>
                    <span className="font-mono tabular-nums text-amber-300">
                      Verification Score: {d.score}%
                    </span>
                    <span aria-hidden="true" className="text-amber-500/30">·</span>
                    <span className="font-mono tabular-nums text-[#E5DEC9]">
                      Est. ${d.estimatedValueUsd}
                    </span>
                  </div>

                  <h3 className="text-base font-semibold text-[#F5F2EB]">{d.foundItemTitle}</h3>

                  <p className="text-xs text-[#D4CCB8] leading-relaxed">
                    {d.disputeNote || 'Claimant requires manual ID or serial number inspection at the Security Desk.'}
                  </p>
                  <p className="text-xs text-[#A89F91]">Custody hub: {d.handoffLocation}</p>
                </div>

                <div className="flex items-center gap-2.5 shrink-0">
                  <button
                    type="button"
                    disabled={busyId === d.id}
                    onClick={() => handleAction(d.id, 'approve_release')}
                    className="px-3.5 py-2 text-xs font-semibold bg-emerald-600 text-white rounded-lg hover:bg-emerald-500 disabled:opacity-50 transition-colors flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Approve Release</span>
                  </button>
                  <button
                    type="button"
                    disabled={busyId === d.id}
                    onClick={() => handleAction(d.id, 'reject_claim')}
                    className="px-3.5 py-2 text-xs font-semibold bg-[#16161D] text-rose-300 border border-rose-500/35 rounded-lg hover:bg-rose-500/15 disabled:opacity-50 transition-colors flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <XCircle className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Reject Claim</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* High-Value Custody Ledger */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold text-[#F5F2EB]">
            High-Value Custody Ledger (&ge; $250)
          </h2>
          <span className="text-xs font-mono tabular-nums text-amber-400/80">
            {highValueItems.length} items tracked
          </span>
        </div>

        <div className="bg-[#111116] border border-amber-500/20 rounded-xl overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-amber-500/20 bg-[#16161D] text-xs font-semibold text-[#A89F91]">
                <th className="py-2.5 px-4">Case ID</th>
                <th className="py-2.5 px-4">Belonging</th>
                <th className="py-2.5 px-4">Category</th>
                <th className="py-2.5 px-4">Custody Location</th>
                <th className="py-2.5 px-4 text-right">Est. Value</th>
                <th className="py-2.5 px-4">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-amber-500/10 text-xs">
              {highValueItems.map((item) => (
                <tr key={item.id} className="hover:bg-amber-500/[0.04] transition-colors h-10">
                  <td className="py-2.5 px-4 font-mono tabular-nums text-amber-300 whitespace-nowrap">
                    {item.caseCode}
                  </td>
                  <td className="py-2.5 px-4 font-medium text-[#F5F2EB]">{item.title}</td>
                  <td className="py-2.5 px-4 text-[#A89F91] whitespace-nowrap">{item.category}</td>
                  <td className="py-2.5 px-4 text-[#D4CCB8]">{item.locationName}</td>
                  <td className="py-2.5 px-4 font-mono tabular-nums text-right text-[#F5F2EB] whitespace-nowrap">
                    ${item.estimatedValueUsd.toLocaleString()}
                  </td>
                  <td className="py-2.5 px-4 whitespace-nowrap font-medium text-amber-400 capitalize">
                    {item.status}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Recovery Analytics Summary */}
      <div className="bg-[#111116] border border-amber-500/20 rounded-xl p-5 grid grid-cols-1 sm:grid-cols-3 gap-6 card-3d">
        <div>
          <p className="text-xs text-[#A89F91]">Match Precision Rate</p>
          <p className="text-xl font-bold font-mono tabular-nums text-amber-400 mt-1">
            {analytics.avgConfidenceScore}%
          </p>
          <p className="text-xs text-[#A89F91] mt-1">
            Weighted across vector embedding, zone distance, and timestamp order.
          </p>
        </div>
        <div>
          <p className="text-xs text-[#A89F91]">Total Indexed Belongings</p>
          <p className="text-xl font-bold font-mono tabular-nums text-[#F5F2EB] mt-1">
            {analytics.totalCases}
          </p>
          <p className="text-xs text-[#A89F91] mt-1">
            Active cases indexed and matched in custody pool.
          </p>
        </div>
        <div>
          <p className="text-xs text-[#A89F91]">Automated Recovery Rate</p>
          <p className="text-xl font-bold font-mono tabular-nums text-emerald-400 mt-1">
            {analytics.totalCases
              ? Math.round((analytics.recoveredItems / analytics.totalCases) * 100)
              : 0}
            %
          </p>
          <p className="text-xs text-[#A89F91] mt-1">
            Items released via Smart Locker PIN or Desk Pass.
          </p>
        </div>
      </div>
    </section>
  );
};
