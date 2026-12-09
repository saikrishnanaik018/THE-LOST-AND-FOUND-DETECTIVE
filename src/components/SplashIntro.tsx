import React, { useEffect } from 'react';
import { motion } from 'motion/react';
import { BrandLogo } from './BrandLogo';

export interface SplashIntroProps {
  onComplete: () => void;
}

/**
 * Animated opening crest intro displayed briefly on initial launch with immediate Skip support.
 */
export const SplashIntro: React.FC<SplashIntroProps> = ({ onComplete }) => {
  useEffect(() => {
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const durationMs = prefersReduced ? 450 : 1650;
    const timer = window.setTimeout(onComplete, durationMs);

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onComplete();
    };
    window.addEventListener('keydown', onKeyDown);

    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [onComplete]);

  return (
    <motion.div
      role="status"
      aria-label="Opening The Lost and Found Detective"
      initial={{ opacity: 1 }}
      exit={{ opacity: 0, scale: 1.03 }}
      transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
      className="fixed inset-0 z-50 bg-[#070709] flex flex-col items-center justify-center px-6 overflow-hidden select-none"
    >
      {/* Subtle Ambient Gold Radial Bloom */}
      <motion.div
        aria-hidden="true"
        initial={{ opacity: 0, scale: 0.7 }}
        animate={{ opacity: [0.25, 0.7, 0.45], scale: [0.8, 1.15, 1.05] }}
        transition={{ duration: 1.5, ease: 'easeOut' }}
        className="absolute w-[420px] h-[420px] rounded-full bg-radial from-amber-500/20 via-amber-500/5 to-transparent pointer-events-none"
      />

      <div className="relative flex flex-col items-center text-center space-y-5">
        {/* Rotating Precision Radar Ring + Tactile 3D Crest */}
        <div className="relative flex items-center justify-center w-28 h-28">
          <motion.div
            aria-hidden="true"
            initial={{ rotate: -45, opacity: 0, scale: 0.7 }}
            animate={{ rotate: 180, opacity: 0.85, scale: 1 }}
            transition={{ duration: 1.5, ease: [0.16, 1, 0.3, 1] }}
            className="absolute inset-0 rounded-full border border-dashed border-amber-400/50"
          />
          <motion.div
            aria-hidden="true"
            initial={{ rotate: 45, opacity: 0, scale: 0.85 }}
            animate={{ rotate: -90, opacity: 0.45, scale: 1.18 }}
            transition={{ duration: 1.5, ease: [0.16, 1, 0.3, 1] }}
            className="absolute inset-0 rounded-full border border-amber-500/30"
          />

          <motion.div
            initial={{ opacity: 0, scale: 0.65, rotateY: -35 }}
            animate={{ opacity: 1, scale: 1, rotateY: 0 }}
            transition={{ type: 'spring', stiffness: 220, damping: 18 }}
          >
            <BrandLogo size={76} className="drop-shadow-[0_0_24px_rgba(245,158,11,0.45)]" />
          </motion.div>
        </div>

        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45, delay: 0.2, ease: [0.16, 1, 0.3, 1] }}
          className="space-y-1.5"
        >
          <p className="font-display text-2xl sm:text-3xl font-bold tracking-tight gold-shimmer-text">
            The Lost &amp; Found Detective
          </p>
          <p className="text-xs sm:text-sm text-[#A89F91]">
            Real GPS Mapping · Photo Intake · Verified Recovery
          </p>
        </motion.div>

        {/* Smooth Progress Sweep */}
        <div className="w-44 h-1 rounded-full bg-[#16161D] overflow-hidden border border-amber-500/20">
          <motion.div
            initial={{ scaleX: 0 }}
            animate={{ scaleX: 1 }}
            transition={{ duration: 1.35, ease: [0.22, 1, 0.36, 1] }}
            style={{ transformOrigin: 'left center' }}
            className="h-full w-full bg-gradient-to-r from-amber-500 via-yellow-300 to-amber-500"
          />
        </div>

        <button
          type="button"
          onClick={onComplete}
          className="mt-2 px-3.5 py-1.5 text-xs font-medium text-[#A89F91] hover:text-amber-300 border border-amber-500/20 hover:border-amber-400/50 rounded-lg transition-colors"
        >
          Skip Intro
        </button>
      </div>
    </motion.div>
  );
};
