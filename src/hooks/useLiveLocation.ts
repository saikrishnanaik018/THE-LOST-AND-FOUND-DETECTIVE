import { useCallback, useEffect, useRef, useState } from 'react';
import { CAMPUS_ZONES, findNearestZone } from '../data/campusZones';
import { haversineMeters } from '../agents/matchingLogic';
import type { LiveLocationState } from '../types';

const INITIAL_STATE: LiveLocationState = {
  enabled: false,
  status: 'off',
  latitude: null,
  longitude: null,
  deviceLatitude: null,
  deviceLongitude: null,
  isOffCampus: false,
  accuracyMeters: null,
  nearestZone: null,
  distanceToZoneMeters: null,
  updatedAt: null,
  sourceLabel: 'Off',
};

// Deterministic campus coordinates (Alder Quad Walkway) when hardware GPS is unavailable
const CAMPUS_LIVE_WALK_WAYPOINTS = [
  { latitude: 37.87215, longitude: -122.25915, label: 'Central Quad Walkway' },
  { latitude: 37.87245, longitude: -122.25825, label: 'Innovation Atrium Steps' },
  { latitude: 37.87175, longitude: -122.25895, label: 'Alder Library South Plaza' },
];

export function useLiveLocation() {
  const [location, setLocation] = useState<LiveLocationState>(INITIAL_STATE);
  const watchIdRef = useRef<number | null>(null);
  const waypointIndexRef = useRef(0);
  const autoRequestedRef = useRef(false);

  const applyCoordinates = useCallback(
    (
      campusLat: number,
      campusLng: number,
      deviceLat: number,
      deviceLng: number,
      isOffCampus: boolean,
      accuracyMeters: number | null,
      status: 'active' | 'simulated',
      sourceLabel: string
    ) => {
      const nearestZone = findNearestZone(campusLat, campusLng);
      const distanceToZoneMeters = haversineMeters(
        campusLat,
        campusLng,
        nearestZone.latitude,
        nearestZone.longitude
      );
      setLocation({
        enabled: true,
        status,
        latitude: campusLat,
        longitude: campusLng,
        deviceLatitude: deviceLat,
        deviceLongitude: deviceLng,
        isOffCampus,
        accuracyMeters,
        nearestZone,
        distanceToZoneMeters,
        updatedAt: new Date().toISOString(),
        sourceLabel,
      });
    },
    []
  );

  const stopTracking = useCallback(() => {
    if (watchIdRef.current !== null && typeof navigator !== 'undefined' && navigator.geolocation) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
    setLocation(INITIAL_STATE);
  }, []);

  const activateSimulatedCampusGps = useCallback(() => {
    const wp =
      CAMPUS_LIVE_WALK_WAYPOINTS[waypointIndexRef.current % CAMPUS_LIVE_WALK_WAYPOINTS.length];
    waypointIndexRef.current += 1;
    applyCoordinates(
      wp.latitude,
      wp.longitude,
      wp.latitude,
      wp.longitude,
      false,
      14,
      'simulated',
      `Simulated Campus GPS (${wp.label})`
    );
  }, [applyCoordinates]);

  const startTracking = useCallback(() => {
    setLocation((prev) => ({
      ...prev,
      enabled: true,
      status: 'locating',
      sourceLabel: 'Acquiring current location...',
      errorMessage: undefined,
    }));

    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      activateSimulatedCampusGps();
      return;
    }

    if (watchIdRef.current !== null) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }

    let resolvedOnce = false;
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        resolvedOnce = true;
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        const accuracy = Math.round(pos.coords.accuracy || 15);
        const zoneCheck = findNearestZone(lat, lng);
        const dist = haversineMeters(lat, lng, zoneCheck.latitude, zoneCheck.longitude);

        if (dist > 15000) {
          // Keep exact real-world current GPS coordinates in deviceLatitude/deviceLongitude
          // while anchoring the 3D miniature campus beacon at Northbridge Quad
          applyCoordinates(
            CAMPUS_ZONES[0].latitude + 0.00022,
            CAMPUS_ZONES[0].longitude + 0.00034,
            lat,
            lng,
            true,
            accuracy,
            'active',
            'Current Device GPS'
          );
        } else {
          applyCoordinates(
            lat,
            lng,
            lat,
            lng,
            false,
            accuracy,
            'active',
            'Current Location (Live GPS)'
          );
        }
      },
      () => {
        if (!resolvedOnce) {
          activateSimulatedCampusGps();
        }
      },
      { enableHighAccuracy: true, timeout: 4000, maximumAge: 10000 }
    );

    watchIdRef.current = navigator.geolocation.watchPosition(
      (pos) => {
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        const accuracy = Math.round(pos.coords.accuracy || 12);
        const nearest = findNearestZone(lat, lng);
        const dist = haversineMeters(lat, lng, nearest.latitude, nearest.longitude);

        if (dist > 15000) {
          applyCoordinates(
            CAMPUS_ZONES[0].latitude + 0.00022,
            CAMPUS_ZONES[0].longitude + 0.00034,
            lat,
            lng,
            true,
            accuracy,
            'active',
            'Current Device GPS'
          );
        } else {
          applyCoordinates(
            lat,
            lng,
            lat,
            lng,
            false,
            accuracy,
            'active',
            'Current Location (Live GPS)'
          );
        }
      },
      () => {
        // Ignore background watch errors once fallback is active
      },
      { enableHighAccuracy: true, maximumAge: 15000 }
    );
  }, [activateSimulatedCampusGps, applyCoordinates]);

  const toggleLiveLocation = useCallback(() => {
    if (location.enabled) {
      stopTracking();
    } else {
      startTracking();
    }
  }, [location.enabled, startTracking, stopTracking]);

  // Automatically attempt to acquire current location on first load
  useEffect(() => {
    if (!autoRequestedRef.current) {
      autoRequestedRef.current = true;
      startTracking();
    }
    return () => {
      if (watchIdRef.current !== null && typeof navigator !== 'undefined' && navigator.geolocation) {
        navigator.geolocation.clearWatch(watchIdRef.current);
      }
    };
  }, [startTracking]);

  return {
    location,
    startTracking,
    stopTracking,
    toggleLiveLocation,
    refreshCurrentLocation: startTracking,
    stepSimulatedPosition: activateSimulatedCampusGps,
  };
}
