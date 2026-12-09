export interface SpatialTemporalCandidate {
  id: number;
  caseCode: string;
  type: 'lost' | 'found';
  title: string;
  category: string;
  brand: string;
  primaryColor: string;
  locationZone: string;
  locationName: string;
  latitude: number;
  longitude: number;
  occurredAt: Date;
  embedding: number[];
}

export interface RankedMatchCandidate {
  lostItemId: number;
  foundItemId: number;
  visualSimilarity: number;
  spatialScore: number;
  temporalScore: number;
  confidenceScore: number;
  distanceMeters: number;
  hoursDelta: number;
  reasoning: string;
}

export function cosineSimilarity(a: number[], b: number[]): number {
  if (!a.length || !b.length || a.length !== b.length) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  if (denom === 0) return 0;
  return Math.max(-1, Math.min(1, dot / denom));
}

export function haversineMeters(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c);
}

export function computeSpatialScore(
  lostLat: number,
  lostLng: number,
  foundLat: number,
  foundLng: number,
  lostZone: string,
  foundZone: string
): { score: number; distanceMeters: number } {
  const distanceMeters = haversineMeters(lostLat, lostLng, foundLat, foundLng);
  let score: number;
  if (lostZone === foundZone && distanceMeters <= 120) {
    score = 98;
  } else if (distanceMeters <= 80) {
    score = 95;
  } else if (distanceMeters <= 250) {
    score = Math.round(92 - ((distanceMeters - 80) / 170) * 16);
  } else if (distanceMeters <= 600) {
    score = Math.round(76 - ((distanceMeters - 250) / 350) * 32);
  } else {
    score = Math.max(12, Math.round(44 - ((distanceMeters - 600) / 1000) * 30));
  }
  return { score: Math.max(0, Math.min(100, score)), distanceMeters };
}

export function computeTemporalScore(
  lostAt: Date,
  foundAt: Date
): { score: number; hoursDelta: number } {
  const diffMs = foundAt.getTime() - lostAt.getTime();
  const hoursDelta = Number((diffMs / (1000 * 60 * 60)).toFixed(2));

  // If found timestamp is well before lost timestamp (> 1 hour), timeline is inconsistent
  if (hoursDelta < -1) {
    const penalty = Math.min(95, Math.abs(hoursDelta) * 14);
    return { score: Math.max(5, Math.round(40 - penalty)), hoursDelta };
  }

  // Slight clock/recall tolerance between -1h and 0h
  if (hoursDelta < 0) {
    return { score: 82, hoursDelta };
  }

  // Optimal logical sequence: found 0 to 12 hours after lost
  if (hoursDelta <= 12) {
    return { score: 98, hoursDelta };
  }
  if (hoursDelta <= 48) {
    return { score: Math.round(94 - ((hoursDelta - 12) / 36) * 14), hoursDelta };
  }
  if (hoursDelta <= 168) {
    return { score: Math.round(80 - ((hoursDelta - 48) / 120) * 28), hoursDelta };
  }
  return { score: Math.max(25, Math.round(52 - (hoursDelta - 168) / 24)), hoursDelta };
}

export function computeWeightedConfidence(
  visualSimilarity: number,
  spatialScore: number,
  temporalScore: number
): number {
  const raw = visualSimilarity * 0.56 + spatialScore * 0.24 + temporalScore * 0.20;
  return Math.max(0, Math.min(100, Math.round(raw)));
}

export function buildDeterministicEmbedding(text: string, dims = 768): number[] {
  const vec = new Array<number>(dims).fill(0);
  const tokens = text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);

  for (const token of tokens) {
    let h1 = 2166136261;
    let h2 = 16777619;
    for (let i = 0; i < token.length; i++) {
      const code = token.charCodeAt(i);
      h1 = Math.imul(h1 ^ code, 16777619) >>> 0;
      h2 = Math.imul(h2 + code * (i + 1), 2246822519) >>> 0;
    }
    const idx1 = h1 % dims;
    const idx2 = h2 % dims;
    const idx3 = (h1 ^ h2) % dims;
    vec[idx1] += 1.0;
    vec[idx2] += 0.65;
    vec[idx3] += 0.4;
  }

  // Normalize unit vector
  let norm = 0;
  for (let i = 0; i < dims; i++) {
    norm += vec[i] * vec[i];
  }
  const mag = Math.sqrt(norm) || 1;
  for (let i = 0; i < dims; i++) {
    vec[i] = Number((vec[i] / mag).toFixed(6));
  }
  return vec;
}

export function rankMatchesForItem(
  source: SpatialTemporalCandidate,
  pool: SpatialTemporalCandidate[],
  minConfidence = 50
): RankedMatchCandidate[] {
  const results: RankedMatchCandidate[] = [];

  for (const target of pool) {
    if (target.type === source.type || target.id === source.id) continue;

    const lost = source.type === 'lost' ? source : target;
    const found = source.type === 'found' ? source : target;

    const rawCosine = cosineSimilarity(lost.embedding, found.embedding);
    const visualSimilarity = Math.max(0, Math.min(100, Math.round(rawCosine * 100)));

    const { score: spatialScore, distanceMeters } = computeSpatialScore(
      lost.latitude,
      lost.longitude,
      found.latitude,
      found.longitude,
      lost.locationZone,
      found.locationZone
    );

    const { score: temporalScore, hoursDelta } = computeTemporalScore(
      lost.occurredAt,
      found.occurredAt
    );

    const confidenceScore = computeWeightedConfidence(
      visualSimilarity,
      spatialScore,
      temporalScore
    );

    if (visualSimilarity >= 25 && confidenceScore >= minConfidence) {
      const timeSummary =
        hoursDelta >= 0
          ? `Found ${hoursDelta.toFixed(1)}h after loss`
          : `Reported ${Math.abs(hoursDelta).toFixed(1)}h before loss`;

      const reasoning = `${visualSimilarity}% multimodal similarity (${lost.category}, ${lost.primaryColor}); ${distanceMeters}m apart (${lost.locationZone} to ${found.locationZone}); ${timeSummary}.`;

      results.push({
        lostItemId: lost.id,
        foundItemId: found.id,
        visualSimilarity,
        spatialScore,
        temporalScore,
        confidenceScore,
        distanceMeters,
        hoursDelta,
        reasoning,
      });
    }
  }

  return results.sort((a, b) => b.confidenceScore - a.confidenceScore);
}
