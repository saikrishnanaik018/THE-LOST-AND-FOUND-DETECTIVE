import React, { useCallback, useRef, useState } from 'react';
import { computeTiltTransform, type TiltTransformState } from '../services/motionPhysics';

export interface TiltCard3DProps {
  children: React.ReactNode;
  className?: string;
  enabled?: boolean;
  maxTiltDeg?: number;
  ambientTilt?: { rotateX: number; rotateY: number };
  as?: 'div' | 'article' | 'section';
  onClick?: (e: React.MouseEvent<HTMLElement>) => void;
}

const NEUTRAL_TILT: TiltTransformState = {
  rotateX: 0,
  rotateY: 0,
  glareX: 50,
  glareY: 50,
  scale: 1,
};

/**
 * Tactile 3D tilt container tracking pointer movement and mobile orientation with a realistic brushed-gold sheen.
 */
export const TiltCard3D: React.FC<TiltCard3DProps> = React.memo(
  ({
    children,
    className = '',
    enabled = true,
    maxTiltDeg = 6.5,
    ambientTilt,
    as = 'div',
    onClick,
  }) => {
    const surfaceRef = useRef<HTMLElement | null>(null);
    const [tilt, setTilt] = useState<TiltTransformState>(NEUTRAL_TILT);
    const [active, setActive] = useState(false);

    const handlePointerMove = useCallback(
      (e: React.PointerEvent<HTMLElement>) => {
        if (!enabled || e.pointerType === 'touch') return;
        const el = surfaceRef.current;
        if (!el) return;
        const rect = el.getBoundingClientRect();
        setTilt(computeTiltTransform(e.clientX, e.clientY, rect, maxTiltDeg));
        setActive(true);
      },
      [enabled, maxTiltDeg]
    );

    const handlePointerLeave = useCallback(() => {
      setActive(false);
      setTilt(NEUTRAL_TILT);
    }, []);

    const rx = enabled ? (active ? tilt.rotateX : ambientTilt?.rotateX || 0) : 0;
    const ry = enabled ? (active ? tilt.rotateY : ambientTilt?.rotateY || 0) : 0;
    const scale = enabled && active ? tilt.scale : 1;

    const transformStyle: React.CSSProperties | undefined = enabled
      ? {
          transform: `perspective(1050px) rotateX(${rx}deg) rotateY(${ry}deg) scale3d(${scale}, ${scale}, ${scale})`,
          transition: active
            ? 'transform 90ms cubic-bezier(0.16, 1, 0.3, 1), box-shadow 180ms ease'
            : 'transform 340ms cubic-bezier(0.22, 1, 0.36, 1), box-shadow 300ms ease',
          willChange: active ? 'transform' : undefined,
        }
      : undefined;

    const Tag = as;

    return (
      <Tag
        ref={(node: HTMLElement | null) => {
          surfaceRef.current = node;
        }}
        onPointerMove={handlePointerMove}
        onPointerLeave={handlePointerLeave}
        onClick={onClick}
        style={transformStyle}
        className={`relative transform-gpu preserve-3d ${className}`}
      >
        {enabled && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 rounded-[inherit] transition-opacity duration-200 z-10"
            style={{
              opacity: active ? 0.85 : 0,
              background: `radial-gradient(380px circle at ${tilt.glareX}% ${tilt.glareY}%, rgba(251, 191, 36, 0.16), rgba(212, 175, 55, 0.05) 38%, transparent 65%)`,
            }}
          />
        )}
        {children}
      </Tag>
    );
  }
);

TiltCard3D.displayName = 'TiltCard3D';
