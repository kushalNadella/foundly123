import React, { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import {
  AlertTriangle,
  Crosshair,
  ExternalLink,
  MapPin,
  Radio,
  RefreshCw,
  Search,
} from 'lucide-react';
import { foundlyApi } from '../lib/api.ts';
import type { LanguageCode, TranslationDictionary } from '../i18n/index.ts';
import { haversineDistanceKm, type LiveLocationState } from '../lib/liveLocation.ts';
import type {
  AppSettings,
  GeocodeResult,
  ItemCategory,
  ItemStatus,
  ItemType,
  PublicLostFoundItem,
} from '../shared/types.ts';
import { StatusLabel, formatShortDate } from './ItemVisuals.tsx';
import { VoiceInputButton } from './VoiceInputButton.tsx';

interface IndiaMapViewProps {
  items: PublicLostFoundItem[];
  settings: AppSettings;
  language: LanguageCode;
  t: TranslationDictionary;
  onSelectItem: (itemId: string) => void;
  focusItem?: PublicLostFoundItem | null;
  compactHeight?: boolean;
  liveLocation?: LiveLocationState;
  onStartLiveTracking?: () => void;
  onStopLiveTracking?: () => void;
}

export const IndiaMapView: React.FC<IndiaMapViewProps> = ({
  items,
  settings,
  language,
  t,
  onSelectItem,
  focusItem = null,
  compactHeight = false,
  liveLocation,
  onStartLiveTracking,
  onStopLiveTracking,
}) => {
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markersLayerRef = useRef<L.LayerGroup | null>(null);
  const liveLayerRef = useRef<L.LayerGroup | null>(null);
  const hasCenteredLiveRef = useRef(false);

  const [typeFilter, setTypeFilter] = useState<'all' | ItemType>('all');
  const [categoryFilter, setCategoryFilter] = useState<'all' | ItemCategory>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | ItemStatus>('all');
  const [dateFilter, setDateFilter] = useState<'all' | '48h' | '7d' | '30d'>('all');

  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<GeocodeResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [providerStatus, setProviderStatus] = useState<string>('');
  const [tileError, setTileError] = useState(false);

  const [selectedItem, setSelectedItem] = useState<PublicLostFoundItem | null>(focusItem);
  const [showGpsPrompt, setShowGpsPrompt] = useState(false);
  const [localGpsStatus, setLocalGpsStatus] = useState<string | null>(null);

  const filteredItems = useMemo(() => {
    const now = Date.now();
    return items.filter((item) => {
      if (focusItem && item.id !== focusItem.id) return false;
      if (typeFilter !== 'all' && item.type !== typeFilter) return false;
      if (categoryFilter !== 'all' && item.category !== categoryFilter) return false;
      if (statusFilter !== 'all' && item.status !== statusFilter) return false;
      if (dateFilter !== 'all') {
        const ageHours = (now - new Date(item.eventDateTime).getTime()) / 3600000;
        if (dateFilter === '48h' && ageHours > 48) return false;
        if (dateFilter === '7d' && ageHours > 168) return false;
        if (dateFilter === '30d' && ageHours > 720) return false;
      }
      return true;
    });
  }, [items, focusItem, typeFilter, categoryFilter, statusFilter, dateFilter]);

  useEffect(() => {
    if (!mapContainerRef.current || mapRef.current) return;

    const initialLat =
      focusItem?.publicLat ?? liveLocation?.lat ?? settings.campusCenterLat;
    const initialLng =
      focusItem?.publicLng ?? liveLocation?.lng ?? settings.campusCenterLng;

    const map = L.map(mapContainerRef.current, {
      center: [initialLat, initialLng],
      zoom: focusItem ? 16 : liveLocation?.lat ? 14 : 5,
      zoomControl: true,
    });

    const tileLayer = L.tileLayer(settings.mapTileUrl, {
      attribution: settings.mapAttribution,
      maxZoom: 19,
    });

    let errorCount = 0;
    tileLayer.on('tileerror', () => {
      errorCount += 1;
      if (errorCount >= 4) {
        setTileError(true);
      }
    });
    tileLayer.on('tileload', () => {
      setTileError(false);
    });

    tileLayer.addTo(map);
    const layerGroup = L.layerGroup().addTo(map);
    const liveGroup = L.layerGroup().addTo(map);

    mapRef.current = map;
    markersLayerRef.current = layerGroup;
    liveLayerRef.current = liveGroup;

    return () => {
      map.remove();
      mapRef.current = null;
      markersLayerRef.current = null;
      liveLayerRef.current = null;
      hasCenteredLiveRef.current = false;
    };
  }, [settings.mapTileUrl, settings.mapAttribution, settings.campusCenterLat, settings.campusCenterLng, focusItem]);

  // Render item markers
  useEffect(() => {
    const layer = markersLayerRef.current;
    const map = mapRef.current;
    if (!layer || !map) return;

    layer.clearLayers();

    if (!focusItem && settings.buildings.length > 0) {
      for (const bldg of settings.buildings) {
        L.circleMarker([bldg.lat, bldg.lng], {
          radius: 5,
          color: '#475569',
          fillColor: '#94a3b8',
          fillOpacity: 0.4,
          weight: 1,
        })
          .bindTooltip(`${bldg.name}`, { direction: 'top' })
          .addTo(layer);
      }
    }

    for (const item of filteredItems) {
      const color = item.type === 'lost' ? '#dc2626' : '#16a34a';
      L.circle([item.publicLat, item.publicLng], {
        radius: 90,
        color,
        fillColor: color,
        fillOpacity: 0.14,
        weight: 1.5,
      }).addTo(layer);

      const marker = L.circleMarker([item.publicLat, item.publicLng], {
        radius: 8,
        color: '#ffffff',
        fillColor: color,
        fillOpacity: 0.95,
        weight: 2,
      });

      marker.bindTooltip(`${item.type.toUpperCase()} · ${item.title}`, {
        direction: 'top',
      });
      marker.on('click', () => {
        setSelectedItem(item);
      });
      marker.addTo(layer);
    }
  }, [filteredItems, settings.buildings, focusItem]);

  // Render user's live GPS marker + accuracy radius
  useEffect(() => {
    const liveLayer = liveLayerRef.current;
    const map = mapRef.current;
    if (!liveLayer || !map) return;

    liveLayer.clearLayers();
    if (liveLocation?.lat != null && liveLocation?.lng != null) {
      if (liveLocation.accuracyMeters && liveLocation.accuracyMeters > 0) {
        L.circle([liveLocation.lat, liveLocation.lng], {
          radius: Math.min(liveLocation.accuracyMeters, 1500),
          color: '#2563eb',
          fillColor: '#3b82f6',
          fillOpacity: 0.12,
          weight: 1,
          dashArray: '4 4',
        }).addTo(liveLayer);
      }

      L.circleMarker([liveLocation.lat, liveLocation.lng], {
        radius: 9,
        color: '#ffffff',
        fillColor: '#2563eb',
        fillOpacity: 1,
        weight: 3,
      })
        .bindTooltip(
          `Your Live Location${liveLocation.placeName ? ` (${liveLocation.placeName})` : ''}`,
          { direction: 'top' }
        )
        .addTo(liveLayer);

      if (!focusItem && !hasCenteredLiveRef.current) {
        hasCenteredLiveRef.current = true;
        map.flyTo([liveLocation.lat, liveLocation.lng], 14, { duration: 0.6 });
      }
    }
  }, [liveLocation?.lat, liveLocation?.lng, liveLocation?.accuracyMeters, liveLocation?.placeName, focusItem]);

  const handleIndiaSearch = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!searchQuery.trim()) return;
    setSearching(true);
    try {
      const res = await foundlyApi.searchLocations(searchQuery.trim());
      setSearchResults(res.results);
      setProviderStatus(res.providerStatus);
      if (res.results.length > 0 && mapRef.current) {
        const first = res.results[0];
        mapRef.current.flyTo([first.lat, first.lng], first.type === 'city' ? 12 : 14, {
          duration: 0.6,
        });
      }
    } catch {
      setSearchResults([]);
    } finally {
      setSearching(false);
    }
  };

  const handleSelectPlace = (place: GeocodeResult) => {
    if (mapRef.current) {
      mapRef.current.flyTo([place.lat, place.lng], 14, { duration: 0.6 });
    }
    setSearchResults([]);
    setSearchQuery(place.shortName);
  };

  const handleAllowGps = () => {
    setShowGpsPrompt(false);
    if (onStartLiveTracking) {
      onStartLiveTracking();
      return;
    }
    if (!navigator.geolocation) {
      setLocalGpsStatus('Device geolocation is not available in this browser. Please search manually.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const { latitude, longitude } = pos.coords;
        setLocalGpsStatus(`Centered near ${latitude.toFixed(4)}°N, ${longitude.toFixed(4)}°E`);
        if (mapRef.current) {
          mapRef.current.flyTo([latitude, longitude], 14, { duration: 0.6 });
        }
      },
      () => {
        setLocalGpsStatus('Location permission declined or unavailable. Manual search remains active.');
      },
      { timeout: 6000 }
    );
  };

  const handleCenterOnMe = () => {
    if (liveLocation?.lat != null && liveLocation?.lng != null && mapRef.current) {
      mapRef.current.flyTo([liveLocation.lat, liveLocation.lng], 15, { duration: 0.5 });
      return;
    }
    setShowGpsPrompt(true);
  };

  return (
    <div className="space-y-4">
      {!focusItem && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3">
          {/* Live GPS Status Bar */}
          {onStartLiveTracking && (
            <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-2.5 min-w-0">
                <Radio
                  className={`w-4 h-4 shrink-0 ${
                    liveLocation?.tracking && liveLocation?.lat != null
                      ? 'text-blue-600 dark:text-blue-400'
                      : 'text-slate-400'
                  }`}
                />
                <div className="min-w-0">
                  {liveLocation?.lat != null && liveLocation?.lng != null ? (
                    <div className="text-slate-800 dark:text-slate-200 font-medium truncate">
                      <strong>Live location:</strong>{' '}
                      {liveLocation.placeName || `${liveLocation.lat.toFixed(4)}°N, ${liveLocation.lng.toFixed(4)}°E`}
                      {liveLocation.areaDetail ? ` (${liveLocation.areaDetail})` : ''}
                      {liveLocation.accuracyMeters ? ` · ±${liveLocation.accuracyMeters}m` : ''}
                    </div>
                  ) : (
                    <div className="text-slate-600 dark:text-slate-400">
                      {liveLocation?.error || 'Live GPS tracking is off. Enable to show your blue location pin.'}
                    </div>
                  )}
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {liveLocation?.lat != null && (
                  <button
                    type="button"
                    onClick={handleCenterOnMe}
                    className="px-2.5 py-1.5 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 font-medium inline-flex items-center gap-1"
                  >
                    <Crosshair className="w-3.5 h-3.5 text-blue-600" />
                    <span>Center on Me</span>
                  </button>
                )}
                {liveLocation?.tracking && onStopLiveTracking ? (
                  <button
                    type="button"
                    onClick={onStopLiveTracking}
                    className="px-2.5 py-1.5 rounded-md border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 font-medium"
                  >
                    Pause Live GPS
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={onStartLiveTracking}
                    className="px-3 py-1.5 rounded-md bg-blue-700 hover:bg-blue-800 text-white font-semibold inline-flex items-center gap-1"
                  >
                    <Crosshair className="w-3.5 h-3.5" />
                    <span>{liveLocation?.loading ? 'Locating...' : 'Share Live Location'}</span>
                  </button>
                )}
              </div>
            </div>
          )}

          <form onSubmit={handleIndiaSearch} className="flex flex-col sm:flex-row gap-2">
            <div className="relative flex-1 flex items-center gap-2">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={t.map.searchIndiaPlaceholder}
                  aria-label={t.map.searchIndiaPlaceholder}
                  className="w-full min-h-[42px] pl-9 pr-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100 focus:outline-2 focus:outline-blue-600"
                />
              </div>
              <VoiceInputButton
                language={language}
                t={t}
                fieldLabel="Map search"
                onTranscript={(txt) => setSearchQuery(txt)}
              />
            </div>

            <div className="flex items-center gap-2">
              <button
                type="submit"
                disabled={searching}
                className="min-h-[42px] px-4 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-sm font-medium whitespace-nowrap shrink-0 disabled:opacity-60"
              >
                {searching ? t.common.loading : t.map.findPlace}
              </button>
              <button
                type="button"
                onClick={() => setShowGpsPrompt(true)}
                className="min-h-[42px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <Crosshair className="w-4 h-4" />
                <span>{t.map.useMyLocation}</span>
              </button>
            </div>
          </form>

          {searchResults.length > 0 && (
            <div className="border border-slate-200 dark:border-slate-800 rounded-lg divide-y divide-slate-200 dark:divide-slate-800 max-h-52 overflow-y-auto bg-slate-50 dark:bg-slate-950">
              {searchResults.map((place) => (
                <button
                  key={place.id}
                  type="button"
                  onClick={() => handleSelectPlace(place)}
                  className="w-full text-left px-3 py-2.5 hover:bg-blue-50 dark:hover:bg-slate-800 flex items-start justify-between gap-3 text-xs"
                >
                  <div>
                    <div className="font-semibold text-slate-900 dark:text-slate-100">
                      {place.shortName}
                    </div>
                    <div className="text-slate-500 dark:text-slate-400">{place.areaDetail}</div>
                  </div>
                  <span className="font-mono text-slate-500 dark:text-slate-400 shrink-0">
                    {place.lat.toFixed(3)}, {place.lng.toFixed(3)}
                  </span>
                </button>
              ))}
            </div>
          )}

          {localGpsStatus && (
            <p className="text-xs text-slate-600 dark:text-slate-400">{localGpsStatus}</p>
          )}

          {/* Map Marker Filters */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-2 pt-1">
            <select
              aria-label={t.common.filterByType}
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value as 'all' | ItemType)}
              className="min-h-[40px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-800 dark:text-slate-100"
            >
              <option value="all">{t.common.filterByType}: {t.common.all}</option>
              <option value="lost">{t.common.lost}</option>
              <option value="found">{t.common.found}</option>
            </select>

            <select
              aria-label={t.common.filterByCategory}
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value as 'all' | ItemCategory)}
              className="min-h-[40px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-800 dark:text-slate-100"
            >
              <option value="all">{t.common.filterByCategory}: {t.common.all}</option>
              {Object.entries(t.categories).map(([k, label]) => (
                <option key={k} value={k}>
                  {label}
                </option>
              ))}
            </select>

            <select
              aria-label={t.common.filterByStatus}
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'all' | ItemStatus)}
              className="min-h-[40px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-800 dark:text-slate-100"
            >
              <option value="all">{t.common.filterByStatus}: {t.common.all}</option>
              {Object.entries(t.status).map(([k, label]) => (
                <option key={k} value={k}>
                  {label}
                </option>
              ))}
            </select>

            <select
              aria-label="Date range"
              value={dateFilter}
              onChange={(e) => setDateFilter(e.target.value as 'all' | '48h' | '7d' | '30d')}
              className="min-h-[40px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-800 dark:text-slate-100"
            >
              <option value="all">{t.map.dateAnyTime}</option>
              <option value="48h">Last 48 hours</option>
              <option value="7d">Last 7 days</option>
              <option value="30d">Last 30 days</option>
            </select>
          </div>
        </div>
      )}

      {/* GPS Consent Modal */}
      {showGpsPrompt && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="gps-dialog-title"
          className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4"
        >
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl max-w-md w-full p-5 space-y-4 shadow-xl">
            <h3 id="gps-dialog-title" className="text-base font-semibold text-slate-900 dark:text-white">
              {t.map.gpsDialogTitle}
            </h3>
            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              {t.map.gpsDialogBody}
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setShowGpsPrompt(false);
                  setLocalGpsStatus('Manual search active — device GPS not used.');
                }}
                className="min-h-[40px] px-4 rounded-lg border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-700 dark:text-slate-200"
              >
                {t.map.gpsDeny}
              </button>
              <button
                type="button"
                onClick={handleAllowGps}
                className="min-h-[40px] px-4 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-sm font-medium"
              >
                {t.map.gpsAllow}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Interactive Map Canvas + Preview Panel */}
      <div className={`grid grid-cols-1 ${focusItem ? '' : 'lg:grid-cols-3'} gap-4 items-stretch`}>
        <div
          className={`${focusItem ? '' : 'lg:col-span-2'} relative rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-900`}
        >
          <div
            ref={mapContainerRef}
            data-testid="india-leaflet-map"
            className={compactHeight ? 'w-full h-56' : 'w-full h-[380px] sm:h-[460px]'}
          />

          {tileError && (
            <div className="p-4 bg-amber-50 dark:bg-amber-950/90 border-t border-amber-200 dark:border-amber-800 flex items-center justify-between gap-3">
              <div className="flex items-start gap-2.5 text-xs text-amber-900 dark:text-amber-200">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold">{t.map.tileErrorTitle}</p>
                  <p>{t.map.tileErrorBody}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setTileError(false);
                  mapRef.current?.invalidateSize();
                }}
                className="px-3 py-1.5 rounded-md bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-700 text-xs font-medium inline-flex items-center gap-1 shrink-0"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>{t.common.retry}</span>
              </button>
            </div>
          )}

          <div className="px-3 py-2 bg-white/95 dark:bg-slate-950/95 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-400">
            <span>{t.map.approxNotice}</span>
            <span className="font-mono">
              {settings.mapAttribution}
              {providerStatus === 'local_fallback' ? ' · Offline directory active' : ''}
            </span>
          </div>
        </div>

        {!focusItem && (
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-col justify-between">
            {selectedItem ? (
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                  <span className="font-mono">{selectedItem.reportCode}</span>
                  <StatusLabel status={selectedItem.status} t={t} />
                </div>
                <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                  {selectedItem.title}
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed line-clamp-4">
                  {selectedItem.description}
                </p>
                <div className="text-xs text-slate-500 dark:text-slate-400 space-y-1 pt-2 border-t border-slate-200 dark:border-slate-800">
                  <div className="flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5 shrink-0" />
                    <span>{selectedItem.locationName}</span>
                  </div>
                  <div>{selectedItem.areaDetail}</div>
                  {liveLocation?.lat != null && liveLocation?.lng != null && (
                    <div className="font-mono text-blue-700 dark:text-blue-400">
                      {haversineDistanceKm(
                        liveLocation.lat,
                        liveLocation.lng,
                        selectedItem.publicLat,
                        selectedItem.publicLng
                      ).toFixed(1)}{' '}
                      km from your live location
                    </div>
                  )}
                  <div className="tabular-nums">{formatShortDate(selectedItem.eventDateTime)}</div>
                </div>
                <button
                  type="button"
                  onClick={() => onSelectItem(selectedItem.id)}
                  className="w-full min-h-[42px] px-4 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-sm font-medium inline-flex items-center justify-center gap-2"
                >
                  <span>{t.common.viewDetails}</span>
                  <ExternalLink className="w-4 h-4" />
                </button>
              </div>
            ) : (
              <div className="space-y-3">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                  {filteredItems.length === 0
                    ? 'No report pins yet'
                    : `Showing ${filteredItems.length} approximate report pins`}
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  {filteredItems.length === 0
                    ? 'Reports submitted by community members will appear as approximate location circles here.'
                    : 'Click any red (lost) or green (found) marker on the map to preview the report and open its detail page.'}
                </p>
                {filteredItems.length > 0 && (
                  <div className="space-y-2 max-h-64 overflow-y-auto pt-2 border-t border-slate-200 dark:border-slate-800">
                    {filteredItems.slice(0, 6).map((item) => {
                      const dist =
                        liveLocation?.lat != null && liveLocation?.lng != null
                          ? haversineDistanceKm(
                              liveLocation.lat,
                              liveLocation.lng,
                              item.publicLat,
                              item.publicLng
                            )
                          : null;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => {
                            setSelectedItem(item);
                            mapRef.current?.flyTo([item.publicLat, item.publicLng], 15, {
                              duration: 0.5,
                            });
                          }}
                          className="w-full text-left p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/70 transition-colors"
                        >
                          <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                            {item.title}
                          </div>
                          <div className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5 mt-0.5">
                            <span>{item.type === 'lost' ? t.common.lost : t.common.found}</span>
                            <span aria-hidden="true">·</span>
                            <span className="truncate">{item.locationName}</span>
                            {dist !== null && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="font-mono shrink-0">{dist.toFixed(1)} km</span>
                              </>
                            )}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            <div className="pt-3 mt-3 border-t border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-4">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-red-600 inline-block" />
                {t.common.lost}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-600 inline-block" />
                {t.common.found}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-blue-600 inline-block" />
                Live GPS
              </span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
