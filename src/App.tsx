import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';
import { AssistantDrawer } from './components/AssistantDrawer.tsx';
import { AuthPage } from './components/AuthPage.tsx';
import { BrowsePage } from './components/BrowsePage.tsx';
import { CoordinatorDashboard } from './components/CoordinatorDashboard.tsx';
import { HelpPage } from './components/HelpPage.tsx';
import { IndiaMapView } from './components/IndiaMapView.tsx';
import { ItemDetailPage } from './components/ItemDetailPage.tsx';
import { MatchesPage } from './components/MatchesPage.tsx';
import { MyReportsPage } from './components/MyReportsPage.tsx';
import { Navbar, type NavRoute } from './components/Navbar.tsx';
import { NotificationsPage } from './components/NotificationsPage.tsx';
import { OverviewPage } from './components/OverviewPage.tsx';
import { ProfileRoleModal } from './components/ProfileRoleModal.tsx';
import { ReportFormPage } from './components/ReportFormPage.tsx';
import {
  getDictionary,
  getLanguageMeta,
  type LanguageCode,
} from './i18n/index.ts';
import {
  GUEST_USER,
  apiUrl,
  foundlyApi,
  isCloudBackendActive,
  setApiActor,
  setCloudAuthState,
} from './lib/api.ts';
import { auth, onAuthStateChanged } from './lib/firebase.ts';
import {
  ensureCloudUserProfile,
  subscribeCloudLive,
} from './lib/firestoreStore.ts';
import { useLiveLocation } from './lib/liveLocation.ts';
import type { User } from 'firebase/auth';
import type {
  AppNotification,
  AppSettings,
  AuditEvent,
  DemoUserProfile,
  MatchSuggestion,
  PickupArrangement,
  PublicLostFoundItem,
  VerificationClaim,
} from './shared/types.ts';

const THEME_STORAGE_KEY = 'foundly_theme';
const LANG_STORAGE_KEY = 'foundly_lang';

