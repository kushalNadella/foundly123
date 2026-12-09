import React, { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import { Crosshair, MapPin, Search } from 'lucide-react';
import { foundlyApi } from '../lib/api.ts';
import type { LanguageCode, TranslationDictionary } from '../i18n/index.ts';
import type { AppSettings, GeocodeResult } from '../shared/types.ts';
import { VoiceInputButton } from './VoiceInputButton.tsx';

interface LocationPickerMapProps {
  settings: AppSettings;
  language: LanguageCode;
  t: TranslationDictionary;
  lat: number;
  lng: number;
  locationName: string;
  areaDetail: string;
  onLocateOnce?: () => Promise<{
    lat: number;
    lng: number;
    placeName: string;
    areaDetail: string;
  } | null>;
  onChangeLocation: (next: {
    lat: number;
    lng: number;
    locationName: string;
    areaDetail: string;
  }) => void;
}

export const LocationPickerMap: React.FC<LocationPickerMapProps> = ({
  settings,
  language,
  t,
  lat,
  lng,
  locationName,
  areaDetail,
  onLocateOnce,
  onChangeLocation,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markerRef = useRef<L.CircleMarker | null>(null);

  const [query, setQuery] = useState('');
  const [results, setResults] = useState<GeocodeResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [gpsBusy, setGpsBusy] = useState(false);
  const [gpsError, setGpsError] = useState<string | null>(null);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    const map = L.map(containerRef.current, {
      center: [lat, lng],
      zoom: 13,
    });
    L.tileLayer(settings.mapTileUrl, {
      attribution: settings.mapAttribution,
      maxZoom: 19,
    }).addTo(map);

    const marker = L.circleMarker([lat, lng], {
      radius: 9,
      color: '#ffffff',
      fillColor: '#1d4ed8',
      fillOpacity: 1,
      weight: 2,
    }).addTo(map);

    map.on('click', async (ev: L.LeafletMouseEvent) => {
      const clickLat = Number(ev.latlng.lat.toFixed(5));
      const clickLng = Number(ev.latlng.lng.toFixed(5));
      marker.setLatLng([clickLat, clickLng]);
      try {
        const { result } = await foundlyApi.reverseGeocode(clickLat, clickLng);
        onChangeLocation({
          lat: clickLat,
          lng: clickLng,
          locationName: result.shortName,
          areaDetail: result.areaDetail,
        });
      } catch {
        onChangeLocation({
          lat: clickLat,
          lng: clickLng,
          locationName: locationName || `Pinned Location (${clickLat.toFixed(3)}, ${clickLng.toFixed(3)})`,
          areaDetail: areaDetail || 'India',
        });
      }
    });

    mapRef.current = map;
    markerRef.current = marker;

    return () => {
      map.remove();
      mapRef.current = null;
      markerRef.current = null;
    };
  }, [settings.mapTileUrl, settings.mapAttribution]);

  useEffect(() => {
    if (markerRef.current && mapRef.current) {
      markerRef.current.setLatLng([lat, lng]);
    }
  }, [lat, lng]);

  const handleSearch = async () => {
    if (!query.trim()) return;
    setSearching(true);
    try {
      const res = await foundlyApi.searchLocations(query.trim());
      setResults(res.results);
    } finally {
      setSearching(false);
    }
  };

  const applyLocation = (place: GeocodeResult) => {
    onChangeLocation({
      lat: place.lat,
      lng: place.lng,
      locationName: place.shortName,
      areaDetail: place.areaDetail,
    });
    setResults([]);
    mapRef.current?.flyTo([place.lat, place.lng], 15, { duration: 0.5 });
  };

  const handleUseLiveGps = async () => {
    setGpsError(null);
    setGpsBusy(true);
    try {
      if (onLocateOnce) {
        const loc = await onLocateOnce();
        if (loc) {
          onChangeLocation({
            lat: loc.lat,
            lng: loc.lng,
            locationName: loc.placeName,
            areaDetail: loc.areaDetail,
          });
          mapRef.current?.flyTo([loc.lat, loc.lng], 15, { duration: 0.5 });
          return;
        }
        setGpsError('Could not access live location. Check browser permission or search below.');
        return;
      }

      if (!navigator.geolocation) {
        setGpsError('Device geolocation is not supported in this browser.');
        return;
      }
      navigator.geolocation.getCurrentPosition(
        async (pos) => {
          const gLat = Number(pos.coords.latitude.toFixed(5));
          const gLng = Number(pos.coords.longitude.toFixed(5));
          mapRef.current?.flyTo([gLat, gLng], 15, { duration: 0.5 });
          try {
            const { result } = await foundlyApi.reverseGeocode(gLat, gLng);
            onChangeLocation({
              lat: gLat,
              lng: gLng,
              locationName: result.shortName,
              areaDetail: result.areaDetail,
            });
          } catch {
            onChangeLocation({
              lat: gLat,
              lng: gLng,
              locationName: `Area near ${gLat.toFixed(3)}°N, ${gLng.toFixed(3)}°E`,
              areaDetail: 'Live GPS Area',
            });
          }
        },
        () => setGpsError('Location permission denied. Search any place manually below.')
      );
    } finally {
      setGpsBusy(false);
    }
  };

  return (
    <div className="space-y-3">
      {/* 1-Click Live GPS Fill */}
      <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900">
        <div className="text-xs text-slate-700 dark:text-slate-200">
          Pinpoint where the item was lost or found using your live GPS or search any place.
        </div>
        <button
          type="button"
          onClick={handleUseLiveGps}
          disabled={gpsBusy}
          className="min-h-[38px] px-3.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap disabled:opacity-60"
        >
          <Crosshair className="w-3.5 h-3.5" />
          <span>{gpsBusy ? 'Getting live GPS...' : 'Use My Live Location'}</span>
        </button>
      </div>

      {gpsError && <p className="text-xs text-amber-700 dark:text-amber-300">{gpsError}</p>}

      {settings.buildings.length > 0 && (
        <div>
          <span className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
            Saved landmarks
          </span>
          <div className="flex flex-wrap gap-1.5">
            {settings.buildings.map((b) => (
              <button
                key={b.id}
                type="button"
                onClick={() => {
                  onChangeLocation({
                    lat: b.lat,
                    lng: b.lng,
                    locationName: b.name,
                    areaDetail: b.areaLabel,
                  });
                  mapRef.current?.flyTo([b.lat, b.lng], 15, { duration: 0.5 });
                }}
                className={`px-2.5 py-1.5 rounded-md border text-xs font-medium transition-colors ${
                  locationName === b.name
                    ? 'bg-blue-700 text-white border-blue-700'
                    : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                {b.name}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Search Any Place Across India */}
      <div className="flex flex-col sm:flex-row gap-2">
        <div className="flex-1 flex items-center gap-2">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleSearch();
                }
              }}
              placeholder={t.map.searchIndiaPlaceholder}
              className="w-full min-h-[42px] pl-9 pr-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100"
            />
          </div>
          <VoiceInputButton
            language={language}
            t={t}
            fieldLabel="Location search"
            onTranscript={(txt) => setQuery(txt)}
          />
        </div>
        <button
          type="button"
          onClick={handleSearch}
          disabled={searching}
          className="min-h-[42px] px-4 rounded-lg bg-slate-900 dark:bg-slate-800 text-white text-xs font-medium whitespace-nowrap"
        >
          {searching ? '...' : 'Search Place'}
        </button>
      </div>

      {results.length > 0 && (
        <div className="border border-slate-200 dark:border-slate-800 rounded-lg divide-y divide-slate-200 dark:divide-slate-800 max-h-44 overflow-y-auto bg-slate-50 dark:bg-slate-950">
          {results.map((r) => (
            <button
              key={r.id}
              type="button"
              onClick={() => applyLocation(r)}
              className="w-full text-left px-3 py-2 hover:bg-blue-50 dark:hover:bg-slate-800 text-xs flex justify-between gap-2"
            >
              <div>
                <div className="font-semibold text-slate-900 dark:text-slate-100">{r.shortName}</div>
                <div className="text-slate-500 dark:text-slate-400">{r.areaDetail}</div>
              </div>
              <span className="font-mono text-slate-400 shrink-0">
                {r.lat.toFixed(3)}, {r.lng.toFixed(3)}
              </span>
            </button>
          ))}
        </div>
      )}

      <div
        ref={containerRef}
        className="w-full h-56 rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800"
      />
      <p className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
        <MapPin className="w-3.5 h-3.5 shrink-0" />
        <span>
          Click anywhere on the map to adjust the pin. Selected coordinates:{' '}
          <span className="font-mono">{lat.toFixed(4)}, {lng.toFixed(4)}</span>
        </span>
      </p>
    </div>
  );
};
