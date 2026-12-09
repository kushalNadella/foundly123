import { useCallback, useEffect, useRef, useState } from 'react';
import { foundlyApi } from './api.ts';

export interface LiveLocationState {
  tracking: boolean;
  loading: boolean;
  lat: number | null;
  lng: number | null;
  accuracyMeters: number | null;
  placeName: string | null;
  areaDetail: string | null;
  updatedAt: string | null;
  error: string | null;
  supported: boolean;
}

export function haversineDistanceKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function useLiveLocation() {
  const supported =
    typeof navigator !== 'undefined' && 'geolocation' in navigator;

  const [state, setState] = useState<LiveLocationState>({
    tracking: false,
    loading: false,
    lat: null,
    lng: null,
    accuracyMeters: null,
    placeName: null,
    areaDetail: null,
    updatedAt: null,
    error: null,
    supported,
  });

  const watchIdRef = useRef<number | null>(null);
  const lastGeocodeRef = useRef<{ lat: number; lng: number; at: number } | null>(null);

  const applyPosition = useCallback(async (pos: GeolocationPosition, keepTracking: boolean) => {
    const lat = Number(pos.coords.latitude.toFixed(5));
    const lng = Number(pos.coords.longitude.toFixed(5));
    const accuracyMeters = Math.round(pos.coords.accuracy || 0);
    const updatedAt = new Date().toISOString();

    setState((prev) => ({
      ...prev,
      tracking: keepTracking,
      loading: false,
      lat,
      lng,
      accuracyMeters,
      updatedAt,
      error: null,
    }));

    const prevGeo = lastGeocodeRef.current;
    const movedKm = prevGeo
      ? haversineDistanceKm(prevGeo.lat, prevGeo.lng, lat, lng)
      : 999;
    const elapsedMs = prevGeo ? Date.now() - prevGeo.at : 999999;

    if (movedKm >= 0.08 || elapsedMs >= 15000) {
      lastGeocodeRef.current = { lat, lng, at: Date.now() };
      try {
        const { result } = await foundlyApi.reverseGeocode(lat, lng);
        setState((prev) => ({
          ...prev,
          placeName: result.shortName,
          areaDetail: result.areaDetail,
        }));
      } catch {
        // Coordinates remain valid even if reverse-geocode is unavailable
      }
    }
  }, []);

  const handleGeoError = useCallback((err: GeolocationPositionError) => {
    const msg =
      err.code === 1
        ? 'Location permission denied. Allow location access in your browser settings or search manually.'
        : err.code === 2
        ? 'Location signal unavailable right now.'
        : 'Location request timed out. Try again or search manually.';
    setState((prev) => ({
      ...prev,
      tracking: false,
      loading: false,
      error: msg,
    }));
  }, []);

  const stopTracking = useCallback(() => {
    if (watchIdRef.current !== null && typeof navigator !== 'undefined' && navigator.geolocation) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
    setState((prev) => ({
      ...prev,
      tracking: false,
      loading: false,
    }));
  }, []);

  const startTracking = useCallback(() => {
    if (!supported) {
      setState((prev) => ({
        ...prev,
        error: 'Device geolocation is not supported in this browser.',
      }));
      return;
    }

    if (watchIdRef.current !== null) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }

    setState((prev) => ({
      ...prev,
      tracking: true,
      loading: true,
      error: null,
    }));

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        void applyPosition(pos, true);
      },
      (err) => {
        handleGeoError(err);
      },
      { enableHighAccuracy: true, timeout: 9000, maximumAge: 5000 }
    );

    watchIdRef.current = navigator.geolocation.watchPosition(
      (pos) => {
        void applyPosition(pos, true);
      },
      (err) => {
        handleGeoError(err);
      },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 10000 }
    );
  }, [supported, applyPosition, handleGeoError]);

  const locateOnce = useCallback(async () => {
    if (!supported) {
      setState((prev) => ({
        ...prev,
        error: 'Device geolocation is not supported in this browser.',
      }));
      return null;
    }
    setState((prev) => ({ ...prev, loading: true, error: null }));
    return new Promise<{ lat: number; lng: number; placeName: string; areaDetail: string } | null>(
      (resolve) => {
        navigator.geolocation.getCurrentPosition(
          async (pos) => {
            await applyPosition(pos, state.tracking);
            const lat = Number(pos.coords.latitude.toFixed(5));
            const lng = Number(pos.coords.longitude.toFixed(5));
            let placeName = `Area near ${lat.toFixed(3)}°N, ${lng.toFixed(3)}°E`;
            let areaDetail = 'Live GPS Location';
            try {
              const { result } = await foundlyApi.reverseGeocode(lat, lng);
              placeName = result.shortName;
              areaDetail = result.areaDetail;
              setState((prev) => ({ ...prev, placeName, areaDetail }));
            } catch {
              // fallback strings already set
            }
            resolve({ lat, lng, placeName, areaDetail });
          },
          (err) => {
            handleGeoError(err);
            resolve(null);
          },
          { enableHighAccuracy: true, timeout: 9000, maximumAge: 5000 }
        );
      }
    );
  }, [supported, applyPosition, handleGeoError, state.tracking]);

  useEffect(() => {
    return () => {
      if (watchIdRef.current !== null && typeof navigator !== 'undefined' && navigator.geolocation) {
        navigator.geolocation.clearWatch(watchIdRef.current);
      }
    };
  }, []);

  return {
    liveLocation: state,
    startTracking,
    stopTracking,
    locateOnce,
  };
}
