import { haversineMeters } from '../agents/matchingLogic';
import type { DetectiveItem, DetectiveMatch } from '../types';

export interface TiltRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface TiltTransformState {
  rotateX: number;
  rotateY: number;
  glareX: number;
  glareY: number;
  scale: number;
}

export type FeedSortOption = 'newest' | 'value_desc' | 'confidence_desc' | 'nearest';

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

/**
 * Computes damped 3D rotation angles and specular glare coordinates from pointer offsets inside a surface.
 */
export function computeTiltTransform(
  clientX: number,
  clientY: number,
  rect: TiltRect,
  maxTiltDeg = 7.5
): TiltTransformState {
  if (rect.width <= 0 || rect.height <= 0) {
    return { rotateX: 0, rotateY: 0, glareX: 50, glareY: 50, scale: 1 };
  }

  const relX = clamp((clientX - rect.left) / rect.width, 0, 1);
  const relY = clamp((clientY - rect.top) / rect.height, 0, 1);

  const rotateY = Number(((relX - 0.5) * 2 * maxTiltDeg).toFixed(2));
  const rotateX = Number(((0.5 - relY) * 2 * maxTiltDeg).toFixed(2));

  return {
    rotateX,
    rotateY,
    glareX: Number((relX * 100).toFixed(1)),
    glareY: Number((relY * 100).toFixed(1)),
    scale: 1.015,
  };
}

/**
 * Maps mobile device gyroscope orientation (`beta`, `gamma`) into subtle ambient tilt angles.
 */
export function computeDeviceTiltFromOrientation(
  beta: number | null,
  gamma: number | null,
  maxTiltDeg = 5.5
): { rotateX: number; rotateY: number } {
  if (beta === null || gamma === null || !Number.isFinite(beta) || !Number.isFinite(gamma)) {
    return { rotateX: 0, rotateY: 0 };
  }
  // Natural ergonomic holding pitch rests around 45 deg beta
  const normX = clamp((beta - 45) / 35, -1, 1);
  const normY = clamp(gamma / 35, -1, 1);
  return {
    rotateX: Number((-normX * maxTiltDeg).toFixed(2)),
    rotateY: Number((normY * maxTiltDeg).toFixed(2)),
  };
}

/**
 * Sorts detective feed items by recency, appraised value, match confidence, or GPS proximity.
 */
export function sortFeedItems(
  items: ReadonlyArray<DetectiveItem>,
  sortBy: FeedSortOption,
  options?: {
    matchByItemId?: ReadonlyMap<number, DetectiveMatch>;
    userCoords?: { latitude: number; longitude: number } | null;
  }
): DetectiveItem[] {
  const list = [...items];
  const matchMap = options?.matchByItemId;
  const userCoords = options?.userCoords;

  return list.sort((a, b) => {
    if (sortBy === 'value_desc') {
      return (b.estimatedValueUsd || 0) - (a.estimatedValueUsd || 0);
    }

    if (sortBy === 'confidence_desc') {
      const scoreB = matchMap?.get(b.id)?.confidenceScore ?? 0;
      const scoreA = matchMap?.get(a.id)?.confidenceScore ?? 0;
      if (scoreB !== scoreA) return scoreB - scoreA;
      return new Date(b.occurredAt).getTime() - new Date(a.occurredAt).getTime();
    }

    if (sortBy === 'nearest' && userCoords) {
      const distA = haversineMeters(userCoords.latitude, userCoords.longitude, a.latitude, a.longitude);
      const distB = haversineMeters(userCoords.latitude, userCoords.longitude, b.latitude, b.longitude);
      return distA - distB;
    }

    return new Date(b.occurredAt).getTime() - new Date(a.occurredAt).getTime();
  });
}

/**
 * Generates and parses URL hash fragments for sharing individual detective case dossiers.
 */
export function buildCaseShareHash(caseCode: string): string {
  return `#case=${encodeURIComponent(caseCode.trim())}`;
}

export function parseCaseHashCode(hash: string): string | null {
  if (!hash || !hash.startsWith('#case=')) return null;
  try {
    const raw = decodeURIComponent(hash.slice('#case='.length)).trim();
    return raw || null;
  } catch {
    return null;
  }
}
