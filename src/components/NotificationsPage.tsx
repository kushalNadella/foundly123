import React from 'react';
import { Bell, CheckCheck } from 'lucide-react';
import { foundlyApi } from '../lib/api.ts';
import type { TranslationDictionary } from '../i18n/index.ts';
import type { AppNotification } from '../shared/types.ts';
import { formatShortDate } from './ItemVisuals.tsx';

interface NotificationsPageProps {
  notifications: AppNotification[];
  t: TranslationDictionary;
  onSelectItem: (itemId: string) => void;
  onRefresh: () => Promise<void>;
}

export const NotificationsPage: React.FC<NotificationsPageProps> = ({
  notifications,
  t,
  onSelectItem,
  onRefresh,
}) => {
  const handleMarkAll = async () => {
    await foundlyApi.markNotificationRead();
    await onRefresh();
  };

  const handleReadOne = async (n: AppNotification) => {
    if (!n.read) {
      await foundlyApi.markNotificationRead(n.id);
      await onRefresh();
    }
    if (n.itemId) {
      onSelectItem(n.itemId);
    }
  };

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-slate-950 dark:text-white">
            {t.notifications.title}
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            In-app local notification center (Email/SMS push requires external gateway config).
          </p>
        </div>
        {notifications.some((n) => !n.read) && (
          <button
            type="button"
            onClick={handleMarkAll}
            className="min-h-[40px] px-3.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold inline-flex items-center gap-1.5"
          >
            <CheckCheck className="w-4 h-4" />
            <span>{t.notifications.markAllRead}</span>
          </button>
        )}
      </div>

      {notifications.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-10 text-center text-sm text-slate-600 dark:text-slate-400">
          {t.notifications.empty}
        </div>
      ) : (
        <div className="space-y-3">
          {notifications.map((n) => (
            <button
              key={n.id}
              type="button"
              onClick={() => handleReadOne(n)}
              className={`w-full text-left p-4 rounded-xl border transition-colors flex items-start gap-3 ${
                n.read
                  ? 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 opacity-85'
                  : 'bg-blue-50/60 dark:bg-blue-950/30 border-blue-200 dark:border-blue-900'
              }`}
            >
              <Bell className="w-4 h-4 text-blue-700 dark:text-blue-400 shrink-0 mt-1" />
              <div className="flex-1 space-y-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-slate-950 dark:text-white">
                    {n.title}
                  </span>
                  <span className="text-xs font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                    {formatShortDate(n.createdAt)}
                  </span>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  {n.message}
                </p>
                {!n.read && (
                  <span className="inline-block text-[11px] font-semibold text-blue-700 dark:text-blue-400">
                    Unread
                  </span>
                )}
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
};
