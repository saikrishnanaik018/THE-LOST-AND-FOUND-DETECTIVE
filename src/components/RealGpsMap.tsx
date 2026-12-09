import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import { Crosshair, Map as MapIcon, MapPin, Navigation, Pause, Play, Satellite, Search } from 'lucide-react';
import { buildCurvedMatchArcPoints, nextTourIndex } from '../agents/locationLogic';
import { CAMPUS_ZONES, findNearestZone, type CampusZone } from '../data/campusZones';
import { TimedResponseCache } from '../services/cache';
import type { DetectiveItem, DetectiveMatch, LiveLocationState } from '../types';

export type MapLayerStyle = 'street' | 'satellite';

interface TourStop {
  id: string;
  label: string;
  sublabel: string;
  latitude: number;
  longitude: number;
}

const reverseGeoCache = new TimedResponseCache<string>({ ttlMs: 10 * 60 * 1000, maxEntries: 80 });
const searchGeoCache = new TimedResponseCache<{ lat: number; lng: number; label: string }>({
  ttlMs: 10 * 60 * 1000,
  maxEntries: 50,
});

interface RealGpsMapProps {
  mode: 'explore' | 'pin-drop';
  items?: DetectiveItem[];
  matches?: DetectiveMatch[];
  selectedZoneId?: string | null;
  onSelectZone?: (zone: CampusZone) => void;
  pinCoords?: { latitude: number; longitude: number } | null;
  onDropPin?: (coords: { latitude: number; longitude: number; zone: CampusZone }) => void;
  liveLocation?: LiveLocationState;
  onRefreshCurrentLocation?: () => void;
  onSetMapLocation?: (lat: number, lng: number, label?: string) => void;
  compact?: boolean;
}

/**
 * Interactive animated real-world Leaflet GPS map with Street Dark / Aerial Satellite base layers,
 * pulsing beacon markers, geodesic match arcs, cached place geocoding, and smooth camera fly-tour.
 */
