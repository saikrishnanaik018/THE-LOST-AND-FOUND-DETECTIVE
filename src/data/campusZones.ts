export interface CampusZone {
  id: string;
  name: string;
  shortLabel: string;
  buildingType: 'library' | 'pavilion' | 'transit' | 'cafeteria' | 'quad' | 'athletics';
  latitude: number;
  longitude: number;
  xPct: number;
  yPct: number;
  handoffSpot: string;
}

export const CAMPUS_ZONES: CampusZone[] = [
  {
    id: 'alder-library',
    name: 'Alder Commons Library · 2F Reading Room',
    shortLabel: 'Alder Library',
    buildingType: 'library',
    latitude: 37.8719,
    longitude: -122.2595,
    xPct: 37.1,
    yPct: 52.3,
    handoffSpot: 'Alder Library Front Desk · Smart Locker Bank A',
  },
  {
    id: 'innovation-pavilion',
    name: 'Innovation Pavilion · Main Atrium',
    shortLabel: 'Innovation Pavilion',
    buildingType: 'pavilion',
    latitude: 37.8726,
    longitude: -122.2578,
    xPct: 64.5,
    yPct: 36.4,
    handoffSpot: 'Northbridge Central Security Desk · Locker Bank B',
  },
  {
    id: 'engineering-quad',
    name: 'Engineering Quad · North Courtyard',
    shortLabel: 'Engineering Quad',
    buildingType: 'quad',
    latitude: 37.8732,
    longitude: -122.2589,
    xPct: 46.8,
    yPct: 22.7,
    handoffSpot: 'Northbridge Central Security Desk · Locker Bank B',
  },
  {
    id: 'meridian-cafeteria',
    name: 'Meridian Hall · Ground Café',
    shortLabel: 'Meridian Café',
    buildingType: 'cafeteria',
    latitude: 37.8712,
    longitude: -122.2582,
    xPct: 58.1,
    yPct: 68.2,
    handoffSpot: 'Meridian Hall Security Kiosk · Locker C4',
  },
  {
    id: 'westgate-transit',
    name: 'Westgate Shuttle Hub · Platform 2',
    shortLabel: 'Westgate Hub',
    buildingType: 'transit',
    latitude: 37.8705,
    longitude: -122.2608,
    xPct: 16.1,
    yPct: 84.1,
    handoffSpot: 'Westgate Transit Booth · Supervised Handoff',
  },
  {
    id: 'fieldhouse-arena',
    name: 'Founders Fieldhouse · Event Concourse',
    shortLabel: 'Fieldhouse Arena',
    buildingType: 'athletics',
    latitude: 37.8708,
    longitude: -122.2564,
    xPct: 87.1,
    yPct: 77.3,
    handoffSpot: 'Fieldhouse North Gate Security Desk',
  },
];

export function findNearestZone(lat: number, lng: number): CampusZone {
  let best = CAMPUS_ZONES[0];
  let bestDist = Number.POSITIVE_INFINITY;
  for (const zone of CAMPUS_ZONES) {
    const dLat = zone.latitude - lat;
    const dLng = zone.longitude - lng;
    const dist = dLat * dLat + dLng * dLng;
    if (dist < bestDist) {
      bestDist = dist;
      best = zone;
    }
  }
  return best;
}

export function mapPctToCoords(xPct: number, yPct: number): { latitude: number; longitude: number } {
  const clampedX = Math.max(5, Math.min(95, xPct));
  const clampedY = Math.max(5, Math.min(95, yPct));
  const longitude = -122.2618 + (clampedX / 100) * 0.0062;
  const latitude = 37.8742 - (clampedY / 100) * 0.0044;
  return {
    latitude: Number(latitude.toFixed(6)),
    longitude: Number(longitude.toFixed(6)),
  };
}

export function coordsToMapPct(latitude: number, longitude: number): { xPct: number; yPct: number } {
  const xPct = ((longitude - -122.2618) / 0.0062) * 100;
  const yPct = ((37.8742 - latitude) / 0.0044) * 100;
  return {
    xPct: Math.max(6, Math.min(94, Number(xPct.toFixed(1)))),
    yPct: Math.max(6, Math.min(94, Number(yPct.toFixed(1)))),
  };
}
