import { useCallback, useEffect, useState } from 'react';
import { computeDeviceTiltFromOrientation } from '../services/motionPhysics';

const MOTION_PREF_KEY = 'lfd_motion_mode';
const SAVED_CASES_KEY = 'lfd_saved_case_ids';

export type AppMotionMode = 'tilt' | 'calm';

/**
 * Manages user preference for realistic 3D tilt & kinetic motion while respecting OS reduced-motion.
 */
export function useMotionMode(): {
  motionMode: AppMotionMode;
  tiltEnabled: boolean;
  toggleMotionMode: () => void;
} {
  const [motionMode, setMotionMode] = useState<AppMotionMode>(() => {
    if (typeof window === 'undefined') return 'tilt';
    try {
      const saved = window.localStorage.getItem(MOTION_PREF_KEY);
      if (saved === 'calm' || saved === 'tilt') return saved;
      if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
        return 'calm';
      }
    } catch {
      // Ignore storage access errors in private browsing contexts
    }
    return 'tilt';
  });

  const toggleMotionMode = useCallback(() => {
    setMotionMode((prev) => {
      const next: AppMotionMode = prev === 'tilt' ? 'calm' : 'tilt';
      try {
        window.localStorage.setItem(MOTION_PREF_KEY, next);
      } catch {
        // Ignore storage write errors
      }
      return next;
    });
  }, []);

  return {
    motionMode,
    tiltEnabled: motionMode === 'tilt',
    toggleMotionMode,
  };
}

/**
 * Persists user-bookmarked case IDs locally so users can track priority items across sessions.
 */
export function useSavedCases(): {
  savedIds: Set<number>;
  toggleSavedCase: (itemId: number) => void;
} {
  const [savedIds, setSavedIds] = useState<Set<number>>(() => {
    if (typeof window === 'undefined') return new Set();
    try {
      const raw = window.localStorage.getItem(SAVED_CASES_KEY);
      if (!raw) return new Set();
      const parsed = JSON.parse(raw) as unknown;
      if (Array.isArray(parsed)) {
        return new Set(parsed.filter((n): n is number => typeof n === 'number' && Number.isFinite(n)));
      }
    } catch {
      // Ignore malformed storage values
    }
    return new Set();
  });

  const toggleSavedCase = useCallback((itemId: number) => {
    setSavedIds((prev) => {
      const next = new Set(prev);
      if (next.has(itemId)) {
        next.delete(itemId);
      } else {
        next.add(itemId);
      }
      try {
        window.localStorage.setItem(SAVED_CASES_KEY, JSON.stringify(Array.from(next)));
      } catch {
        // Ignore storage write errors
      }
      return next;
    });
  }, []);

  return { savedIds, toggleSavedCase };
}

/**
 * Listens passively to device orientation events when tilt motion is active.
 */
export function useGyroscopeTilt(enabled: boolean): { rotateX: number; rotateY: number } {
  const [tilt, setTilt] = useState({ rotateX: 0, rotateY: 0 });

  useEffect(() => {
    if (!enabled || typeof window === 'undefined' || !('DeviceOrientationEvent' in window)) {
      setTilt({ rotateX: 0, rotateY: 0 });
      return;
    }

    let rafId = 0;
    const onOrientation = (ev: DeviceOrientationEvent) => {
      if (rafId) return;
      rafId = window.requestAnimationFrame(() => {
        rafId = 0;
        setTilt(computeDeviceTiltFromOrientation(ev.beta, ev.gamma, 4.5));
      });
    };

    window.addEventListener('deviceorientation', onOrientation, { passive: true });
    return () => {
      window.removeEventListener('deviceorientation', onOrientation);
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [enabled]);

  return tilt;
}
