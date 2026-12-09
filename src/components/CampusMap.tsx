import React from 'react';
import { MapPin, Navigation } from 'lucide-react';
import {
  CAMPUS_ZONES,
  coordsToMapPct,
  findNearestZone,
  mapPctToCoords,
  type CampusZone,
} from '../data/campusZones';
import type { DetectiveItem, DetectiveMatch } from '../types';

interface CampusMapProps {
  mode: 'explore' | 'pin-drop';
  items?: DetectiveItem[];
  matches?: DetectiveMatch[];
  selectedZoneId?: string | null;
  onSelectZone?: (zone: CampusZone) => void;
  pinCoords?: { latitude: number; longitude: number } | null;
  onDropPin?: (coords: { latitude: number; longitude: number; zone: CampusZone }) => void;
}

export const CampusMap: React.FC<CampusMapProps> = ({
  mode,
  items = [],
  matches = [],
  selectedZoneId,
  onSelectZone,
  pinCoords,
  onDropPin,
}) => {
  const mapRef = React.useRef<HTMLDivElement>(null);

  const handleSurfaceClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (mode !== 'pin-drop' || !onDropPin || !mapRef.current) return;
    if ((e.target as HTMLElement).closest('button[data-zone-btn="true"]')) {
      return;
    }
    const rect = mapRef.current.getBoundingClientRect();
    const xPct = ((e.clientX - rect.left) / rect.width) * 100;
    const yPct = ((e.clientY - rect.top) / rect.height) * 100;
    const coords = mapPctToCoords(xPct, yPct);
    const zone = findNearestZone(coords.latitude, coords.longitude);
    onDropPin({ ...coords, zone });
  };

  const handleZoneClick = (zone: CampusZone) => {
    if (mode === 'pin-drop' && onDropPin) {
      onDropPin({ latitude: zone.latitude, longitude: zone.longitude, zone });
    } else if (onSelectZone) {
      onSelectZone(zone);
    }
  };

  const droppedPct = pinCoords ? coordsToMapPct(pinCoords.latitude, pinCoords.longitude) : null;

  return (
    <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
      <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200 bg-slate-50/70">
        <div>
          <h3 className="text-sm font-semibold text-slate-900">
            {mode === 'pin-drop' ? 'Drop Location Pin on Campus Map' : 'Northbridge Campus & Event Spatial Map'}
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            {mode === 'pin-drop'
              ? 'Click any building marker or anywhere on the map grid to place exact coordinates.'
              : 'Select a campus zone to filter active cases and view spatial match links.'}
          </p>
        </div>
        {pinCoords && mode === 'pin-drop' && (
          <div className="text-xs font-mono tabular-nums text-slate-600 flex items-center gap-1.5 whitespace-nowrap shrink-0">
            <Navigation className="w-3.5 h-3.5 text-blue-700 shrink-0" aria-hidden="true" />
            <span>
              {pinCoords.latitude.toFixed(4)}, {pinCoords.longitude.toFixed(4)}
            </span>
          </div>
        )}
      </div>

      <div
        ref={mapRef}
        onClick={handleSurfaceClick}
        data-testid="campus-map-surface"
        className={`relative w-full h-72 sm:h-80 bg-slate-100 select-none ${
          mode === 'pin-drop' ? 'cursor-crosshair' : ''
        }`}
      >
        {/* Architectural campus grid & pathways SVG */}
        <svg
          viewBox="0 0 1000 500"
          preserveAspectRatio="none"
          className="absolute inset-0 w-full h-full pointer-events-none"
          aria-hidden="true"
        >
          <defs>
            <pattern id="campus-grid" width="50" height="50" patternUnits="userSpaceOnUse">
              <path
                d="M 50 0 L 0 0 0 50"
                fill="none"
                stroke="#e2e8f0"
                strokeWidth="1"
              />
            </pattern>
          </defs>
          <rect width="1000" height="500" fill="#f8fafc" />
          <rect width="1000" height="500" fill="url(#campus-grid)" />

          {/* Main campus quad & walkways */}
          <path
            d="M 80 360 Q 320 260 540 140 T 920 180"
            fill="none"
            stroke="#cbd5e1"
            strokeWidth="10"
            strokeLinecap="round"
          />
          <path
            d="M 180 120 L 420 250 L 700 300 L 860 400"
            fill="none"
            stroke="#cbd5e1"
            strokeWidth="8"
            strokeLinecap="round"
          />
          <rect x="330" y="185" width="140" height="95" rx="8" fill="#e2e8f0" fillOpacity="0.45" stroke="#cbd5e1" />
          <rect x="190" y="110" width="110" height="80" rx="6" fill="#e2e8f0" fillOpacity="0.45" stroke="#cbd5e1" />
          <rect x="500" y="95" width="130" height="75" rx="6" fill="#e2e8f0" fillOpacity="0.45" stroke="#cbd5e1" />
          <rect x="635" y="255" width="110" height="75" rx="6" fill="#e2e8f0" fillOpacity="0.45" stroke="#cbd5e1" />

          {/* Spatial match connection lines in explore mode */}
          {mode === 'explore' &&
            matches
              .filter((m) => m.confidenceScore >= 75)
              .map((m) => {
                const lost = items.find((i) => i.id === m.lostItemId);
                const found = items.find((i) => i.id === m.foundItemId);
                if (!lost || !found) return null;
                const p1 = coordsToMapPct(lost.latitude, lost.longitude);
                const p2 = coordsToMapPct(found.latitude, found.longitude);
                return (
                  <line
                    key={m.id}
                    x1={p1.xPct * 10}
                    y1={p1.yPct * 5}
                    x2={p2.xPct * 10}
                    y2={p2.yPct * 5}
                    stroke="#1d4ed8"
                    strokeWidth="2.5"
                    strokeDasharray="6 4"
                  />
                );
              })}
        </svg>

        {/* Campus Zone Building Hotspots */}
        {CAMPUS_ZONES.map((zone) => {
          const zoneItems = items.filter((item) => item.locationZone === zone.id);
          const isSelected = selectedZoneId === zone.id;
          return (
            <button
              key={zone.id}
              type="button"
              data-zone-btn="true"
              onClick={() => handleZoneClick(zone)}
              style={{ left: `${zone.xPct}%`, top: `${zone.yPct}%` }}
              className={`absolute -translate-x-1/2 -translate-y-1/2 px-2.5 py-1.5 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap shadow-xs focus-visible:outline-2 focus-visible:outline-blue-700 ${
                isSelected
                  ? 'bg-blue-700 text-white border-blue-800'
                  : 'bg-white text-slate-800 border-slate-300 hover:border-blue-600 hover:text-blue-700'
              }`}
              aria-label={`Select zone ${zone.shortLabel}`}
            >
              <span>{zone.shortLabel}</span>
              {mode === 'explore' && zoneItems.length > 0 && (
                <span
                  className={`ml-1.5 font-mono tabular-nums text-[11px] ${
                    isSelected ? 'text-blue-100' : 'text-slate-500'
                  }`}
                >
                  ({zoneItems.length})
                </span>
              )}
            </button>
          );
        })}

        {/* Dropped Pin Marker in pin-drop mode */}
        {mode === 'pin-drop' && droppedPct && (
          <div
            style={{ left: `${droppedPct.xPct}%`, top: `${droppedPct.yPct}%` }}
            className="absolute z-10 -translate-x-1/2 -translate-y-full pointer-events-none flex flex-col items-center"
          >
            <div className="bg-blue-700 text-white p-1.5 rounded-full shadow-md border-2 border-white">
              <MapPin className="w-4 h-4" aria-hidden="true" />
            </div>
          </div>
        )}
      </div>

      {/* Zone Legend / Footer Strip */}
      <div className="px-4 py-2.5 border-t border-slate-200 bg-white flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
        <span>
          {mode === 'explore'
            ? `Showing ${items.length} indexed cases across ${CAMPUS_ZONES.length} campus zones`
            : pinCoords
            ? `Nearest building: ${findNearestZone(pinCoords.latitude, pinCoords.longitude).name}`
            : 'Click on the map to set lost/found coordinates'}
        </span>
        {mode === 'explore' && selectedZoneId && onSelectZone && (
          <button
            type="button"
            onClick={() => {
              const found = CAMPUS_ZONES.find((z) => z.id === selectedZoneId);
              if (found) onSelectZone(found);
            }}
            className="text-blue-700 font-medium hover:underline"
          >
            Clear zone filter
          </button>
        )}
      </div>
    </div>
  );
};