export default function App() {
  const [route, setRoute] = useState<NavRoute>('overview');
  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);

  const { liveLocation, startTracking, stopTracking, locateOnce } = useLiveLocation();

  // Light / Dark Mode respecting OS preference on first visit
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    try {
      const saved = localStorage.getItem(THEME_STORAGE_KEY);
      if (saved === 'light' || saved === 'dark') return saved;
      if (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) {
        return 'dark';
      }
    } catch {
      // ignore
    }
    return 'light';
  });

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // ignore
    }
  }, [theme]);

  // Language switcher
  const [language, setLanguage] = useState<LanguageCode>(() => {
    try {
      const saved = localStorage.getItem(LANG_STORAGE_KEY) as LanguageCode | null;
      if (saved) return saved;
    } catch {
      // ignore
    }
    return 'en';
  });

  const t = useMemo(() => getDictionary(language), [language]);
  const langMeta = useMemo(() => getLanguageMeta(language), [language]);

  useEffect(() => {
    document.documentElement.lang = language;
    document.documentElement.dir = langMeta.dir;
    try {
      localStorage.setItem(LANG_STORAGE_KEY, language);
    } catch {
      // ignore
    }
  }, [language, langMeta.dir]);

  // App state from backend
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [coordinatorExists, setCoordinatorExists] = useState(false);
  const [currentUser, setCurrentUser] = useState<DemoUserProfile>(GUEST_USER);
  const [aiConfigured, setAiConfigured] = useState(false);

  const [items, setItems] = useState<PublicLostFoundItem[]>([]);
  const [matches, setMatches] = useState<MatchSuggestion[]>([]);
  const [claims, setClaims] = useState<VerificationClaim[]>([]);
  const [pickups, setPickups] = useState<PickupArrangement[]>([]);
  const [auditEvents, setAuditEvents] = useState<AuditEvent[]>([]);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);

  const [roleModalOpen, setRoleModalOpen] = useState(false);
  const [assistantOpen, setAssistantOpen] = useState(false);
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [cloudIsCoordinator, setCloudIsCoordinator] = useState(false);
  const [cloudConnectedEmail, setCloudConnectedEmail] = useState<string | null>(null);

  const refreshAllData = useCallback(async () => {
    const [bootstrap, bundle, notifRes, health] = await Promise.all([
      foundlyApi.getSettings(),
      foundlyApi.getAllData(),
      foundlyApi.getNotifications(),
      foundlyApi.getHealth(),
    ]);
    setSettings(bootstrap.settings);
    setCoordinatorExists(Boolean(bootstrap.coordinatorExists));
    setItems(bundle.items);
    setMatches(bundle.matches);
    setClaims(bundle.claims);
    setPickups(bundle.pickups);
    setAuditEvents(bundle.auditEvents);
    setNotifications(notifRes.notifications);
    setAiConfigured(health.aiConfigured);
  }, []);

  // Auth Readiness Gate (Firebase Google Sign-In or Express Mobile/Email Session)
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      try {
        if (user) {
          const session = await ensureCloudUserProfile(user);
          setCloudAuthState(user, session);
          setFirebaseUser(user);
          setCloudIsCoordinator(session.isCoordinator);
          setCloudConnectedEmail(session.email || null);
          setCurrentUser(session.profile);
          setApiActor(session.profile);
          const bootstrap = await foundlyApi.getSettings();
          setSettings(bootstrap.settings);
          setCoordinatorExists(Boolean(bootstrap.coordinatorExists));
        } else {
          setCloudAuthState(null, null);
          setFirebaseUser(null);
          setCloudIsCoordinator(false);
          setCloudConnectedEmail(null);
          const [bootstrap, me] = await Promise.all([
            foundlyApi.getSettings(),
            foundlyApi.getMe().catch(() => ({ user: null, coordinatorExists: false })),
          ]);
          setSettings(bootstrap.settings);
          setCoordinatorExists(Boolean(bootstrap.coordinatorExists || me.coordinatorExists));
          if (me.user) {
            setCurrentUser(me.user);
            setApiActor(me.user);
          } else {
            setCurrentUser(GUEST_USER);
            setApiActor(GUEST_USER);
          }
        }
      } catch (err) {
        setLoadError(
          err instanceof Error ? err.message : 'Unable to initialize Foundly session.'
        );
      } finally {
        setAuthReady(true);
      }
    });
    return unsub;
  }, []);

  useEffect(() => {
    if (!authReady) return;
    let active = true;
    (async () => {
      setLoading(true);
      setLoadError(null);
      try {
        await refreshAllData();
      } catch (err) {
        if (active) {
          setLoadError(
            err instanceof Error ? err.message : 'Unable to connect to Foundly service.'
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    })();

    return () => {
      active = false;
    };
  }, [authReady, firebaseUser?.uid, refreshAllData]);

  // Real-time subscription: Firestore snapshots when signed into Cloud, SSE otherwise
  useEffect(() => {
    if (!authReady) return;
    if (firebaseUser && isCloudBackendActive()) {
      const unsubCloud = subscribeCloudLive(firebaseUser, cloudIsCoordinator, () => {
        refreshAllData().catch(() => {});
      });
      return unsubCloud;
    }
    const es = new EventSource(apiUrl('/api/events'));
    es.addEventListener('update', () => {
      refreshAllData().catch(() => {});
    });
    return () => {
      es.close();
    };
  }, [authReady, firebaseUser, cloudIsCoordinator, refreshAllData]);

  // Refresh user-scoped notifications/claims when active account changes
  useEffect(() => {
    if (authReady && !loading && settings && !firebaseUser) {
      refreshAllData().catch(() => {});
    }
  }, [currentUser.id, currentUser.role]);

  const handleSelectItem = (itemId: string) => {
    setSelectedItemId(itemId);
    setRoute('item_detail');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleNavigate = (nextRoute: NavRoute) => {
    setRoute(nextRoute);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const unreadCount = notifications.filter((n) => !n.read).length;

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 overflow-x-hidden">
      <Navbar
        productName={settings?.productName || 'Foundly'}
        activeRoute={route}
        onNavigate={handleNavigate}
        language={language}
        onLanguageChange={setLanguage}
        theme={theme}
        onToggleTheme={(next) =>
          setTheme((prev) => next ?? (prev === 'dark' ? 'light' : 'dark'))
        }
        currentUser={currentUser}
        onOpenRoleModal={() => setRoleModalOpen(true)}
        onOpenAssistant={() => setAssistantOpen(true)}
        unreadNotifications={unreadCount}
        t={t}
      />

      <main className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 py-6 sm:py-8">
        {loading ? (
          <div className="space-y-4">
            <div className="h-56 rounded-2xl bg-slate-200/70 dark:bg-slate-800/70 animate-pulse" />
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="h-48 rounded-xl bg-slate-200/70 dark:bg-slate-800/70 animate-pulse" />
              <div className="h-48 rounded-xl bg-slate-200/70 dark:bg-slate-800/70 animate-pulse" />
              <div className="h-48 rounded-xl bg-slate-200/70 dark:bg-slate-800/70 animate-pulse" />
            </div>
          </div>
        ) : loadError || !settings ? (
          <div className="max-w-lg mx-auto bg-white dark:bg-slate-900 border border-red-200 dark:border-red-900 rounded-2xl p-6 text-center space-y-4">
            <AlertTriangle className="w-8 h-8 text-red-600 mx-auto" />
            <h1 className="text-lg font-bold text-slate-950 dark:text-white">
              Service temporarily unavailable
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-300">
              {loadError || 'Unable to load Foundly configuration.'}
            </p>
            <button
              type="button"
              onClick={() => refreshAllData()}
              className="min-h-[42px] px-4 rounded-lg bg-blue-700 text-white text-sm font-semibold inline-flex items-center gap-2"
            >
              <RefreshCw className="w-4 h-4" />
              <span>{t.common.retry}</span>
            </button>
          </div>
        ) : (
          <>
            {route === 'overview' && (
              <OverviewPage
                settings={settings}
                currentUser={currentUser}
                liveLocation={liveLocation}
                onStartLiveTracking={startTracking}
                onStopLiveTracking={stopTracking}
                items={items}
                matches={matches}
                claims={claims}
                pickups={pickups}
                auditEvents={auditEvents}
                t={t}
                onNavigate={handleNavigate}
                onSelectItem={handleSelectItem}
              />
            )}

            {route === 'login' && (
              <AuthPage
                productName={settings.productName || 'Foundly'}
                coordinatorExists={coordinatorExists}
                onAuthenticated={async (user, coordExists) => {
                  setCurrentUser(user);
                  setApiActor(user);
                  setCoordinatorExists(coordExists);
                  setRoute('overview');
                  await refreshAllData();
                }}
                onBack={() => handleNavigate('overview')}
              />
            )}

            {route === 'browse' && (
              <BrowsePage
                items={items}
                matches={matches}
                liveLocation={liveLocation}
                language={language}
                t={t}
                onSelectItem={handleSelectItem}
              />
            )}

            {route === 'map' && (
              <div className="space-y-4">
                <div>
                  <h1 className="text-2xl sm:text-3xl font-bold text-slate-950 dark:text-white">
                    {t.map.title}
                  </h1>
                  <p className="text-sm text-slate-600 dark:text-slate-300 mt-1">
                    {t.map.subtitle}
                  </p>
                </div>
                <IndiaMapView
                  items={items}
                  settings={settings}
                  language={language}
                  t={t}
                  onSelectItem={handleSelectItem}
                  liveLocation={liveLocation}
                  onStartLiveTracking={startTracking}
                  onStopLiveTracking={stopTracking}
                />
              </div>
            )}

            {route === 'matches' && (
              <MatchesPage
                items={items}
                matches={matches}
                t={t}
                onSelectItem={handleSelectItem}
              />
            )}

            {route === 'my_reports' && (
              <MyReportsPage
                items={items}
                matches={matches}
                currentUser={currentUser}
                t={t}
                onSelectItem={handleSelectItem}
                onRefreshData={refreshAllData}
                onSwitchRoleToStudent={() => handleNavigate('login')}
              />
            )}

            {route === 'report_lost' && (
              <ReportFormPage
                mode="lost"
                settings={settings}
                currentUser={currentUser}
                liveLocation={liveLocation}
                onLocateOnce={locateOnce}
                language={language}
                t={t}
                onSwitchRoleToStudent={() => handleNavigate('login')}
                onSuccessNavigate={handleSelectItem}
                onRefreshData={refreshAllData}
              />
            )}

            {route === 'report_found' && (
              <ReportFormPage
                mode="found"
                settings={settings}
                currentUser={currentUser}
                liveLocation={liveLocation}
                onLocateOnce={locateOnce}
                language={language}
                t={t}
                onSwitchRoleToStudent={() => handleNavigate('login')}
                onSuccessNavigate={handleSelectItem}
                onRefreshData={refreshAllData}
              />
            )}

            {route === 'item_detail' && selectedItemId && (
              <ItemDetailPage
                itemId={selectedItemId}
                allItems={items}
                settings={settings}
                currentUser={currentUser}
                language={language}
                t={t}
                onBack={() => handleNavigate('browse')}
                onSwitchRoleToStudent={() => handleNavigate('login')}
                onRefreshData={refreshAllData}
                onOpenHelp={() => handleNavigate('help')}
              />
            )}

            {route === 'notifications' && (
              <NotificationsPage
                notifications={notifications}
                t={t}
                onSelectItem={handleSelectItem}
                onRefresh={refreshAllData}
              />
            )}

            {route === 'help' && <HelpPage settings={settings} t={t} />}

            {route === 'coordinator' && (
              <CoordinatorDashboard
                currentUser={currentUser}
                t={t}
                onSwitchToCoordinator={() =>
                  currentUser.role === 'visitor'
                    ? handleNavigate('login')
                    : setRoleModalOpen(true)
                }
                onRefreshPublicData={refreshAllData}
                onSelectItem={handleSelectItem}
              />
            )}
          </>
        )}
      </main>

      <footer className="border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 py-6 px-4 sm:px-6 text-xs text-slate-500 dark:text-slate-400">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-4 sm:pr-44 pb-12 sm:pb-0">
          <div>
            <strong className="text-slate-800 dark:text-slate-200">
              {settings?.productName || 'Foundly'}
            </strong>{' '}
            · {settings?.institutionName || 'Community & Campus Service'} · Retention:{' '}
            {settings?.retentionDays ?? 90} days
          </div>
          <div className="flex flex-wrap items-center gap-4">
            <button
              type="button"
              onClick={() => handleNavigate('help')}
              className="hover:text-slate-900 dark:hover:text-white"
            >
              {t.nav.help}
            </button>
            <button
              type="button"
              onClick={() => handleNavigate('map')}
              className="hover:text-slate-900 dark:hover:text-white"
            >
              {t.nav.map}
            </button>
            <button
              type="button"
              onClick={() =>
                currentUser.role === 'visitor'
                  ? handleNavigate('login')
                  : setRoleModalOpen(true)
              }
              className="hover:text-slate-900 dark:hover:text-white"
            >
              {currentUser.role === 'visitor' ? 'Sign In / Register' : t.nav.profileRole}
            </button>
            <span>Map data © OpenStreetMap contributors</span>
          </div>
        </div>
      </footer>

      <ProfileRoleModal
        open={roleModalOpen}
        onClose={() => setRoleModalOpen(false)}
        currentUser={currentUser}
        coordinatorExists={coordinatorExists}
        cloudConnectedEmail={cloudConnectedEmail}
        t={t}
        onOpenAuthPage={() => {
          setRoleModalOpen(false);
          handleNavigate('login');
        }}
        onSessionUpdated={async (user, coordExists) => {
          setCurrentUser(user);
          setApiActor(user);
          setCoordinatorExists(coordExists);
          await refreshAllData();
        }}
        onSignedOut={async () => {
          setCurrentUser(GUEST_USER);
          setApiActor(GUEST_USER);
          await refreshAllData();
        }}
      />

      <AssistantDrawer
        language={language}
        t={t}
        aiConfigured={aiConfigured}
        activeRoute={route}
        open={assistantOpen}
        onOpenChange={setAssistantOpen}
        onNavigate={handleNavigate}
      />
    </div>
  );
}
