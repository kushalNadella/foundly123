import React from 'react';
import {
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  Crosshair,
  LogIn,
  MapPin,
  Radio,
  Search,
  ShieldCheck,
} from 'lucide-react';
import type { TranslationDictionary } from '../i18n/index.ts';
import type { LiveLocationState } from '../lib/liveLocation.ts';
import { haversineDistanceKm } from '../lib/liveLocation.ts';
import type {
  AppSettings,
  AuditEvent,
  DemoUserProfile,
  MatchSuggestion,
  PickupArrangement,
  PublicLostFoundItem,
  VerificationClaim,
} from '../shared/types.ts';
import { BandLabel, ItemImage, StatusLabel, formatShortDate } from './ItemVisuals.tsx';
import type { NavRoute } from './Navbar.tsx';

interface OverviewPageProps {
  settings: AppSettings;
  currentUser: DemoUserProfile;
  liveLocation: LiveLocationState;
  onStartLiveTracking: () => void;
  onStopLiveTracking: () => void;
  items: PublicLostFoundItem[];
  matches: MatchSuggestion[];
  claims: VerificationClaim[];
  pickups: PickupArrangement[];
  auditEvents: AuditEvent[];
  t: TranslationDictionary;
  onNavigate: (route: NavRoute) => void;
  onSelectItem: (itemId: string) => void;
}

