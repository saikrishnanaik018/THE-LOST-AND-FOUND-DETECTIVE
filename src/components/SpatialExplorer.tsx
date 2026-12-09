import React from 'react';
import { Globe, Layers } from 'lucide-react';
import type { CampusZone } from '../data/campusZones';
import type { DetectiveItem, DetectiveMatch, LiveLocationState } from '../types';
import { Campus3DScene } from './Campus3DScene';
import { RealGpsMap } from './RealGpsMap';

export type SpatialDisplayMode = 'gps-map' | '3d-twin';

export interface SpatialExplorerProps {
  compact: boolean;
  spatialMode: SpatialDisplayMode;
  items: DetectiveItem[];
  matches: DetectiveMatch[];
  selectedZoneId: string | null;
  liveLocation: LiveLocationState;
  onChangeMode: (mode: SpatialDisplayMode) => void;
  onToggleLiveLocation: () => void;
  onRefreshCurrentLocation: () => void;
  onSetMapLocation: (lat: number, lng: number, label?: string) => void;
  onSelectZone: (zone: CampusZone) => void;
}

/**
 * Mode switcher rendering either the live OpenStreetMap GPS view or the interactive Three.js 3D campus scene.
 */
export const SpatialExplorer: React.FC<SpatialExplorerProps> = React.memo(
  ({
    compact,
    spatialMode,
    items,
    matches,
    selectedZoneId,
    liveLocation,
    onChangeMode,
    onToggleLiveLocation,
    onRefreshCurrentLocation,
    onSetMapLocation,
    onSelectZone,
  }) => (
    <div className="space-y-3">
      <div className="flex items-center justify-between flex-wrap gap-2">
        <div className="inline-flex items-center gap-1 p-1 bg-[#111116] border border-amber-500/20 rounded-lg">
          <button
            type="button"
            onClick={() => onChangeMode('gps-map')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors flex items-center gap-1.5 ${
              spatialMode === 'gps-map'
                ? 'bg-amber-500 text-[#070709]'
                : 'text-[#A89F91] hover:text-[#F5F2EB]'
            }`}
          >
            <Globe className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Real GPS Map</span>
          </button>
          <button
            type="button"
            onClick={() => onChangeMode('3d-twin')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors flex items-center gap-1.5 ${
              spatialMode === '3d-twin'
                ? 'bg-amber-500 text-[#070709]'
                : 'text-[#A89F91] hover:text-[#F5F2EB]'
            }`}
          >
            <Layers className="w-3.5 h-3.5" aria-hidden="true" />
            <span>3D Architectural View</span>
          </button>
        </div>

        <span className="text-xs text-[#A89F91] font-mono tabular-nums">
          {liveLocation.enabled &&
          liveLocation.latitude !== null &&
          liveLocation.longitude !== null
            ? `GPS: ${liveLocation.latitude.toFixed(5)}, ${liveLocation.longitude.toFixed(5)}`
            : liveLocation.sourceLabel}
        </span>
      </div>

      {spatialMode === 'gps-map' ? (
        <RealGpsMap
          mode="explore"
          compact={compact}
          items={items}
          selectedZoneId={selectedZoneId}
          liveLocation={liveLocation}
          onRefreshCurrentLocation={onRefreshCurrentLocation}
          onSetMapLocation={onSetMapLocation}
          onSelectZone={onSelectZone}
        />
      ) : (
        <Campus3DScene
          mode="explore"
          compact={compact}
          items={items}
          matches={matches}
          selectedZoneId={selectedZoneId}
          liveLocation={liveLocation}
          onToggleLiveLocation={onToggleLiveLocation}
          onSelectZone={onSelectZone}
        />
      )}
    </div>
  )
);

SpatialExplorer.displayName = 'SpatialExplorer';