export const RealGpsMap: React.FC<RealGpsMapProps> = ({
  mode,
  items = [],
  matches = [],
  selectedZoneId,
  onSelectZone,
  pinCoords,
  onDropPin,
  liveLocation,
  onRefreshCurrentLocation,
  onSetMapLocation,
  compact = false,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const tileLayerRef = useRef<L.TileLayer | null>(null);
  const arcsLayerRef = useRef<L.LayerGroup | null>(null);
  const markersLayerRef = useRef<L.LayerGroup | null>(null);
  const userLayerRef = useRef<L.LayerGroup | null>(null);
  const pinLayerRef = useRef<L.LayerGroup | null>(null);
  const hasCenteredUserRef = useRef(false);
  const prevSelectedZoneRef = useRef<string | null | undefined>(selectedZoneId);

  const [mapStyle, setMapStyle] = useState<MapLayerStyle>('street');
  const [searchText, setSearchText] = useState('');
  const [searching, setSearching] = useState(false);
  const [placeLabel, setPlaceLabel] = useState<string>('');
  const [tourActive, setTourActive] = useState(false);
  const [tourIndex, setTourIndex] = useState(0);

  const propsRef = useRef({
    mode,
    onSelectZone,
    onDropPin,
    onSetMapLocation,
  });
  propsRef.current = {
    mode,
    onSelectZone,
    onDropPin,
    onSetMapLocation,
  };

  const tourStops = useMemo<TourStop[]>(() => {
    if (items.length > 0) {
      return items.slice(0, 6).map((item) => ({
        id: `item-${item.id}`,
        label: `${item.caseCode} · ${item.title}`,
        sublabel: item.locationName,
        latitude: item.latitude,
        longitude: item.longitude,
      }));
    }
    return CAMPUS_ZONES.map((z) => ({
      id: `zone-${z.id}`,
      label: z.shortLabel,
      sublabel: z.name,
      latitude: z.latitude,
      longitude: z.longitude,
    }));
  }, [items]);

  const prefersReducedMotion = useCallback(() => {
    return (
      typeof window !== 'undefined' &&
      Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)
    );
  }, []);

  const flyCameraTo = useCallback(
    (lat: number, lng: number, zoom = 16, duration = 1.2) => {
      const map = mapRef.current;
      if (!map) return;
      if (prefersReducedMotion()) {
        map.setView([lat, lng], zoom, { animate: false });
      } else {
        map.flyTo([lat, lng], zoom, { animate: true, duration });
      }
    },
    [prefersReducedMotion]
  );

  // Initialize Leaflet real GPS map + ResizeObserver once
  useEffect(() => {
    const el = containerRef.current;
    if (!el || mapRef.current) return;

    const initialLat = liveLocation?.latitude ?? CAMPUS_ZONES[0].latitude;
    const initialLng = liveLocation?.longitude ?? CAMPUS_ZONES[0].longitude;

    const map = L.map(el, {
      center: [initialLat, initialLng],
      zoom: 15,
      zoomControl: true,
    });

    const arcsLayer = L.layerGroup().addTo(map);
    const markersLayer = L.layerGroup().addTo(map);
    const userLayer = L.layerGroup().addTo(map);
    const pinLayer = L.layerGroup().addTo(map);

    map.on('click', (e: L.LeafletMouseEvent) => {
      const { lat, lng } = e.latlng;
      const zone = findNearestZone(lat, lng);
      if (propsRef.current.mode === 'pin-drop' && propsRef.current.onDropPin) {
        propsRef.current.onDropPin({ latitude: lat, longitude: lng, zone });
      }
      if (propsRef.current.onSetMapLocation) {
        propsRef.current.onSetMapLocation(lat, lng, 'Pinned Map Location');
      }
    });

    map.on('dragstart', () => {
      setTourActive(false);
    });

    const resizeObserver =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => {
            map.invalidateSize({ animate: false });
          })
        : null;
    resizeObserver?.observe(el);

    mapRef.current = map;
    arcsLayerRef.current = arcsLayer;
    markersLayerRef.current = markersLayer;
    userLayerRef.current = userLayer;
    pinLayerRef.current = pinLayer;

    return () => {
      resizeObserver?.disconnect();
      map.remove();
      mapRef.current = null;
      tileLayerRef.current = null;
      arcsLayerRef.current = null;
      markersLayerRef.current = null;
      userLayerRef.current = null;
      pinLayerRef.current = null;
    };
  }, []);

  // Swap realistic Street Dark vs Aerial Satellite tile layer cleanly
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (tileLayerRef.current) {
      map.removeLayer(tileLayerRef.current);
      tileLayerRef.current = null;
    }

    const nextTileLayer =
      mapStyle === 'satellite'
        ? L.tileLayer(
            'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
            {
              attribution: 'Tiles &copy; Esri, Maxar, Earthstar Geographics',
              maxZoom: 19,
            }
          )
        : L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
            attribution: '&copy; OpenStreetMap contributors',
            maxZoom: 19,
          });

    nextTileLayer.addTo(map);
    nextTileLayer.bringToBack();
    tileLayerRef.current = nextTileLayer;
  }, [mapStyle]);

  // Smooth camera glide when zone filter changes
  useEffect(() => {
    if (prevSelectedZoneRef.current === selectedZoneId) return;
    prevSelectedZoneRef.current = selectedZoneId;
    if (!selectedZoneId) return;
    const zone = CAMPUS_ZONES.find((z) => z.id === selectedZoneId);
    if (zone) {
      flyCameraTo(zone.latitude, zone.longitude, 16, 1.2);
    }
  }, [flyCameraTo, selectedZoneId]);

  // Automated camera fly-tour across reported cases / zones in explore mode
  useEffect(() => {
    if (!tourActive || mode !== 'explore' || tourStops.length === 0) return;

    const firstStop = tourStops[tourIndex % tourStops.length];
    if (firstStop) {
      flyCameraTo(firstStop.latitude, firstStop.longitude, 17, 1.35);
    }

    const interval = window.setInterval(() => {
      setTourIndex((prev) => {
        const next = nextTourIndex(prev, tourStops.length);
        const stop = tourStops[next];
        if (stop) {
          flyCameraTo(stop.latitude, stop.longitude, 17, 1.35);
        }
        return next;
      });
    }, 3400);

    return () => window.clearInterval(interval);
  }, [flyCameraTo, mode, tourActive, tourStops]);

  // Stop automated tour if user navigates into pin-drop mode
  useEffect(() => {
    if (mode !== 'explore' && tourActive) {
      setTourActive(false);
    }
  }, [mode, tourActive]);

  // Reverse-geocode current coordinates with caching + timeout guard
  useEffect(() => {
    const lat = pinCoords?.latitude ?? liveLocation?.latitude;
    const lng = pinCoords?.longitude ?? liveLocation?.longitude;
    if (lat === null || lat === undefined || lng === null || lng === undefined) return;

    const cacheKey = `${lat.toFixed(4)},${lng.toFixed(4)}`;
    const cachedLabel = reverseGeoCache.get(cacheKey);
    if (cachedLabel) {
      setPlaceLabel(cachedLabel);
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 7000);
    fetch(
      `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lng)}`,
      { signal: controller.signal }
    )
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data?.display_name) {
          const label = String(data.display_name)
            .split(',')
            .slice(0, 3)
            .map((p) => p.trim())
            .join(', ');
          reverseGeoCache.set(cacheKey, label);
          setPlaceLabel(label);
        }
      })
      .catch(() => {
        // Offline or rate-limited fallback keeps coordinates display intact
      })
      .finally(() => clearTimeout(timer));

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [liveLocation?.latitude, liveLocation?.longitude, pinCoords?.latitude, pinCoords?.longitude]);

  // Sync pulsing Current Location GPS marker & radar accuracy circle
  useEffect(() => {
    const map = mapRef.current;
    const layer = userLayerRef.current;
    if (!map || !layer) return;

    layer.clearLayers();
    if (liveLocation?.enabled && liveLocation.latitude !== null && liveLocation.longitude !== null) {
      const coords: [number, number] = [liveLocation.latitude, liveLocation.longitude];

      L.circle(coords, {
        radius: Math.max(14, Math.min(200, liveLocation.accuracyMeters ?? 22)),
        color: '#10b981',
        fillColor: '#10b981',
        fillOpacity: 0.16,
        weight: 1.5,
      }).addTo(layer);

      const dotIcon = L.divIcon({
        className: 'real-gps-user-dot',
        html:
          '<div class="gps-user-pulse-wrap" style="width:18px;height:18px;"><span class="gps-user-pulse-ring"></span><div style="width:14px;height:14px;border-radius:9999px;background:#10b981;border:3px solid #ffffff;box-shadow:0 0 12px rgba(16,185,129,0.95);"></div></div>',
        iconSize: [18, 18],
        iconAnchor: [9, 9],
      });

      const popupEl = document.createElement('div');
      popupEl.className = 'text-xs';
      const title = document.createElement('strong');
      title.textContent = 'Your Current Location';
      const coordsText = document.createElement('div');
      coordsText.textContent = `${liveLocation.latitude.toFixed(5)}, ${liveLocation.longitude.toFixed(5)}`;
      popupEl.appendChild(title);
      popupEl.appendChild(coordsText);

      L.marker(coords, { icon: dotIcon }).bindPopup(popupEl).addTo(layer);

      if (!hasCenteredUserRef.current) {
        hasCenteredUserRef.current = true;
        flyCameraTo(coords[0], coords[1], 15, 1.0);
      }
    }
  }, [flyCameraTo, liveLocation?.enabled, liveLocation?.latitude, liveLocation?.longitude, liveLocation?.accuracyMeters]);

  // Sync Pinned Map Location marker with pulse halo
  useEffect(() => {
    const map = mapRef.current;
    const layer = pinLayerRef.current;
    if (!map || !layer) return;
    layer.clearLayers();

    if (mode === 'pin-drop' && pinCoords) {
      const coords: [number, number] = [pinCoords.latitude, pinCoords.longitude];
      const pinIcon = L.divIcon({
        className: 'real-gps-drop-pin',
        html:
          '<div class="gps-item-beacon-wrap" style="width:22px;height:22px;color:#f59e0b;"><span class="gps-item-ripple"></span><div class="gps-item-core" style="width:16px;height:16px;border-radius:9999px;background:#f59e0b;border:3px solid #09090b;box-shadow:0 2px 12px rgba(245,158,11,0.9);"></div></div>',
        iconSize: [22, 22],
        iconAnchor: [11, 11],
      });

      const popupEl = document.createElement('div');
      popupEl.className = 'text-xs';
      const title = document.createElement('strong');
      title.textContent = 'Selected Report Pin';
      const coordsText = document.createElement('div');
      coordsText.textContent = `${pinCoords.latitude.toFixed(5)}, ${pinCoords.longitude.toFixed(5)}`;
      popupEl.appendChild(title);
      popupEl.appendChild(coordsText);

      L.marker(coords, { icon: pinIcon }).bindPopup(popupEl).addTo(layer);
    }
  }, [mode, pinCoords]);

  // Sync pulsing reported item beacons & animated geodesic match arcs
  useEffect(() => {
    const markersLayer = markersLayerRef.current;
    const arcsLayer = arcsLayerRef.current;
    if (!markersLayer || !arcsLayer) return;

    markersLayer.clearLayers();
    arcsLayer.clearLayers();

    if (mode !== 'explore') return;

    const itemById = new Map<number, DetectiveItem>();
    items.forEach((item) => itemById.set(item.id, item));

    // Render animated geodesic curves between paired lost & found matches
    matches.forEach((match) => {
      if (match.confidenceScore < 70) return;
      const lost = itemById.get(match.lostItemId);
      const found = itemById.get(match.foundItemId);
      if (!lost || !found) return;

      const arcPoints = buildCurvedMatchArcPoints(
        lost.latitude,
        lost.longitude,
        found.latitude,
        found.longitude
      );

      L.polyline(arcPoints, {
        color: match.status === 'verified' ? '#10b981' : '#fbbf24',
        weight: 2.2,
        opacity: 0.78,
        dashArray: '8 10',
        className: 'real-gps-match-arc',
      }).addTo(arcsLayer);
    });

    // Render pulsing GPS beacons for each reported item
    items.forEach((item) => {
      const color =
        item.status === 'recovered' ? '#10b981' : item.type === 'lost' ? '#f59e0b' : '#fde047';
      const itemIcon = L.divIcon({
        className: 'real-gps-item-pin',
        html: `<div class="gps-item-beacon-wrap" style="width:16px;height:16px;color:${color};"><span class="gps-item-ripple"></span><div class="gps-item-core" style="width:11px;height:11px;border-radius:9999px;background:${color};border:2px solid #09090b;box-shadow:0 0 10px ${color};"></div></div>`,
        iconSize: [16, 16],
        iconAnchor: [8, 8],
      });

      const popupEl = document.createElement('div');
      popupEl.className = 'text-xs space-y-1';
      const heading = document.createElement('strong');
      heading.textContent = `${item.caseCode} · ${item.title}`;
      const sub = document.createElement('div');
      sub.textContent = `${item.type.toUpperCase()} · ${item.locationName}`;
      popupEl.appendChild(heading);
      popupEl.appendChild(sub);

      L.marker([item.latitude, item.longitude], { icon: itemIcon }).bindPopup(popupEl).addTo(markersLayer);
    });
  }, [items, matches, mode]);

  const handleCenterOnGps = () => {
    setTourActive(false);
    onRefreshCurrentLocation?.();
    if (
      liveLocation?.latitude !== null &&
      liveLocation?.latitude !== undefined &&
      liveLocation?.longitude !== null &&
      liveLocation?.longitude !== undefined
    ) {
      flyCameraTo(liveLocation.latitude, liveLocation.longitude, 16, 1.0);
    }
  };

  const handleSearchPlace = async () => {
    const query = searchText.trim();
    if (!query || searching) return;

    setTourActive(false);
    const cached = searchGeoCache.get(query.toLowerCase());
    if (cached) {
      const zone = findNearestZone(cached.lat, cached.lng);
      flyCameraTo(cached.lat, cached.lng, 15, 1.1);
      setPlaceLabel(cached.label);
      if (mode === 'pin-drop' && onDropPin) {
        onDropPin({ latitude: cached.lat, longitude: cached.lng, zone });
      }
      onSetMapLocation?.(cached.lat, cached.lng, 'Searched Map Location');
      return;
    }

    setSearching(true);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    try {
      const res = await fetch(
        `https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(query)}`,
        { signal: controller.signal }
      );
      const data = await res.json();
      if (Array.isArray(data) && data[0]) {
        const lat = Number(data[0].lat);
        const lng = Number(data[0].lon);
        const label = String(data[0].display_name || '')
          .split(',')
          .slice(0, 3)
          .join(', ');
        searchGeoCache.set(query.toLowerCase(), { lat, lng, label });
        const zone = findNearestZone(lat, lng);
        flyCameraTo(lat, lng, 15, 1.1);
        setPlaceLabel(label);
        if (mode === 'pin-drop' && onDropPin) {
          onDropPin({ latitude: lat, longitude: lng, zone });
        }
        onSetMapLocation?.(lat, lng, 'Searched Map Location');
      }
    } catch {
      // Ignore network or timeout errors cleanly
    } finally {
      clearTimeout(timer);
      setSearching(false);
    }
  };

  const activeTourStop =
    tourActive && tourStops.length > 0 ? tourStops[tourIndex % tourStops.length] : null;

  const displayLat = pinCoords?.latitude ?? liveLocation?.latitude;
  const displayLng = pinCoords?.longitude ?? liveLocation?.longitude;

  return (
    <div
      className={`real-gps-map-container ${
        mapStyle === 'satellite' ? 'map-style-satellite' : 'map-style-street'
      } bg-[#0B0B0F]/95 border border-amber-500/25 rounded-xl overflow-hidden panel-3d-elevated`}
      data-testid="real-gps-map-container"
    >
      {/* Map Controls Top Header */}
      <div className="px-4 py-3 border-b border-amber-500/20 bg-[#111116] flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-[#F5F2EB] flex items-center gap-2">
            <MapPin className="w-4 h-4 text-amber-400" aria-hidden="true" />
            <span>
              {mode === 'pin-drop' ? 'Real GPS Map Pin-Drop' : 'Realistic Live GPS & Satellite Map'}
            </span>
          </h3>
          <p className="text-xs text-[#A89F91] mt-0.5">
            {placeLabel
              ? placeLabel
              : mode === 'pin-drop'
              ? 'Click anywhere on the map or search an address to pin GPS coordinates'
              : 'Live GPS beacons, aerial satellite layer, geodesic match arcs, and smooth fly-over'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Street / Satellite Realistic Base Map Toggle */}
          <div
            role="group"
            aria-label="Map layer style"
            className="inline-flex items-center p-0.5 bg-[#16161D] border border-amber-500/25 rounded-lg"
          >
            <button
              type="button"
              onClick={() => setMapStyle('street')}
              aria-pressed={mapStyle === 'street'}
              className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors flex items-center gap-1 whitespace-nowrap ${
                mapStyle === 'street'
                  ? 'bg-amber-500 text-[#070709] font-semibold'
                  : 'text-[#A89F91] hover:text-[#F5F2EB]'
              }`}
            >
              <MapIcon className="w-3 h-3" aria-hidden="true" />
              <span>Street</span>
            </button>
            <button
              type="button"
              onClick={() => setMapStyle('satellite')}
              aria-pressed={mapStyle === 'satellite'}
              className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors flex items-center gap-1 whitespace-nowrap ${
                mapStyle === 'satellite'
                  ? 'bg-amber-500 text-[#070709] font-semibold'
                  : 'text-[#A89F91] hover:text-[#F5F2EB]'
              }`}
            >
              <Satellite className="w-3 h-3" aria-hidden="true" />
              <span>Satellite</span>
            </button>
          </div>

          {mode === 'explore' && tourStops.length > 0 && (
            <button
              type="button"
              onClick={() => setTourActive((prev) => !prev)}
              aria-pressed={tourActive}
              className={`px-2.5 py-1.5 text-xs font-medium rounded-lg border transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                tourActive
                  ? 'bg-amber-500/20 border-amber-400 text-amber-300 font-semibold'
                  : 'bg-[#16161D] border-amber-500/25 text-[#D4CCB8] hover:border-amber-400 hover:text-amber-300'
              }`}
            >
              {tourActive ? (
                <Pause className="w-3.5 h-3.5 text-amber-400" aria-hidden="true" />
              ) : (
                <Play className="w-3.5 h-3.5 text-amber-400" aria-hidden="true" />
              )}
              <span>{tourActive ? 'Stop Tour' : 'Fly Tour'}</span>
            </button>
          )}

          <div className="flex items-center gap-1.5">
            <div className="relative">
              <Search
                className="w-3.5 h-3.5 text-[#A89F91] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchText}
                onChange={(e) => setSearchText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    void handleSearchPlace();
                  }
                }}
                placeholder="Search street or place..."
                aria-label="Search real map location"
                className="pl-8 pr-2.5 py-1.5 text-xs bg-[#16161D] text-[#F5F2EB] placeholder:text-[#7D7466] border border-amber-500/25 rounded-lg focus:outline-2 focus:outline-amber-400 w-36 sm:w-48"
              />
            </div>
            <button
              type="button"
              disabled={searching}
              onClick={() => void handleSearchPlace()}
              className="px-2.5 py-1.5 text-xs font-medium bg-[#16161D] text-amber-300 border border-amber-500/25 rounded-lg hover:bg-amber-500/10"
            >
              {searching ? '...' : 'Go'}
            </button>
          </div>

          <button
            type="button"
            onClick={handleCenterOnGps}
            className="px-3 py-1.5 text-xs font-semibold bg-amber-500 text-[#070709] rounded-lg hover:bg-amber-400 transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Crosshair className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Current Location</span>
          </button>
        </div>
      </div>

      {/* Real Leaflet Map Viewport with Optional Active Fly-Tour HUD */}
      <div className="relative">
        <div
          ref={containerRef}
          className={`w-full ${compact ? 'h-72 sm:h-80' : 'h-[420px] sm:h-[480px]'} relative z-0`}
        />

        {activeTourStop && (
          <div
            aria-live="polite"
            className="pointer-events-none absolute top-3 right-3 z-[500] max-w-xs px-3 py-2 rounded-lg bg-[#0B0B0F]/90 border border-amber-500/40 backdrop-blur-sm shadow-lg"
          >
            <p className="text-[11px] font-mono text-amber-400 uppercase tracking-wider">
              Live Map Fly-Over
            </p>
            <p className="text-xs font-semibold text-[#F5F2EB] truncate mt-0.5">
              {activeTourStop.label}
            </p>
            <p className="text-[11px] text-[#A89F91] truncate">{activeTourStop.sublabel}</p>
          </div>
        )}
      </div>

      {/* Bottom Real Coordinates & Quick Hubs Strip */}
      <div className="px-4 py-3 border-t border-amber-500/20 bg-[#111116] flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-1.5">
          {CAMPUS_ZONES.map((zone) => {
            const active = selectedZoneId === zone.id;
            return (
              <button
                key={zone.id}
                type="button"
                onClick={() => {
                  setTourActive(false);
                  flyCameraTo(zone.latitude, zone.longitude, 16, 1.0);
                  if (mode === 'pin-drop' && onDropPin) {
                    onDropPin({ latitude: zone.latitude, longitude: zone.longitude, zone });
                  } else if (onSelectZone) {
                    onSelectZone(zone);
                  }
                }}
                className={`px-2.5 py-1 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-amber-500 text-[#070709] border-amber-400 font-semibold'
                    : 'bg-[#16161D] text-[#D4CCB8] border-amber-500/20 hover:border-amber-400 hover:text-amber-300'
                }`}
              >
                {zone.shortLabel}
              </button>
            );
          })}
        </div>

        <span className="text-xs font-mono tabular-nums text-amber-300 flex items-center gap-1.5">
          <Navigation className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>
            {displayLat !== null && displayLat !== undefined && displayLng !== null && displayLng !== undefined
              ? `${displayLat.toFixed(5)}, ${displayLng.toFixed(5)}`
              : 'Tap Current Location or click map'}
          </span>
        </span>
      </div>
    </div>
  );
};