export const OverviewPage: React.FC<OverviewPageProps> = ({
  settings,
  currentUser,
  liveLocation,
  onStartLiveTracking,
  onStopLiveTracking,
  items,
  matches,
  claims,
  pickups,
  auditEvents,
  t,
  onNavigate,
  onSelectItem,
}) => {
  const activeCount = items.filter((i) => i.status !== 'returned' && i.status !== 'closed').length;
  const openMatches = matches.filter((m) => m.band !== 'low' && m.status !== 'rejected');
  const pendingClaims = claims.filter((c) => c.status === 'needs_coordinator_review');
  const upcomingPickups = pickups.filter((p) => p.status === 'scheduled');
  const returnedCount = items.filter((i) => i.status === 'returned').length;

  const itemById = new Map(items.map((i) => [i.id, i]));

  return (
    <div className="space-y-8">
      {/* Editorial Split Hero (2-column stretched alignment) */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <div className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 sm:p-8 flex flex-col justify-between gap-6 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
          <div className="space-y-4">
            <p className="text-xs font-semibold tracking-wide text-blue-700 dark:text-blue-400">
              {settings.institutionName || t.hero.kicker}
            </p>
            <h1
              style={{ textWrap: 'balance' }}
              className="text-3xl sm:text-4xl lg:text-[42px] font-bold tracking-tight text-slate-950 dark:text-white leading-[1.15]"
            >
              {t.hero.title}
            </h1>
            <p className="text-base text-slate-600 dark:text-slate-300 leading-relaxed max-w-2xl">
              {t.hero.subtitle}
            </p>
          </div>

          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => onNavigate('report_lost')}
                className="min-h-[44px] px-5 py-2.5 rounded-lg bg-blue-700 hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500 text-white text-sm font-semibold transition-colors whitespace-nowrap shrink-0"
              >
                {t.hero.ctaLost}
              </button>
              <button
                type="button"
                onClick={() => onNavigate('report_found')}
                className="min-h-[44px] px-5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-900 dark:text-slate-100 text-sm font-semibold transition-colors whitespace-nowrap shrink-0"
              >
                {t.hero.ctaFound}
              </button>
              <button
                type="button"
                onClick={() => onNavigate('browse')}
                className="min-h-[44px] px-4 py-2.5 rounded-lg text-sm font-medium text-blue-700 dark:text-blue-400 hover:underline inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <Search className="w-4 h-4" />
                <span>{t.hero.ctaBrowse}</span>
              </button>
              {currentUser.role === 'visitor' && (
                <button
                  type="button"
                  onClick={() => onNavigate('login')}
                  className="min-h-[44px] px-4 py-2.5 rounded-lg border border-blue-200 dark:border-blue-800 bg-blue-50/70 dark:bg-blue-950/40 text-sm font-semibold text-blue-800 dark:text-blue-200 hover:bg-blue-100 dark:hover:bg-blue-900/60 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                >
                  <LogIn className="w-4 h-4" />
                  <span>Sign In</span>
                </button>
              )}
            </div>

            <p className="text-xs text-slate-500 dark:text-slate-400 pt-3 border-t border-slate-100 dark:border-slate-800/80">
              Live GPS tracking · Voice dictation & read-aloud · 8-language translator · Photo-to-report auto-fill · Printable QR passes
            </p>
          </div>
        </div>

        <div className="lg:col-span-5 rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-900 relative min-h-[240px] shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
          <img
            src="/src/assets/images/hero_campus_desk_1796789857370.jpg"
            alt="Foundly help desk and community return point"
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover"
          />
          <div className="absolute inset-x-0 bottom-0 p-4 sm:p-5 bg-gradient-to-t from-slate-950/90 via-slate-950/55 to-transparent text-white">
            <p className="text-xs font-medium text-slate-200">
              {settings.pickupPoints[0]?.name}
            </p>
            <p className="text-sm font-semibold mt-0.5">
              {settings.pickupPoints[0]?.hours}
            </p>
          </div>
        </div>
      </section>

      {/* Live Location Strip */}
      <section
        aria-label="Live location tracker"
        className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4 shadow-[0_1px_2px_rgba(15,23,42,0.03)]"
      >
        <div className="flex items-start gap-3 min-w-0">
          <div
            className={`w-10 h-10 rounded-lg border flex items-center justify-center shrink-0 ${
              liveLocation.tracking && liveLocation.lat !== null
                ? 'bg-blue-50 dark:bg-blue-950/60 border-blue-300 dark:border-blue-800 text-blue-700 dark:text-blue-400'
                : 'bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800 text-slate-500'
            }`}
          >
            <Radio className="w-5 h-5" />
          </div>
          <div className="min-w-0 space-y-0.5">
            <div className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              {liveLocation.tracking ? 'Live Location Active' : 'Live Device Location'}
            </div>
            {liveLocation.lat !== null && liveLocation.lng !== null ? (
              <div className="text-sm font-semibold text-slate-950 dark:text-white truncate">
                {liveLocation.placeName || 'Current GPS Position'}
                {liveLocation.areaDetail ? ` · ${liveLocation.areaDetail}` : ''}
              </div>
            ) : (
              <div className="text-sm font-medium text-slate-800 dark:text-slate-200">
                {liveLocation.error ||
                  'Enable live GPS to see your position on the map, nearby items, and 1-tap report autofill.'}
              </div>
            )}
            {liveLocation.lat !== null && liveLocation.lng !== null && (
              <div className="text-xs font-mono text-slate-500 dark:text-slate-400">
                {liveLocation.lat.toFixed(4)}°N, {liveLocation.lng.toFixed(4)}°E
                {liveLocation.accuracyMeters ? ` · ±${liveLocation.accuracyMeters}m accuracy` : ''}
              </div>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {liveLocation.tracking ? (
            <>
              <button
                type="button"
                onClick={() => onNavigate('map')}
                className="min-h-[40px] px-3.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <MapPin className="w-3.5 h-3.5" />
                <span>Open Live Map</span>
              </button>
              <button
                type="button"
                onClick={onStopLiveTracking}
                className="min-h-[40px] px-3.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                Pause GPS
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={onStartLiveTracking}
              className="min-h-[40px] px-4 rounded-lg bg-slate-900 dark:bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
            >
              <Crosshair className="w-3.5 h-3.5" />
              <span>{liveLocation.loading ? 'Locating...' : 'Share Live Location'}</span>
            </button>
          )}
        </div>
      </section>

      {/* Full-width 4-column Summary Strip */}
      <section aria-label="Service overview metrics" className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: t.hero.statActive, value: activeCount, route: 'browse' as NavRoute },
          { label: t.hero.statMatches, value: openMatches.length, route: 'matches' as NavRoute },
          { label: t.hero.statReady, value: upcomingPickups.length, route: 'browse' as NavRoute },
          { label: t.hero.statReturned, value: returnedCount, route: 'browse' as NavRoute },
        ].map((stat) => (
          <button
            key={stat.label}
            type="button"
            onClick={() => onNavigate(stat.route)}
            className="text-left bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 sm:p-5 hover:border-blue-500 dark:hover:border-blue-500 transition-colors shadow-[0_1px_2px_rgba(15,23,42,0.03)]"
          >
            <div className="text-2xl sm:text-3xl font-bold font-mono tabular-nums text-slate-950 dark:text-white">
              {stat.value}
            </div>
            <div className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 mt-1">
              {stat.label}
            </div>
          </button>
        ))}
      </section>

      {/* Active Reports Grid or Clean Start Empty State */}
      <section className="space-y-4">
        <div className="flex items-center justify-between gap-4">
          <h2 className="text-xl font-bold text-slate-950 dark:text-white">
            Recent Active Reports
          </h2>
          {items.length > 0 && (
            <button
              type="button"
              onClick={() => onNavigate('browse')}
              className="text-sm font-medium text-blue-700 dark:text-blue-400 hover:underline inline-flex items-center gap-1 whitespace-nowrap"
            >
              <span>View all ({items.length})</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          )}
        </div>

        {items.length === 0 ? (
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-8 sm:p-10 text-center space-y-4">
            <h3 className="text-lg font-bold text-slate-950 dark:text-white">
              No lost or found reports yet
            </h3>
            <p className="text-sm text-slate-600 dark:text-slate-300 max-w-lg mx-auto">
              This workspace is fresh and ready. Sign in with your mobile number or email to submit the first lost or found report.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
              <button
                type="button"
                onClick={() => onNavigate('report_lost')}
                className="min-h-[42px] px-4 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs sm:text-sm font-semibold"
              >
                {t.hero.ctaLost}
              </button>
              <button
                type="button"
                onClick={() => onNavigate('report_found')}
                className="min-h-[42px] px-4 rounded-lg border border-slate-300 dark:border-slate-700 text-xs sm:text-sm font-semibold text-slate-800 dark:text-slate-100"
              >
                {t.hero.ctaFound}
              </button>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {items.slice(0, 6).map((item) => {
              const distKm =
                liveLocation.lat !== null && liveLocation.lng !== null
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
                  className="group bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 rounded-xl overflow-hidden flex flex-col justify-between transition-colors shadow-[0_1px_2px_rgba(15,23,42,0.03)]"
                >
                  <div>
                    <ItemImage
                      src={item.imageUrl}
                      alt={item.title}
                      category={item.category}
                      className="w-full h-44"
                    />
                    <div className="p-4 space-y-2.5">
                      <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                        <span>
                          {item.type === 'lost' ? t.common.lost : t.common.found} · {t.categories[item.category]}
                        </span>
                        <span className="font-mono">{item.reportCode}</span>
                      </div>
                      <h3 className="text-base font-semibold text-slate-950 dark:text-white leading-snug">
                        {item.title}
                      </h3>
                      <p className="text-xs text-slate-600 dark:text-slate-300 line-clamp-2 leading-relaxed">
                        {item.description}
                      </p>
                    </div>
                  </div>

                  <div className="px-4 pb-4 pt-2.5 border-t border-slate-100 dark:border-slate-800/80 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <StatusLabel status={item.status} t={t} />
                      <div className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1 mt-1.5 truncate">
                        <MapPin className="w-3 h-3 shrink-0" />
                        <span className="truncate">
                          {item.locationName}
                          {distKm !== null ? ` · ${distKm.toFixed(1)} km away` : ''}
                        </span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onSelectItem(item.id)}
                      className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-900 hover:text-white dark:hover:bg-blue-600 dark:hover:border-blue-600 transition-colors whitespace-nowrap shrink-0"
                    >
                      {t.common.viewDetails}
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Suggested Matches + Verification + Pickups + Timeline */}
      <section className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Suggested Matches */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-slate-950 dark:text-white">
              Suggested Matches
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('matches')}
              className="text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline"
            >
              {t.nav.matches}
            </button>
          </div>
          {openMatches.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              No active match suggestions right now.
            </p>
          ) : (
            <div className="space-y-3">
              {openMatches.slice(0, 3).map((m) => {
                const lost = itemById.get(m.lostItemId);
                const found = itemById.get(m.foundItemId);
                if (!lost || !found) return null;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => onNavigate('matches')}
                    className="w-full text-left p-3 rounded-lg border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/60 space-y-2 transition-colors"
                  >
                    <BandLabel band={m.band} score={m.score} t={t} />
                    <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                      {lost.title} ↔ {found.title}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      {m.reasons.slice(0, 2).join(' · ')}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Verification & Pickups */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
          <h2 className="text-base font-bold text-slate-950 dark:text-white">
            Verification & Upcoming Pickups
          </h2>

          <div className="space-y-2.5">
            {pendingClaims.map((claim) => {
              const item = itemById.get(claim.itemId);
              return (
                <button
                  key={claim.id}
                  type="button"
                  onClick={() => item && onSelectItem(item.id)}
                  className="w-full text-left p-3 rounded-lg border border-amber-200 dark:border-amber-900/70 bg-amber-50/60 dark:bg-amber-950/30 space-y-1"
                >
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-900 dark:text-amber-200">
                    <ShieldCheck className="w-3.5 h-3.5" />
                    <span>{t.verification.needsReview}</span>
                  </div>
                  <div className="text-xs font-medium text-slate-900 dark:text-white">
                    {item?.title || claim.itemId}
                  </div>
                </button>
              );
            })}

            {upcomingPickups.map((pickup) => {
              const item = itemById.get(pickup.itemId);
              return (
                <button
                  key={pickup.id}
                  type="button"
                  onClick={() => item && onSelectItem(item.id)}
                  className="w-full text-left p-3 rounded-lg border border-sky-200 dark:border-sky-900/70 bg-sky-50/60 dark:bg-sky-950/30 space-y-1"
                >
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-sky-900 dark:text-sky-200">
                    <CalendarClock className="w-3.5 h-3.5" />
                    <span>{t.status.ready_for_pickup}</span>
                  </div>
                  <div className="text-xs font-medium text-slate-900 dark:text-white">
                    {item?.title || pickup.itemId}
                  </div>
                  <div className="text-xs text-slate-600 dark:text-slate-400">
                    {pickup.pickupPointName} · {pickup.scheduledDate} · {pickup.windowLabel}
                  </div>
                </button>
              );
            })}

            {pendingClaims.length === 0 && upcomingPickups.length === 0 && (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                No pending verifications or pickups right now.
              </p>
            )}
          </div>
        </div>

        {/* Recent Status Changes */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
          <h2 className="text-base font-bold text-slate-950 dark:text-white">
            Recent Status Changes
          </h2>
          {auditEvents.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              No recent activity recorded yet.
            </p>
          ) : (
            <div className="space-y-3">
              {auditEvents.slice(0, 5).map((ev) => (
                <div
                  key={ev.id}
                  className="flex items-start gap-2.5 text-xs pb-2.5 border-b border-slate-100 dark:border-slate-800 last:border-0 last:pb-0"
                >
                  <CheckCircle2 className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                  <div className="space-y-0.5">
                    <p className="text-slate-800 dark:text-slate-200 leading-snug">{ev.summary}</p>
                    <p className="text-slate-500 dark:text-slate-400 tabular-nums">
                      {ev.actorName} · {formatShortDate(ev.createdAt)}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>
    </div>
  );
};
