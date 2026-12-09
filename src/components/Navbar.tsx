import React, { useState } from 'react';
import {
  Bell,
  FilePlus2,
  HelpCircle,
  Languages,
  Menu,
  Mic,
  Moon,
  Shield,
  Sun,
  UserCheck,
  X,
} from 'lucide-react';
import { LANGUAGES, type LanguageCode, type TranslationDictionary } from '../i18n/index.ts';
import type { DemoUserProfile } from '../shared/types.ts';

export type NavRoute =
  | 'overview'
  | 'browse'
  | 'map'
  | 'matches'
  | 'my_reports'
  | 'report_lost'
  | 'report_found'
  | 'report_item'
  | 'notifications'
  | 'help'
  | 'coordinator'
  | 'item_detail'
  | 'login';

interface NavbarProps {
  productName: string;
  activeRoute: NavRoute;
  onNavigate: (route: NavRoute) => void;
  language: LanguageCode;
  onLanguageChange: (lang: LanguageCode) => void;
  theme: 'light' | 'dark';
  onToggleTheme: (next?: 'light' | 'dark') => void;
  currentUser: DemoUserProfile;
  onOpenRoleModal: () => void;
  onOpenAssistant: () => void;
  unreadNotifications: number;
  t: TranslationDictionary;
}

