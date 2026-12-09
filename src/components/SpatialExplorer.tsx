import React from 'react';
import type { CampusZone } from '../data/campusZones';
import type { DetectiveItem, DetectiveMatch, LiveLocationState } from '../types';
import { RealGpsMap } from './RealGpsMap';

export interface SpatialExplorerProps {
  compact: boolean;
  items: DetectiveItem[];
  matches: DetectiveMatch[];
  selectedZoneId: string | null;
  liveLocation: LiveLocationState;
  onRefreshCurrentLocation: () => void;
  onSetMapLocation: (lat: number, lng: number, label?: string) => void;
  onSelectZone: (zone: CampusZone) => void;
}

/**
 * Animated real-world GPS map explorer featuring Street/Satellite imagery, pulsing beacons,
 * geodesic match curves, and live coordinates readout.
 */
export const SpatialExplorer: React.FC<SpatialExplorerProps> = React.memo(
  ({
    compact,
    items,
    matches,
    selectedZoneId,
    liveLocation,
    onRefreshCurrentLocation,
    onSetMapLocation,
    onSelectZone,
  }) => (
    <div className="space-y-2.5">
      {liveLocation.enabled &&
        liveLocation.latitude !== null &&
        liveLocation.longitude !== null && (
          <div className="flex items-center justify-end px-1">
            <span className="text-xs text-amber-300/90 font-mono tabular-nums">
              GPS: {liveLocation.latitude.toFixed(5)}, {liveLocation.longitude.toFixed(5)}
            </span>
          </div>
        )}

      <RealGpsMap
        mode="explore"
        compact={compact}
        items={items}
        matches={matches}
        selectedZoneId={selectedZoneId}
        liveLocation={liveLocation}
        onRefreshCurrentLocation={onRefreshCurrentLocation}
        onSetMapLocation={onSetMapLocation}
        onSelectZone={onSelectZone}
      />
    </div>
  )
);

SpatialExplorer.displayName = 'SpatialExplorer';
