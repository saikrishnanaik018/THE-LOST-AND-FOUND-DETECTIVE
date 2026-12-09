import { describe, expect, it } from 'vitest';
import { buildCurvedMatchArcPoints, nextTourIndex } from '../src/agents/locationLogic';
import {
  buildCaseShareHash,
  computeDeviceTiltFromOrientation,
  computeTiltTransform,
  parseCaseHashCode,
  sortFeedItems,
} from '../src/services/motionPhysics';
import type { DetectiveItem, DetectiveMatch } from '../src/types';

function makeItem(overrides: Partial<DetectiveItem> = {}): DetectiveItem {
  return {
    id: 1,
    caseCode: 'LF-100',
    userId: 1,
    type: 'lost',
    status: 'scanning',
    title: 'Sample Item',
    description: 'Description text',
    category: 'Electronics',
    brand: 'Sony',
    primaryColor: 'Black',
    secondaryColor: 'None',
    distinguishingMarks: '',
    serialNumber: '',
    condition: 'Good',
    estimatedValueUsd: 100,
    highValue: false,
    aiTags: [],
    imageUrl: '',
    locationZone: 'alder-library',
    locationName: 'Alder Library',
    latitude: 37.8719,
    longitude: -122.2595,
    occurredAt: '2026-12-08T10:00:00Z',
    createdAt: '2026-12-08T10:05:00Z',
    ...overrides,
  };
}

describe('3D Tilt Physics, Feed Sorting & Share Hash Deep Links', () => {
  it('computes neutral center and clamped corner 3D tilt angles with glare coordinates', () => {
    const rect = { left: 100, top: 200, width: 200, height: 100 };

    const center = computeTiltTransform(200, 250, rect, 8);
    expect(center.rotateX).toBe(0);
    expect(center.rotateY).toBe(0);
    expect(center.glareX).toBe(50);
    expect(center.glareY).toBe(50);
    expect(center.scale).toBeGreaterThan(1);

    const topRight = computeTiltTransform(300, 200, rect, 8);
    expect(topRight.rotateY).toBe(8);
    expect(topRight.rotateX).toBe(8);
    expect(topRight.glareX).toBe(100);
    expect(topRight.glareY).toBe(0);

    const zeroRect = computeTiltTransform(50, 50, { left: 0, top: 0, width: 0, height: 0 }, 8);
    expect(zeroRect).toEqual({ rotateX: 0, rotateY: 0, glareX: 50, glareY: 50, scale: 1 });
  });

  it('converts mobile gyroscope orientation angles to bounded tilt rotations', () => {
    expect(computeDeviceTiltFromOrientation(null, null)).toEqual({ rotateX: 0, rotateY: 0 });
    expect(computeDeviceTiltFromOrientation(45, 0)).toEqual({ rotateX: 0, rotateY: 0 });

    const extreme = computeDeviceTiltFromOrientation(120, -90, 5);
    expect(extreme.rotateX).toBe(-5);
    expect(extreme.rotateY).toBe(-5);
  });

  it('sorts feed items by newest, value, match confidence, and nearest GPS distance', () => {
    const a = makeItem({
      id: 1,
      caseCode: 'LF-1',
      estimatedValueUsd: 120,
      occurredAt: '2026-12-07T08:00:00Z',
      latitude: 37.8719,
      longitude: -122.2595,
    });
    const b = makeItem({
      id: 2,
      caseCode: 'LF-2',
      estimatedValueUsd: 950,
      occurredAt: '2026-12-08T08:00:00Z',
      latitude: 37.88,
      longitude: -122.27,
    });
    const c = makeItem({
      id: 3,
      caseCode: 'LF-3',
      estimatedValueUsd: 350,
      occurredAt: '2026-12-06T08:00:00Z',
      latitude: 37.872,
      longitude: -122.2594,
    });

    expect(sortFeedItems([a, b, c], 'newest').map((i) => i.id)).toEqual([2, 1, 3]);
    expect(sortFeedItems([a, b, c], 'value_desc').map((i) => i.id)).toEqual([2, 3, 1]);

    const matchMap = new Map<number, DetectiveMatch>([
      [
        3,
        {
          id: 99,
          lostItemId: 3,
          foundItemId: 9,
          confidenceScore: 96,
          visualSimilarity: 95,
          spatialScore: 98,
          temporalScore: 96,
          reasoning: 'Match',
          status: 'pending',
          createdAt: '2026-12-08T09:00:00Z',
        },
      ],
    ]);
    expect(
      sortFeedItems([a, b, c], 'confidence_desc', { matchByItemId: matchMap }).map((i) => i.id)
    ).toEqual([3, 2, 1]);

    expect(
      sortFeedItems([b, c, a], 'nearest', {
        userCoords: { latitude: 37.8719, longitude: -122.2595 },
      }).map((i) => i.id)
    ).toEqual([1, 3, 2]);
  });

  it('builds and parses case dossier URL hash links safely', () => {
    const hash = buildCaseShareHash('LF-402');
    expect(hash).toBe('#case=LF-402');
    expect(parseCaseHashCode(hash)).toBe('LF-402');
    expect(parseCaseHashCode('')).toBeNull();
    expect(parseCaseHashCode('#other=123')).toBeNull();
  });

  it('generates curved geodesic match arcs and advances tour stop indices cyclically', () => {
    const arc = buildCurvedMatchArcPoints(37.8719, -122.2595, 37.875, -122.254, 10);
    expect(arc.length).toBe(11);
    expect(arc[0]).toEqual([37.8719, -122.2595]);
    expect(arc[arc.length - 1]).toEqual([37.875, -122.254]);

    // Midpoint should bow off the straight line
    const mid = arc[5];
    const linearLat = (37.8719 + 37.875) / 2;
    const linearLng = (-122.2595 + -122.254) / 2;
    expect(mid[0] !== linearLat || mid[1] !== linearLng).toBe(true);

    // Coincident coordinates fall back to endpoints without NaN
    expect(buildCurvedMatchArcPoints(37.87, -122.25, 37.87, -122.25)).toEqual([
      [37.87, -122.25],
      [37.87, -122.25],
    ]);

    expect(nextTourIndex(0, 4)).toBe(1);
    expect(nextTourIndex(3, 4)).toBe(0);
    expect(nextTourIndex(-2, 4)).toBe(0);
    expect(nextTourIndex(1, 0)).toBe(0);
  });
});
