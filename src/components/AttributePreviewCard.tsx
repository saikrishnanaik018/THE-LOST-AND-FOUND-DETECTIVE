import React from 'react';
import type { VisionIntakeResult } from '../agents/geminiService';

export interface AttributePreviewCardProps {
  type: 'lost' | 'found';
  analysis: VisionIntakeResult | null;
}

/**
 * Displays extracted item metadata tags and generated blind verification prompts.
 */
export const AttributePreviewCard: React.FC<AttributePreviewCardProps> = React.memo(
  ({ type, analysis }) => (
    <div className="bg-[#111116] border border-amber-500/20 rounded-xl p-5 space-y-3 card-3d">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold text-[#F5F2EB]">Item Attribute Preview</h3>
        <span className="text-xs text-amber-400/80 font-mono">
          {analysis ? 'Extraction Ready' : 'Awaiting Preview'}
        </span>
      </div>

      {analysis ? (
        <div className="space-y-3 text-sm">
          <div className="grid grid-cols-2 gap-3 text-xs">
            <div>
              <span className="text-[#A89F91] block">Normalized Title</span>
              <span className="font-medium text-[#F5F2EB]">{analysis.title}</span>
            </div>
            <div>
              <span className="text-[#A89F91] block">Category &amp; Brand</span>
              <span className="font-medium text-[#F5F2EB]">
                {analysis.category} · {analysis.brand}
              </span>
            </div>
            <div>
              <span className="text-[#A89F91] block">Primary / Secondary Color</span>
              <span className="font-medium text-[#F5F2EB]">
                {analysis.primaryColor} · {analysis.secondaryColor}
              </span>
            </div>
            <div>
              <span className="text-[#A89F91] block">Condition &amp; Value</span>
              <span className="font-medium font-mono tabular-nums text-amber-300">
                {analysis.condition} · ${analysis.estimatedValueUsd}
              </span>
            </div>
          </div>

          <div className="border-t border-amber-500/15 pt-2.5 text-xs text-[#E5DEC9]">
            <span className="text-[#A89F91] mr-1.5">Extracted tags:</span>{' '}
            <span>{analysis.aiTags.join(' · ')}</span>
          </div>

          {type === 'found' && analysis.hiddenDetails.length > 0 && (
            <div className="border-t border-amber-500/15 pt-2.5 text-xs text-[#E5DEC9] space-y-1">
              <span className="font-semibold text-amber-300 block">
                Generated Security Questions ({analysis.hiddenDetails.length})
              </span>
              {analysis.hiddenDetails.map((hd) => (
                <p key={hd.id} className="text-[#D4CCB8]">
                  {hd.questionPrompt}
                </p>
              ))}
            </div>
          )}
        </div>
      ) : (
        <p className="text-xs text-[#A89F91] leading-relaxed">
          Click <strong className="text-[#F5F2EB]">Preview Item Tags</strong> to extract structured
          tags from your description and photo before submitting, or submit directly to match
          against open reports.
        </p>
      )}
    </div>
  )
);

AttributePreviewCard.displayName = 'AttributePreviewCard';
