import { describe, expect, it } from 'vitest';
import {
  buildDeterministicEmbedding,
  computeSpatialScore,
  computeTemporalScore,
  computeWeightedConfidence,
  cosineSimilarity,
  haversineMeters,
  rankMatchesForItem,
  type SpatialTemporalCandidate,
} from '../src/agents/matchingLogic';
import {
  buildDeterministicQrGrid,
  estimateWalkMinutes,
  formatDistanceMeters,
  gpsToWorldXZ,
  maskCampusId,
  worldXZToGps,
} from '../src/agents/locationLogic';
import { CAMPUS_ZONES } from '../src/data/campusZones';

describe('Matching Engine & Spatial-Temporal Scoring', () => {
  it('computes cosine similarity for identical, orthogonal, and invalid vectors', () => {
    expect(cosineSimilarity([1, 0, 0], [1, 0, 0])).toBeCloseTo(1, 5);
    expect(cosineSimilarity([1, 0, 0], [0, 1, 0])).toBe(0);
    expect(cosineSimilarity([], [])).toBe(0);
    expect(cosineSimilarity([1, 2], [1])).toBe(0);
    expect(cosineSimilarity([0, 0, 0], [1, 2, 3])).toBe(0);
  });

  it('computes Haversine distance accurately between nearby and distant campus coordinates', () => {
    const sameSpot = haversineMeters(37.8719, -122.2595, 37.8719, -122.2595);
    const nearby = haversineMeters(37.8719, -122.2595, 37.8725, -122.259);
    expect(sameSpot).toBe(0);
    expect(nearby).toBeGreaterThan(50);
    expect(nearby).toBeLessThan(150);
  });

  it('rewards same-zone proximity and penalizes distant locations', () => {
    const close = computeSpatialScore(
      37.8719,
      -122.2595,
      37.872,
      -122.2594,
      'alder-library',
      'alder-library'
    );
    const medium = computeSpatialScore(
      37.8719,
      -122.2595,
      37.8732,
      -122.2582,
      'alder-library',
      'north-quad'
    );
    const far = computeSpatialScore(
      37.8719,
      -122.2595,
      37.878,
      -122.248,
      'alder-library',
      'fieldhouse-arena'
    );

    expect(close.score).toBeGreaterThanOrEqual(95);
    expect(medium.score).toBeLessThan(close.score);
    expect(far.score).toBeLessThan(medium.score);
    expect(far.score).toBeGreaterThanOrEqual(12);
  });

  it('enforces found >= lost temporal alignment and allows minor recall tolerance', () => {
    const lostAt = new Date('2026-12-07T10:00:00Z');
    const foundShortlyAfter = new Date('2026-12-07T13:30:00Z');
    const foundSlightClockDrift = new Date('2026-12-07T09:30:00Z');
    const foundMuchEarlier = new Date('2026-12-06T08:00:00Z');
    const foundTwoWeeksLater = new Date('2026-12-22T10:00:00Z');

    expect(computeTemporalScore(lostAt, foundShortlyAfter).score).toBe(98);
    expect(computeTemporalScore(lostAt, foundSlightClockDrift).score).toBe(82);
    expect(computeTemporalScore(lostAt, foundMuchEarlier).score).toBeLessThanOrEqual(25);
    expect(computeTemporalScore(lostAt, foundTwoWeeksLater).score).toBeLessThan(60);
  });

  it('clamps weighted confidence strictly within 0-100', () => {
    expect(computeWeightedConfidence(100, 100, 100)).toBe(100);
    expect(computeWeightedConfidence(0, 0, 0)).toBe(0);
    expect(computeWeightedConfidence(140, 140, 140)).toBe(100);
    expect(computeWeightedConfidence(-50, 0, 0)).toBe(0);
  });

  it('produces normalized unit deterministic embeddings with matching token similarity', () => {
    const a = buildDeterministicEmbedding('Sony WH-1000XM5 black wireless headphones');
    const b = buildDeterministicEmbedding('Sony WH-1000XM5 matte black headphones wireless');
    const c = buildDeterministicEmbedding('Silver water bottle stainless steel');

    expect(a).toHaveLength(768);
    const norm = Math.sqrt(a.reduce((sum, val) => sum + val * val, 0));
    expect(norm).toBeCloseTo(1, 3);
    expect(cosineSimilarity(a, b)).toBeGreaterThan(cosineSimilarity(a, c));
  });

  it('ranks aligned lost-to-found candidates, excludes same-type items, and orders descending', () => {
    const lostItem: SpatialTemporalCandidate = {
      id: 1,
      caseCode: 'LF-101',
      type: 'lost',
      title: 'Sony WH-1000XM5 Headphones',
      category: 'Electronics',
      brand: 'Sony',
      primaryColor: 'Midnight Black',
      locationZone: 'alder-library',
      locationName: 'Alder Library',
      latitude: 37.8719,
      longitude: -122.2595,
      occurredAt: new Date('2026-12-07T09:00:00Z'),
      embedding: buildDeterministicEmbedding(
        'Sony WH-1000XM5 midnight black wireless headphones leather earcups'
      ),
    };

    const candidates: SpatialTemporalCandidate[] = [
      {
        ...lostItem,
        id: 99,
        type: 'lost',
      },
      {
        id: 2,
        caseCode: 'FD-201',
        type: 'found',
        title: 'Black Sony Wireless Headphones',
        category: 'Electronics',
        brand: 'Sony',
        primaryColor: 'Black',
        locationZone: 'alder-library',
        locationName: 'Alder Library Front Desk',
        latitude: 37.872,
        longitude: -122.2594,
        occurredAt: new Date('2026-12-07T11:30:00Z'),
        embedding: buildDeterministicEmbedding(
          'Sony WH-1000XM5 black wireless over ear headphones matte finish'
        ),
      },
      {
        id: 4,
        caseCode: 'FD-204',
        type: 'found',
        title: 'Sony Headphones Case Only',
        category: 'Electronics',
        brand: 'Sony',
        primaryColor: 'Black',
        locationZone: 'north-quad',
        locationName: 'North Quad',
        latitude: 37.8735,
        longitude: -122.258,
        occurredAt: new Date('2026-12-08T10:00:00Z'),
        embedding: buildDeterministicEmbedding('Sony black headphones travel pouch'),
      },
      {
        id: 3,
        caseCode: 'FD-202',
        type: 'found',
        title: 'Fujifilm X-T30 Camera',
        category: 'Photography',
        brand: 'Fujifilm',
        primaryColor: 'Silver',
        locationZone: 'fieldhouse-arena',
        locationName: 'Fieldhouse Arena',
        latitude: 37.8708,
        longitude: -122.2564,
        occurredAt: new Date('2026-12-07T18:00:00Z'),
        embedding: buildDeterministicEmbedding('Silver Fujifilm camera leather wrist strap'),
      },
    ];

    const ranked = rankMatchesForItem(lostItem, candidates, 55);
    expect(ranked).toHaveLength(2);
    expect(ranked[0].foundItemId).toBe(2);
    expect(ranked[1].foundItemId).toBe(4);
    expect(ranked[0].confidenceScore).toBeGreaterThan(ranked[1].confidenceScore);
    expect(ranked[0].confidenceScore).toBeGreaterThanOrEqual(75);
    expect(ranked[0].reasoning).toContain('multimodal similarity');
    expect(ranked[0].reasoning).toContain('after loss');
  });

  it('projects GPS coordinates to 3D world XZ bounds and formats campus distances/QR grids', () => {
    for (const zone of CAMPUS_ZONES) {
      const world = gpsToWorldXZ(zone.latitude, zone.longitude);
      expect(Math.abs(world.x)).toBeLessThanOrEqual(18);
      expect(Math.abs(world.z)).toBeLessThanOrEqual(12);

      const roundTrip = worldXZToGps(world.x, world.z);
      expect(Math.abs(roundTrip.latitude - zone.latitude)).toBeLessThan(0.0005);
      expect(Math.abs(roundTrip.longitude - zone.longitude)).toBeLessThan(0.0005);
    }

    expect(formatDistanceMeters(142)).toBe('142m');
    expect(formatDistanceMeters(1250)).toBe('1.25km');
    expect(formatDistanceMeters(-5)).toBe('0m');
    expect(estimateWalkMinutes(40)).toBe(1);
    expect(estimateWalkMinutes(240)).toBe(3);
    expect(maskCampusId('NB-2026-4418')).toBe('NB-••418');
    expect(maskCampusId('')).toBe('NB-••••');

    const gridA = buildDeterministicQrGrid('NB-4821', 15);
    const gridB = buildDeterministicQrGrid('NB-4821', 15);
    expect(gridA).toHaveLength(15);
    expect(gridA).toEqual(gridB);
    expect(gridA[0][0]).toBe(true);
    expect(gridA[2][2]).toBe(true);
    expect(gridA[1][1]).toBe(false);
  });
});
