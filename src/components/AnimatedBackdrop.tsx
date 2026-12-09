import React from 'react';

export interface AnimatedBackdropProps {
  enabled?: boolean;
}

const FLOATING_PARTICLES: ReadonlyArray<{
  left: string;
  top: string;
  size: number;
  delay: string;
  duration: string;
}> = [
  { left: '12%', top: '18%', size: 4, delay: '0s', duration: '9s' },
  { left: '28%', top: '72%', size: 3, delay: '1.4s', duration: '11s' },
  { left: '46%', top: '26%', size: 5, delay: '2.2s', duration: '13s' },
  { left: '63%', top: '82%', size: 3, delay: '0.8s', duration: '10s' },
  { left: '78%', top: '22%', size: 4, delay: '3.1s', duration: '12s' },
  { left: '89%', top: '61%', size: 5, delay: '1.9s', duration: '14s' },
  { left: '19%', top: '48%', size: 3, delay: '4.0s', duration: '12s' },
  { left: '71%', top: '44%', size: 4, delay: '2.7s', duration: '10s' },
];

/**
 * Hardware-composited ambient obsidian-gold background atmosphere with drifting aurora blooms,
 * topographic coordinate rings, and floating golden particles.
 */
export const AnimatedBackdrop: React.FC<AnimatedBackdropProps> = React.memo(({ enabled = true }) => (
  <div
    aria-hidden="true"
    className="pointer-events-none fixed inset-0 -z-10 overflow-hidden bg-[#070709]"
  >
    {/* Drifting Obsidian-Gold Atmospheric Light Orbs */}
    <div
      className={`absolute -top-40 -left-32 w-[560px] h-[560px] rounded-full opacity-55 ${
        enabled ? 'bg-orb-drift-slow' : ''
      }`}
      style={{
        background:
          'radial-gradient(circle, rgba(212, 175, 55, 0.16) 0%, rgba(245, 158, 11, 0.05) 45%, transparent 72%)',
      }}
    />

    <div
      className={`absolute top-1/4 -right-40 w-[620px] h-[620px] rounded-full opacity-45 ${
        enabled ? 'bg-orb-drift-reverse' : ''
      }`}
      style={{
        background:
          'radial-gradient(circle, rgba(245, 158, 11, 0.12) 0%, rgba(180, 130, 35, 0.04) 48%, transparent 74%)',
      }}
    />

    <div
      className={`absolute -bottom-48 left-1/3 w-[680px] h-[680px] rounded-full opacity-40 ${
        enabled ? 'bg-orb-drift-slow' : ''
      }`}
      style={{
        background:
          'radial-gradient(circle, rgba(251, 191, 36, 0.11) 0%, rgba(120, 53, 15, 0.04) 50%, transparent 75%)',
      }}
    />

    {/* Subtle Rotating Geometric Compass Contour Rings */}
    <svg
      viewBox="0 0 1200 1200"
      className={`absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[1150px] h-[1150px] opacity-[0.07] ${
        enabled ? 'bg-compass-spin' : ''
      }`}
    >
      <circle cx="600" cy="600" r="240" fill="none" stroke="#D4AF37" strokeWidth="1" strokeDasharray="6 10" />
      <circle cx="600" cy="600" r="390" fill="none" stroke="#F59E0B" strokeWidth="0.9" strokeDasharray="2 14" />
      <circle cx="600" cy="600" r="540" fill="none" stroke="#D4AF37" strokeWidth="0.75" strokeDasharray="12 18" />
    </svg>

    {/* Subtle Drifting Coordinate Micro-Particles */}
    {enabled &&
      FLOATING_PARTICLES.map((p, idx) => (
        <span
          key={idx}
          className="absolute rounded-full bg-amber-300/45 bg-mote-float"
          style={{
            left: p.left,
            top: p.top,
            width: `${p.size}px`,
            height: `${p.size}px`,
            animationDelay: p.delay,
            animationDuration: p.duration,
          }}
        />
      ))}
  </div>
));

AnimatedBackdrop.displayName = 'AnimatedBackdrop';
