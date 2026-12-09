import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildDeterministicEmbedding,
  computeSpatialScore,
  computeTemporalScore,
  computeWeightedConfidence,
  cosineSimilarity,
  rankMatchesForItem,
} from './matchingLogic';

test('cosineSimilarity returns 1 for identical vectors and 0 for orthogonal', () => {
  assert.equal(Math.round(cosineSimilarity([1, 0, 0], [1, 0, 0]) * 100), 100);
  assert.equal(cosineSimilarity([1, 0, 0], [0, 1, 0]), 0);
});

test('computeSpatialScore rewards same zone and close proximity', () => {
  const close = computeSpatialScore(37.8719, -122.2595, 37.8720, -122.2594, 'alder-library', 'alder-library');
  const far = computeSpatialScore(37.8719, -122.2595, 37.8708, -122.2564, 'alder-library', 'fieldhouse-arena');
  assert.ok(close.score >= 95);
  assert.ok(far.score < close.score);
});

test('computeTemporalScore enforces found >= lost timeline alignment', () => {
  const lostAt = new Date('2026-12-07T10:00:00Z');
  const validFoundAt = new Date('2026-12-07T13:30:00Z');
  const invalidFoundAt = new Date('2026-12-06T10:00:00Z');

  const valid = computeTemporalScore(lostAt, validFoundAt);
  const invalid = computeTemporalScore(lostAt, invalidFoundAt);

  assert.ok(valid.score >= 90);
  assert.ok(invalid.score <= 25);
});

test('rankMatchesForItem ranks semantically and spatially aligned found items highest', () => {
  const lostVec = buildDeterministicEmbedding('Sony WH-1000XM5 midnight black wireless headphones leather earcups');
  const matchingFoundVec = buildDeterministicEmbedding('Sony WH-1000XM5 black wireless over ear headphones matte finish');
  const unrelatedFoundVec = buildDeterministicEmbedding('Silver Fujifilm camera leather wrist strap');

  const lostItem = {
    id: 1,
    caseCode: 'LF-101',
    type: 'lost' as const,
    title: 'Sony WH-1000XM5 Headphones',
    category: 'Electronics',
    brand: 'Sony',
    primaryColor: 'Midnight Black',
    locationZone: 'alder-library',
    locationName: 'Alder Library',
    latitude: 37.8719,
    longitude: -122.2595,
    occurredAt: new Date('2026-12-07T09:00:00Z'),
    embedding: lostVec,
  };

  const candidates = [
    {
      id: 2,
      caseCode: 'FD-201',
      type: 'found' as const,
      title: 'Black Sony Wireless Headphones',
      category: 'Electronics',
      brand: 'Sony',
      primaryColor: 'Black',
      locationZone: 'alder-library',
      locationName: 'Alder Library Front Desk',
      latitude: 37.8720,
      longitude: -122.2594,
      occurredAt: new Date('2026-12-07T11:30:00Z'),
      embedding: matchingFoundVec,
    },
    {
      id: 3,
      caseCode: 'FD-202',
      type: 'found' as const,
      title: 'Fujifilm X-T30 Camera',
      category: 'Photography',
      brand: 'Fujifilm',
      primaryColor: 'Silver',
      locationZone: 'fieldhouse-arena',
      locationName: 'Fieldhouse Arena',
      latitude: 37.8708,
      longitude: -122.2564,
      occurredAt: new Date('2026-12-07T18:00:00Z'),
      embedding: unrelatedFoundVec,
    },
  ];

  const ranked = rankMatchesForItem(lostItem, candidates, 55);
  assert.equal(ranked.length, 1);
  assert.equal(ranked[0].foundItemId, 2);
  assert.ok(ranked[0].confidenceScore >= 75);
});

test('computeWeightedConfidence clamps to 0-100', () => {
  assert.equal(computeWeightedConfidence(100, 100, 100), 100);
  assert.equal(computeWeightedConfidence(0, 0, 0), 0);
});
