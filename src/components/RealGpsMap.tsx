import React, { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import { Crosshair, MapPin, Navigation, Search } from 'lucide-react';
import { CAMPUS_ZONES, findNearestZone, type CampusZone } from '../data/campusZones';
import { TimedResponseCache } from '../services/cache';
import type { DetectiveItem, LiveLocationState } from '../types';

const reverseGeoCache = new TimedResponseCache<string>({ ttlMs: 10 * 60 * 1000, maxEntries: 80 });
const searchGeoCache = new TimedResponseCache<{ lat: number; lng: number; label: string }>({
  ttlMs: 10 * 60 * 1000,
  maxEntries: 50,
});

interface RealGpsMapProps {
  mode: 'explore' | 'pin-drop';
  items?: DetectiveItem[];
  selectedZoneId?: string | null;
  onSelectZone?: (zone: CampusZone) => void;
  pinCoords?: { latitude: number; longitude: number } | null;
  onDropPin?: (coords: { latitude: number; longitude: number; zone: CampusZone }) => void;
  liveLocation?: LiveLocationState;
  onRefreshCurrentLocation?: () => void;
  onSetMapLocation?: (lat: number, lng: number, label?: string) => void;
  compact?: boolean;
}

export const RealGpsMap: React.FC<RealGpsMapProps> = ({
  mode,
  items = [],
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
  const markersLayerRef = useRef<L.LayerGroup | null>(null);
  const userLayerRef = useRef<L.LayerGroup | null>(null);
  const pinLayerRef = useRef<L.LayerGroup | null>(null);
  const hasCenteredUserRef = useRef(false);

  const [searchText, setSearchText] = useState('');
  const [searching, setSearching] = useState(false);
  const [placeLabel, setPlaceLabel] = useState<string>('');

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

  // Initialize Leaflet real GPS map once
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

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    }).addTo(map);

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

    mapRef.current = map;
    markersLayerRef.current = markersLayer;
    userLayerRef.current = userLayer;
    pinLayerRef.current = pinLayer;

    return () => {
      map.remove();
      mapRef.current = null;
      markersLayerRef.current = null;
      userLayerRef.current = null;
      pinLayerRef.current = null;
    };
  }, []);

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

  // Sync Current Location GPS marker & accuracy circle
  useEffect(() => {
    const map = mapRef.current;
    const layer = userLayerRef.current;
    if (!map || !layer) return;

    layer.clearLayers();
    if (liveLocation?.enabled && liveLocation.latitude !== null && liveLocation.longitude !== null) {
      const coords: [number, number] = [liveLocation.latitude, liveLocation.longitude];

      L.circle(coords, {
        radius: Math.max(12, Math.min(200, liveLocation.accuracyMeters ?? 20)),
        color: '#10b981',
        fillColor: '#10b981',
        fillOpacity: 0.16,
        weight: 1.5,
      }).addTo(layer);

      const dotIcon = L.divIcon({
        className: 'real-gps-user-dot',
        html: `<div style="width:16px;height:16px;border-radius:9999px;background:#10b981;border:3px solid #ffffff;box-shadow:0 0 12px rgba(16,185,129,0.9);"></div>`,
        iconSize: [16, 16],
        iconAnchor: [8, 8],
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
        map.setView(coords, 15);
      }
    }
  }, [liveLocation?.enabled, liveLocation?.latitude, liveLocation?.longitude, liveLocation?.accuracyMeters]);

  // Sync Pinned Map Location marker
  useEffect(() => {
    const map = mapRef.current;
    const layer = pinLayerRef.current;
    if (!map || !layer) return;
    layer.clearLayers();

    if (mode === 'pin-drop' && pinCoords) {
      const coords: [number, number] = [pinCoords.latitude, pinCoords.longitude];
      const pinIcon = L.divIcon({
        className: 'real-gps-drop-pin',
        html: `<div style="width:20px;height:20px;border-radius:9999px;background:#f59e0b;border:3px solid #09090b;box-shadow:0 2px 10px rgba(245,158,11,0.8);"></div>`,
        iconSize: [20, 20],
        iconAnchor: [10, 10],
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

  // Sync reported item pins
  useEffect(() => {
    const layer = markersLayerRef.current;
    if (!layer) return;
    layer.clearLayers();

    if (mode !== 'explore') return;

    items.forEach((item) => {
      const color =
        item.status === 'recovered' ? '#10b981' : item.type === 'lost' ? '#f59e0b' : '#fde047';
      const itemIcon = L.divIcon({
        className: 'real-gps-item-pin',
        html: `<div style="width:12px;height:12px;border-radius:9999px;background:${color};border:2px solid #09090b;box-shadow:0 0 8px ${color};"></div>`,
        iconSize: [12, 12],
        iconAnchor: [6, 6],
      });

      const popupEl = document.createElement('div');
      popupEl.className = 'text-xs space-y-1';
      const heading = document.createElement('strong');
      heading.textContent = `${item.caseCode} · ${item.title}`;
      const sub = document.createElement('div');
      sub.textContent = `${item.type.toUpperCase()} · ${item.locationName}`;
      popupEl.appendChild(heading);
      popupEl.appendChild(sub);

      L.marker([item.latitude, item.longitude], { icon: itemIcon }).bindPopup(popupEl).addTo(layer);
    });
  }, [items, mode]);

  const handleCenterOnGps = () => {
    onRefreshCurrentLocation?.();
    const map = mapRef.current;
    if (map && liveLocation?.latitude !== null && liveLocation?.latitude !== undefined && liveLocation?.longitude !== null && liveLocation?.longitude !== undefined) {
      map.flyTo([liveLocation.latitude, liveLocation.longitude], 16, { duration: 0.7 });
    }
  };

  const handleSearchPlace = async () => {
    const query = searchText.trim();
    if (!query || searching) return;

    const cached = searchGeoCache.get(query.toLowerCase());
    if (cached) {
      const zone = findNearestZone(cached.lat, cached.lng);
      mapRef.current?.flyTo([cached.lat, cached.lng], 15, { duration: 0.8 });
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
        mapRef.current?.flyTo([lat, lng], 15, { duration: 0.8 });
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

  const displayLat = pinCoords?.latitude ?? liveLocation?.latitude;
  const displayLng = pinCoords?.longitude ?? liveLocation?.longitude;

  return (
    <div
      className="real-gps-map-container bg-[#0B0B0F] border border-amber-500/25 rounded-xl overflow-hidden panel-3d-elevated"
      data-testid="real-gps-map-container"
    >
      {/* Map Controls Top Header */}
      <div className="px-4 py-3 border-b border-amber-500/20 bg-[#111116] flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-[#F5F2EB] flex items-center gap-2">
            <MapPin className="w-4 h-4 text-amber-400" aria-hidden="true" />
            <span>{mode === 'pin-drop' ? 'Real GPS Map Pin-Drop' : 'Real GPS & Live Street Map'}</span>
          </h3>
          <p className="text-xs text-[#A89F91] mt-0.5">
            {placeLabel
              ? placeLabel
              : mode === 'pin-drop'
              ? 'Click anywhere on the map or search an address to pin GPS coordinates'
              : 'Live OpenStreetMap GPS view showing current location and reported items'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[#A89F91] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden="true" />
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
                className="pl-8 pr-2.5 py-1.5 text-xs bg-[#16161D] text-[#F5F2EB] placeholder:text-[#7D7466] border border-amber-500/25 rounded-lg focus:outline-2 focus:outline-amber-400 w-40 sm:w-52"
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

      {/* Real Leaflet Map Viewport */}
      <div
        ref={containerRef}
        className={`w-full ${compact ? 'h-72 sm:h-80' : 'h-[420px] sm:h-[480px]'} relative z-0`}
      />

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
                  mapRef.current?.flyTo([zone.latitude, zone.longitude], 16, { duration: 0.6 });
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
