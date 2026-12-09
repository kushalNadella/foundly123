import React, { useMemo, useState } from 'react';
import { MapPin, RotateCcw, Search } from 'lucide-react';
import type { LanguageCode, TranslationDictionary } from '../i18n/index.ts';
import { haversineDistanceKm, type LiveLocationState } from '../lib/liveLocation.ts';
import type {
  ItemCategory,
  ItemStatus,
  ItemType,
  MatchSuggestion,
  PublicLostFoundItem,
} from '../shared/types.ts';
import { ItemImage, StatusLabel, formatShortDate } from './ItemVisuals.tsx';
import { VoiceInputButton } from './VoiceInputButton.tsx';

interface BrowsePageProps {
  items: PublicLostFoundItem[];
  matches: MatchSuggestion[];
  liveLocation?: LiveLocationState;
  language: LanguageCode;
  t: TranslationDictionary;
  onSelectItem: (itemId: string) => void;
}

export const BrowsePage: React.FC<BrowsePageProps> = ({
  items,
  matches,
  liveLocation,
  language,
  t,
  onSelectItem,
}) => {
  const [query, setQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | ItemType>('all');
  const [categoryFilter, setCategoryFilter] = useState<'all' | ItemCategory>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | ItemStatus>('all');
  const [dateRange, setDateRange] = useState<'all' | '24h' | '7d' | '30d'>('all');
  const [locationFilter, setLocationFilter] = useState('');
  const [sortBy, setSortBy] = useState<'newest' | 'relevance' | 'nearest'>('newest');

  const topMatchScoreByItem = useMemo(() => {
    const scores = new Map<string, number>();
    for (const m of matches) {
      scores.set(m.lostItemId, Math.max(scores.get(m.lostItemId) || 0, m.score));
      scores.set(m.foundItemId, Math.max(scores.get(m.foundItemId) || 0, m.score));
    }
    return scores;
  }, [matches]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const loc = locationFilter.trim().toLowerCase();
    const now = Date.now();

    const list = items.filter((item) => {
      if (typeFilter !== 'all' && item.type !== typeFilter) return false;
      if (categoryFilter !== 'all' && item.category !== categoryFilter) return false;
      if (statusFilter !== 'all' && item.status !== statusFilter) return false;
      if (dateRange !== 'all') {
        const ageHours = (now - new Date(item.eventDateTime).getTime()) / 3600000;
        if (dateRange === '24h' && ageHours > 24) return false;
        if (dateRange === '7d' && ageHours > 168) return false;
        if (dateRange === '30d' && ageHours > 720) return false;
      }
      if (
        loc &&
        !item.locationName.toLowerCase().includes(loc) &&
        !item.areaDetail.toLowerCase().includes(loc)
      ) {
        return false;
      }
      if (q) {
        const haystack = `${item.reportCode} ${item.title} ${item.description} ${item.locationName} ${item.areaDetail}`.toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });

    return list.sort((a, b) => {
      if (sortBy === 'nearest' && liveLocation?.lat != null && liveLocation?.lng != null) {
        const distA = haversineDistanceKm(liveLocation.lat, liveLocation.lng, a.publicLat, a.publicLng);
        const distB = haversineDistanceKm(liveLocation.lat, liveLocation.lng, b.publicLat, b.publicLng);
        return distA - distB;
      }
      if (sortBy === 'relevance') {
        const scoreDiff =
          (topMatchScoreByItem.get(b.id) || 0) - (topMatchScoreByItem.get(a.id) || 0);
        if (scoreDiff !== 0) return scoreDiff;
      }
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    });
  }, [
    items,
    query,
    typeFilter,
    categoryFilter,
    statusFilter,
    dateRange,
    locationFilter,
    sortBy,
    topMatchScoreByItem,
    liveLocation?.lat,
    liveLocation?.lng,
  ]);

  const resetAll = () => {
    setQuery('');
    setTypeFilter('all');
    setCategoryFilter('all');
    setStatusFilter('all');
    setDateRange('all');
    setLocationFilter('');
    setSortBy('newest');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-slate-950 dark:text-white tracking-tight">
            {t.nav.browse}
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 mt-1">
            {t.common.originalTextNote}
          </p>
        </div>
        <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
          {filtered.length} / {items.length} reports
        </span>
      </div>

      {/* Search & Filter Panel */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3">
        <div className="flex flex-col sm:flex-row gap-2">
          <div className="flex-1 flex items-center gap-2">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={t.common.searchPlaceholder}
                aria-label={t.common.searchPlaceholder}
                className="w-full min-h-[42px] pl-9 pr-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100"
              />
            </div>
            <VoiceInputButton
              language={language}
              t={t}
              fieldLabel="Search items"
              onTranscript={(txt) => setQuery(txt)}
            />
          </div>

          <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
            {(['all', 'lost', 'found'] as const).map((tp) => (
              <button
                key={tp}
                type="button"
                onClick={() => setTypeFilter(tp)}
                className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                  typeFilter === tp
                    ? 'bg-white dark:bg-slate-800 text-slate-950 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {tp === 'all' ? t.common.all : tp === 'lost' ? t.common.lost : t.common.found}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2">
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
            value={dateRange}
            onChange={(e) => setDateRange(e.target.value as 'all' | '24h' | '7d' | '30d')}
            className="min-h-[40px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-800 dark:text-slate-100"
          >
            <option value="all">Date: Any time</option>
            <option value="24h">Last 24 hours</option>
            <option value="7d">Last 7 days</option>
            <option value="30d">Last 30 days</option>
          </select>

          <input
            type="text"
            value={locationFilter}
            onChange={(e) => setLocationFilter(e.target.value)}
            placeholder={t.common.filterByLocation}
            aria-label={t.common.filterByLocation}
            className="min-h-[40px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-800 dark:text-slate-100"
          />

          <select
            aria-label={t.common.sortBy}
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as 'newest' | 'relevance' | 'nearest')}
            className="min-h-[40px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-800 dark:text-slate-100"
          >
            <option value="newest">{t.common.sortNewest}</option>
            <option value="relevance">{t.common.sortRelevance}</option>
            {liveLocation?.lat != null && (
              <option value="nearest">Nearest to my live location</option>
            )}
          </select>
        </div>
      </div>

      {/* Results Grid or Empty State */}
      {filtered.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center space-y-3">
          <p className="text-base font-semibold text-slate-900 dark:text-white">
            {items.length === 0 ? 'No reports submitted yet' : 'No matching reports found'}
          </p>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            {items.length === 0
              ? 'Submitted lost and found items will appear here for the community.'
              : 'Try clearing some filters or searching a nearby landmark or town name.'}
          </p>
          {items.length > 0 && (
            <button
              type="button"
              onClick={resetAll}
              className="min-h-[40px] px-4 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 text-slate-800 dark:text-slate-200"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>{t.common.resetFilters}</span>
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {filtered.map((item) => {
            const distKm =
              liveLocation?.lat != null && liveLocation?.lng != null
                ? haversineDistanceKm(
                    liveLocation.lat,
                    liveLocation.lng,
                    item.publicLat,
                    item.publicLng
                  )
                : null;
            return (
              <article
                key={item.id}
                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 rounded-xl overflow-hidden flex flex-col justify-between transition-colors shadow-[0_1px_2px_rgba(15,23,42,0.03)]"
              >
                <div>
                  <ItemImage
                    src={item.imageUrl}
                    alt={item.title}
                    category={item.category}
                    className="w-full h-44"
                  />
                  <div className="p-4 space-y-2">
                    <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                      <span>
                        {item.type === 'lost' ? t.common.lost : t.common.found} · {t.categories[item.category]}
                      </span>
                      <span className="font-mono">{item.reportCode}</span>
                    </div>
                    <h2 className="text-base font-semibold text-slate-950 dark:text-white leading-snug">
                      {item.title}
                    </h2>
                    <p className="text-xs text-slate-600 dark:text-slate-300 line-clamp-2 leading-relaxed">
                      {item.description}
                    </p>
                  </div>
                </div>

                <div className="px-4 pb-4 pt-2 border-t border-slate-100 dark:border-slate-800/80 space-y-2.5">
                  <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                    <span className="inline-flex items-center gap-1 truncate">
                      <MapPin className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">
                        {item.locationName}
                        {distKm !== null ? ` · ${distKm.toFixed(1)} km` : ''}
                      </span>
                    </span>
                    <span className="tabular-nums shrink-0">{formatShortDate(item.eventDateTime)}</span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <StatusLabel status={item.status} t={t} />
                    <button
                      type="button"
                      onClick={() => onSelectItem(item.id)}
                      className="px-3.5 py-2 rounded-lg bg-slate-900 dark:bg-slate-800 hover:bg-blue-700 dark:hover:bg-blue-600 text-white text-xs font-semibold transition-colors whitespace-nowrap"
                    >
                      {t.common.viewDetails}
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};
