import { useCallback, useEffect, useRef, useState } from 'react';
import { findNearestZone } from '../data/campusZones';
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
  sourceLabel: 'GPS permission needed — allow location or tap the map',
};

export function useLiveLocation() {
  const [location, setLocation] = useState<LiveLocationState>(INITIAL_STATE);
  const watchIdRef = useRef<number | null>(null);
  const autoRequestedRef = useRef(false);

  const applyRealCoordinates = useCallback(
    (lat: number, lng: number, accuracyMeters: number | null, sourceLabel: string) => {
      const nearestZone = findNearestZone(lat, lng);
      const dist = haversineMeters(lat, lng, nearestZone.latitude, nearestZone.longitude);
      setLocation({
        enabled: true,
        status: 'active',
        latitude: lat,
        longitude: lng,
        deviceLatitude: lat,
        deviceLongitude: lng,
        isOffCampus: dist > 15000,
        accuracyMeters,
        nearestZone,
        distanceToZoneMeters: dist,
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

  const startTracking = useCallback(() => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setLocation({
        ...INITIAL_STATE,
        status: 'error',
        sourceLabel: 'Browser geolocation unavailable — pick a location on the map',
        errorMessage: 'Geolocation is not supported in this browser.',
      });
      return;
    }

    setLocation((prev) => ({
      ...prev,
      enabled: true,
      status: 'locating',
      sourceLabel: 'Reading live device GPS...',
      errorMessage: undefined,
    }));

    if (watchIdRef.current !== null) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        applyRealCoordinates(
          pos.coords.latitude,
          pos.coords.longitude,
          Math.round(pos.coords.accuracy || 15),
          'Live Device GPS'
        );
      },
      (err) => {
        setLocation({
          ...INITIAL_STATE,
          enabled: false,
          status: 'error',
          sourceLabel: 'Location access denied — enable GPS or click the map',
          errorMessage:
            err.message ||
            'Enable browser location access or click anywhere on the map to set your position.',
        });
      },
      { enableHighAccuracy: true, timeout: 6000, maximumAge: 10000 }
    );

    watchIdRef.current = navigator.geolocation.watchPosition(
      (pos) => {
        applyRealCoordinates(
          pos.coords.latitude,
          pos.coords.longitude,
          Math.round(pos.coords.accuracy || 12),
          'Live Device GPS'
        );
      },
      () => {
        // Keep current error/state if watch cannot update
      },
      { enableHighAccuracy: true, maximumAge: 15000 }
    );
  }, [applyRealCoordinates]);

  const setManualMapLocation = useCallback(
    (lat: number, lng: number, label = 'Selected Map Location') => {
      const nearestZone = findNearestZone(lat, lng);
      const dist = haversineMeters(lat, lng, nearestZone.latitude, nearestZone.longitude);
      setLocation((prev) => ({
        ...prev,
        enabled: true,
        status: 'active',
        latitude: lat,
        longitude: lng,
        deviceLatitude: prev.deviceLatitude ?? lat,
        deviceLongitude: prev.deviceLongitude ?? lng,
        isOffCampus: dist > 15000,
        accuracyMeters: prev.accuracyMeters,
        nearestZone,
        distanceToZoneMeters: dist,
        updatedAt: new Date().toISOString(),
        sourceLabel: label,
        errorMessage: undefined,
      }));
    },
    []
  );

  const toggleLiveLocation = useCallback(() => {
    if (location.enabled) {
      stopTracking();
    } else {
      startTracking();
    }
  }, [location.enabled, startTracking, stopTracking]);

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
    setManualMapLocation,
  };
}
