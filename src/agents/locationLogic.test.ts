import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildDeterministicQrGrid,
  estimateWalkMinutes,
  formatDistanceMeters,
  gpsToWorldXZ,
  maskCampusId,
  worldXZToGps,
} from './locationLogic.ts';
import { CAMPUS_ZONES } from '../data/campusZones.ts';

test('gpsToWorldXZ and worldXZToGps preserve campus zone locations within ~25m', () => {
  for (const zone of CAMPUS_ZONES) {
    const world = gpsToWorldXZ(zone.latitude, zone.longitude);
    assert.ok(Math.abs(world.x) <= 18, `x in bounds for ${zone.id}`);
    assert.ok(Math.abs(world.z) <= 12, `z in bounds for ${zone.id}`);

    const roundTrip = worldXZToGps(world.x, world.z);
    assert.ok(Math.abs(roundTrip.latitude - zone.latitude) < 0.0005);
    assert.ok(Math.abs(roundTrip.longitude - zone.longitude) < 0.0005);
  }
});

test('formatDistanceMeters and estimateWalkMinutes compute expected units', () => {
  assert.equal(formatDistanceMeters(142), '142m');
  assert.equal(formatDistanceMeters(1250), '1.25km');
  assert.equal(estimateWalkMinutes(40), 1);
  assert.equal(estimateWalkMinutes(240), 3);
});

test('maskCampusId conceals middle characters cleanly', () => {
  assert.equal(maskCampusId('NB-2026-4418'), 'NB-••418');
  assert.equal(maskCampusId(''), 'NB-••••');
});

test('buildDeterministicQrGrid produces repeatable odd-sized matrix with finder corners', () => {
  const g1 = buildDeterministicQrGrid('NB-4821', 15);
  const g2 = buildDeterministicQrGrid('NB-4821', 15);
  assert.equal(g1.length, 15);
  assert.deepEqual(g1, g2);
  // Top-left finder corners
  assert.equal(g1[0][0], true);
  assert.equal(g1[2][2], true);
  assert.equal(g1[1][1], false);
});