export const Navbar: React.FC<NavbarProps> = ({
  productName,
  activeRoute,
  onNavigate,
  language,
  onLanguageChange,
  theme,
  onToggleTheme,
  currentUser,
  onOpenRoleModal,
  onOpenAssistant,
  unreadNotifications,
  t,
}) => {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const primaryNav: Array<{ route: NavRoute; label: string }> = [
    { route: 'overview', label: t.nav.overview },
    { route: 'browse', label: t.nav.browse },
    { route: 'map', label: t.nav.map },
    { route: 'matches', label: t.nav.matches },
    { route: 'my_reports', label: t.nav.myReports },
  ];

  const handleMobileNav = (route: NavRoute) => {
    setMobileMenuOpen(false);
    onNavigate(route);
  };

  return (
    <>
      {/* Strict 3-Zone Top Bar Contract (single row, compact sticky height on mobile) */}
      <header className="sticky top-0 z-40 bg-white/95 dark:bg-slate-950/95 backdrop-blur border-b border-slate-200 dark:border-slate-800 transition-colors">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-14 md:h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Single-element brand wordmark */}
          <button
            type="button"
            onClick={() => onNavigate('overview')}
            className="text-xl font-bold tracking-tight text-slate-900 dark:text-white font-display whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 rounded"
          >
            {productName}
          </button>

          {/* Zone 2: 5 concise single-line nav links on desktop */}
          <nav
            aria-label="Primary navigation"
            className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600 dark:text-slate-300"
          >
            {primaryNav.map((item) => {
              const isActive = activeRoute === item.route;
              return (
                <button
                  key={item.route}
                  type="button"
                  onClick={() => onNavigate(item.route)}
                  aria-current={isActive ? 'page' : undefined}
                  className={`py-1.5 border-b-2 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 ${
                    isActive
                      ? 'border-blue-700 text-slate-950 dark:border-blue-400 dark:text-white font-semibold'
                      : 'border-transparent hover:text-slate-900 dark:hover:text-white hover:border-slate-300 dark:hover:border-slate-700'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: 1 primary CTA on desktop; compact primary CTA + menu button on mobile */}
          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => onNavigate('report_lost')}
              className="px-3.5 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500 text-white text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
            >
              {t.nav.reportItem}
            </button>
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-expanded={mobileMenuOpen}
              aria-label={t.nav.menu}
              className="md:hidden inline-flex items-center justify-center min-h-[40px] min-w-[40px] rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>
      </header>

      {/* Non-sticky Workspace Utility Bar on tablet/desktop */}
      <div className="hidden md:block bg-slate-100/80 dark:bg-slate-900/90 border-b border-slate-200 dark:border-slate-800 transition-colors">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-2 flex flex-wrap items-center justify-between gap-4 text-xs">
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={() => onNavigate('report_lost')}
              className={`inline-flex items-center gap-1.5 font-medium whitespace-nowrap shrink-0 transition-colors ${
                activeRoute === 'report_lost'
                  ? 'text-blue-700 dark:text-blue-400'
                  : 'text-slate-700 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white'
              }`}
            >
              <FilePlus2 className="w-3.5 h-3.5" />
              <span>{t.nav.reportLost}</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('report_found')}
              className={`inline-flex items-center gap-1.5 font-medium whitespace-nowrap shrink-0 transition-colors ${
                activeRoute === 'report_found'
                  ? 'text-blue-700 dark:text-blue-400'
                  : 'text-slate-700 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white'
              }`}
            >
              <FilePlus2 className="w-3.5 h-3.5" />
              <span>{t.nav.reportFound}</span>
            </button>
            <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">
              |
            </span>
            <button
              type="button"
              onClick={() => onNavigate('coordinator')}
              className={`inline-flex items-center gap-1.5 font-medium whitespace-nowrap shrink-0 transition-colors ${
                activeRoute === 'coordinator'
                  ? 'text-blue-700 dark:text-blue-400 font-semibold'
                  : 'text-slate-700 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white'
              }`}
            >
              <Shield className="w-3.5 h-3.5" />
              <span>{t.nav.coordinator}</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('help')}
              className={`inline-flex items-center gap-1.5 font-medium whitespace-nowrap shrink-0 transition-colors ${
                activeRoute === 'help'
                  ? 'text-blue-700 dark:text-blue-400'
                  : 'text-slate-700 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white'
              }`}
            >
              <HelpCircle className="w-3.5 h-3.5" />
              <span>{t.nav.help}</span>
            </button>
          </div>

          <div className="flex items-center gap-2.5 flex-wrap">
            <button
              type="button"
              onClick={onOpenAssistant}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 hover:border-blue-400 transition-colors font-medium whitespace-nowrap shrink-0"
            >
              <Mic className="w-3.5 h-3.5 text-blue-700 dark:text-blue-400" />
              <span>Voice Assistant</span>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('notifications')}
              aria-label={`${t.nav.notifications} (${unreadNotifications})`}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border transition-colors whitespace-nowrap shrink-0 ${
                activeRoute === 'notifications'
                  ? 'bg-white dark:bg-slate-800 border-blue-600 text-blue-700 dark:text-blue-300'
                  : 'bg-white dark:bg-slate-950 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              <Bell className="w-3.5 h-3.5" />
              <span>{t.nav.notifications}</span>
              <span className="font-mono tabular-nums font-semibold text-blue-700 dark:text-blue-400">
                {unreadNotifications}
              </span>
            </button>

            {/* Translator Switcher */}
            <div className="inline-flex items-center rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-0.5 focus-within:ring-2 focus-within:ring-blue-600">
              <Languages className="w-3.5 h-3.5 text-blue-700 dark:text-blue-400 mr-1.5 shrink-0" aria-hidden="true" />
              <label className="sr-only" htmlFor="desktop-lang-select">
                Translate interface language
              </label>
              <select
                id="desktop-lang-select"
                value={language}
                onChange={(e) => onLanguageChange(e.target.value as LanguageCode)}
                aria-label="Translate interface language"
                className="py-1 bg-transparent text-slate-800 dark:text-slate-100 font-medium focus:outline-none cursor-pointer"
              >
                {LANGUAGES.map((lang) => (
                  <option
                    key={lang.code}
                    value={lang.code}
                    className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                  >
                    {lang.nativeLabel} ({lang.englishLabel})
                  </option>
                ))}
              </select>
            </div>

            {/* Tactile Light / Dark Segmented Theme Switch */}
            <div
              role="group"
              aria-label="Color theme"
              className="inline-flex items-center p-0.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-200/70 dark:bg-slate-950"
            >
              <button
                type="button"
                data-testid={theme === 'dark' ? 'theme-toggle' : undefined}
                onClick={() => onToggleTheme('light')}
                aria-pressed={theme === 'light'}
                aria-label={t.common.lightMode}
                className={`inline-flex items-center gap-1 px-2 py-1 rounded text-xs font-medium transition-colors whitespace-nowrap ${
                  theme === 'light'
                    ? 'bg-white text-slate-950 shadow-sm'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Sun className="w-3.5 h-3.5" />
                <span>{t.common.lightMode}</span>
              </button>
              <button
                type="button"
                data-testid={theme === 'light' ? 'theme-toggle' : undefined}
                onClick={() => onToggleTheme('dark')}
                aria-pressed={theme === 'dark'}
                aria-label={t.common.darkMode}
                className={`inline-flex items-center gap-1 px-2 py-1 rounded text-xs font-medium transition-colors whitespace-nowrap ${
                  theme === 'dark'
                    ? 'bg-slate-800 text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Moon className="w-3.5 h-3.5" />
                <span>{t.common.darkMode}</span>
              </button>
            </div>

            <button
              type="button"
              onClick={currentUser.role === 'visitor' ? () => onNavigate('login') : onOpenRoleModal}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 font-medium whitespace-nowrap shrink-0"
            >
              <UserCheck className="w-3.5 h-3.5 text-blue-700 dark:text-blue-400" />
              <span>{currentUser.role === 'visitor' ? 'Sign In / Register' : currentUser.name}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Accessible Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="md:hidden fixed inset-x-0 top-14 bottom-0 z-50 bg-white dark:bg-slate-950 overflow-y-auto border-t border-slate-200 dark:border-slate-800 p-4 space-y-5">
          <nav aria-label="Mobile navigation" className="grid grid-cols-1 gap-1.5">
            {(
              [
                ['overview', t.nav.overview],
                ['browse', t.nav.browse],
                ['report_lost', t.nav.reportLost],
                ['report_found', t.nav.reportFound],
                ['my_reports', t.nav.myReports],
                ['matches', t.nav.matches],
                ['map', t.nav.map],
                ['notifications', `${t.nav.notifications} (${unreadNotifications})`],
                ['coordinator', t.nav.coordinator],
                ['help', t.nav.help],
              ] as Array<[NavRoute, string]>
            ).map(([route, label]) => (
              <button
                key={route}
                type="button"
                onClick={() => handleMobileNav(route)}
                className={`w-full text-left px-4 min-h-[44px] rounded-lg text-sm font-medium transition-colors ${
                  activeRoute === route
                    ? 'bg-blue-50 dark:bg-blue-950/60 text-blue-800 dark:text-blue-200 font-semibold'
                    : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-900'
                }`}
              >
                {label}
              </button>
            ))}
          </nav>

          <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
            <div>
              <label
                htmlFor="mobile-lang-select"
                className="flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
              >
                <Languages className="w-3.5 h-3.5 text-blue-700 dark:text-blue-400" />
                <span>Translator / Language</span>
              </label>
              <select
                id="mobile-lang-select"
                value={language}
                onChange={(e) => onLanguageChange(e.target.value as LanguageCode)}
                className="w-full min-h-[44px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-slate-900 dark:text-slate-100"
              >
                {LANGUAGES.map((lang) => (
                  <option key={lang.code} value={lang.code}>
                    {lang.nativeLabel} ({lang.englishLabel})
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => onToggleTheme()}
                className="min-h-[44px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 flex items-center justify-center gap-2 text-sm font-medium text-slate-800 dark:text-slate-100"
              >
                {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
                <span>{theme === 'dark' ? t.common.lightMode : t.common.darkMode}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  if (currentUser.role === 'visitor') {
                    onNavigate('login');
                  } else {
                    onOpenRoleModal();
                  }
                }}
                className="min-h-[44px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 flex items-center justify-center gap-2 text-sm font-medium text-slate-800 dark:text-slate-100"
              >
                <UserCheck className="w-4 h-4 text-blue-700 dark:text-blue-400" />
                <span className="truncate">
                  {currentUser.role === 'visitor' ? 'Sign In' : currentUser.name}
                </span>
              </button>
            </div>

            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                onOpenAssistant();
              }}
              className="w-full min-h-[44px] px-3 rounded-lg bg-slate-900 dark:bg-blue-600 text-white flex items-center justify-center gap-2 text-sm font-semibold"
            >
              <Mic className="w-4 h-4" />
              <span>Open Voice Assistant</span>
            </button>
          </div>
        </div>
      )}
    </>
  );
};
