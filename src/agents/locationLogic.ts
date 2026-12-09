import { coordsToMapPct, mapPctToCoords } from '../data/campusZones.ts';

export const WORLD_HALF_WIDTH = 18;
export const WORLD_HALF_DEPTH = 12;

export function gpsToWorldXZ(latitude: number, longitude: number): { x: number; z: number } {
  const { xPct, yPct } = coordsToMapPct(latitude, longitude);
  const x = ((xPct - 50) / 50) * WORLD_HALF_WIDTH;
  const z = ((yPct - 50) / 50) * WORLD_HALF_DEPTH;
  return {
    x: Number(x.toFixed(3)),
    z: Number(z.toFixed(3)),
  };
}

export function worldXZToGps(x: number, z: number): { latitude: number; longitude: number } {
  const xPct = Math.max(6, Math.min(94, 50 + (x / WORLD_HALF_WIDTH) * 50));
  const yPct = Math.max(6, Math.min(94, 50 + (z / WORLD_HALF_DEPTH) * 50));
  return mapPctToCoords(xPct, yPct);
}

export function formatDistanceMeters(meters: number): string {
  if (!Number.isFinite(meters) || meters < 0) return '0m';
  if (meters < 1000) return `${Math.round(meters)}m`;
  return `${(meters / 1000).toFixed(2)}km`;
}

export function estimateWalkMinutes(meters: number): number {
  if (!Number.isFinite(meters) || meters <= 0) return 1;
  // Average brisk campus walking speed ~80 meters/minute
  return Math.max(1, Math.round(meters / 80));
}

export function maskCampusId(campusId: string): string {
  if (!campusId || campusId.length < 4) return 'NB-••••';
  return `${campusId.slice(0, 3)}••${campusId.slice(-3)}`;
}

export function buildDeterministicQrGrid(seed: string, size = 15): boolean[][] {
  const grid: boolean[][] = Array.from({ length: size }, () => Array(size).fill(false));

  const placeFinder = (top: number, left: number) => {
    for (let r = 0; r < 5; r++) {
      for (let c = 0; c < 5; c++) {
        const isBorder = r === 0 || r === 4 || c === 0 || c === 4;
        const isCenter = r === 2 && c === 2;
        grid[top + r][left + c] = isBorder || isCenter;
      }
    }
  };

  placeFinder(0, 0);
  placeFinder(0, size - 5);
  placeFinder(size - 5, 0);

  let hash = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    hash = Math.imul(hash ^ seed.charCodeAt(i), 16777619) >>> 0;
  }

  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      const inTopLeft = r < 6 && c < 6;
      const inTopRight = r < 6 && c >= size - 6;
      const inBottomLeft = r >= size - 6 && c < 6;
      if (inTopLeft || inTopRight || inBottomLeft) continue;

      hash = Math.imul(hash ^ (r * 31 + c * 17 + 7), 2246822519) >>> 0;
      grid[r][c] = (hash & 1) === 1;
    }
  }

  return grid;
}

/**
 * Generates smooth curved waypoints between two GPS coordinates for geodesic match overlays.
 */
export function buildCurvedMatchArcPoints(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number,
  steps = 16
): Array<[number, number]> {
  const safeSteps = Math.max(4, steps);
  const dLat = lat2 - lat1;
  const dLng = lng2 - lng1;
  const distance = Math.hypot(dLat, dLng);

  if (distance < 1e-6) {
    return [
      [lat1, lng1],
      [lat2, lng2],
    ];
  }

  // Orthogonal bow proportional to separation so short campus matches remain visibly curved
  const bow = distance * 0.22;
  const perpLat = (-dLng / distance) * bow;
  const perpLng = (dLat / distance) * bow;
  const ctrlLat = (lat1 + lat2) / 2 + perpLat;
  const ctrlLng = (lng1 + lng2) / 2 + perpLng;

  const points: Array<[number, number]> = [];
  for (let i = 0; i <= safeSteps; i++) {
    const t = i / safeSteps;
    const inv = 1 - t;
    const lat = inv * inv * lat1 + 2 * inv * t * ctrlLat + t * t * lat2;
    const lng = inv * inv * lng1 + 2 * inv * t * ctrlLng + t * t * lng2;
    points.push([Number(lat.toFixed(6)), Number(lng.toFixed(6))]);
  }
  return points;
}

/**
 * Advances a cyclic tour stop index safely within list bounds.
 */
export function nextTourIndex(currentIndex: number, totalStops: number): number {
  if (!Number.isFinite(totalStops) || totalStops <= 0) return 0;
  if (!Number.isFinite(currentIndex) || currentIndex < 0) return 0;
  return (Math.floor(currentIndex) + 1) % totalStops;
}

