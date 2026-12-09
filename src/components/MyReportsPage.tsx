import React, { useState } from 'react';
import { Edit3, XCircle } from 'lucide-react';
import { foundlyApi } from '../lib/api.ts';
import type { TranslationDictionary } from '../i18n/index.ts';
import type {
  DemoUserProfile,
  MatchSuggestion,
  PublicLostFoundItem,
} from '../shared/types.ts';
import { BandLabel, StatusLabel, formatShortDate } from './ItemVisuals.tsx';

interface MyReportsPageProps {
  items: PublicLostFoundItem[];
  matches: MatchSuggestion[];
  currentUser: DemoUserProfile;
  t: TranslationDictionary;
  onSelectItem: (itemId: string) => void;
  onRefreshData: () => Promise<void>;
  onSwitchRoleToStudent: () => void;
}

export const MyReportsPage: React.FC<MyReportsPageProps> = ({
  items,
  matches,
  currentUser,
  t,
  onSelectItem,
  onRefreshData,
  onSwitchRoleToStudent,
}) => {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [saving, setSaving] = useState(false);

  const myItems = items.filter((i) => i.reporterId === currentUser.id);

  const startEdit = (item: PublicLostFoundItem) => {
    setEditingId(item.id);
    setEditTitle(item.title);
    setEditDesc(item.description);
  };

  const handleSave = async (id: string) => {
    setSaving(true);
    try {
      await foundlyApi.updateReport(id, { title: editTitle, description: editDesc });
      setEditingId(null);
      await onRefreshData();
    } finally {
      setSaving(false);
    }
  };

  const handleWithdraw = async (id: string) => {
    await foundlyApi.updateReport(id, { status: 'closed' });
    await onRefreshData();
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold text-slate-950 dark:text-white tracking-tight">
          {t.nav.myReports}
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-300 mt-1">
          Signed in as <strong>{currentUser.name}</strong> ({t.roles[currentUser.role]}).
        </p>
      </div>

      {currentUser.role === 'visitor' ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-8 text-center space-y-4">
          <p className="text-sm text-slate-600 dark:text-slate-300">
            Sign in with your mobile number, email, or Google account to view, edit, or withdraw your personal reports.
          </p>
          <button
            type="button"
            onClick={onSwitchRoleToStudent}
            className="min-h-[44px] px-5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold"
          >
            Sign In / Create Account
          </button>
        </div>
      ) : myItems.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-8 text-center text-sm text-slate-600 dark:text-slate-400">
          You have not submitted any reports under this profile yet.
        </div>
      ) : (
        <div className="space-y-4">
          {myItems.map((item) => {
            const linkedMatches = matches.filter(
              (m) => m.lostItemId === item.id || m.foundItemId === item.id
            );
            const isEditing = editingId === item.id;

            return (
              <div
                key={item.id}
                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="text-xs font-mono text-slate-500 dark:text-slate-400">
                      {item.reportCode} · {item.type.toUpperCase()} · {formatShortDate(item.createdAt)}
                    </div>
                    {isEditing ? (
                      <div className="space-y-2 mt-2">
                        <input
                          type="text"
                          value={editTitle}
                          onChange={(e) => setEditTitle(e.target.value)}
                          className="w-full min-h-[40px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm"
                        />
                        <textarea
                          rows={2}
                          value={editDesc}
                          onChange={(e) => setEditDesc(e.target.value)}
                          className="w-full p-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm"
                        />
                        <div className="flex gap-2">
                          <button
                            type="button"
                            disabled={saving}
                            onClick={() => handleSave(item.id)}
                            className="px-3.5 py-1.5 rounded-lg bg-blue-700 text-white text-xs font-semibold"
                          >
                            {t.common.save}
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingId(null)}
                            className="px-3.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs"
                          >
                            {t.common.cancel}
                          </button>
                        </div>
                      </div>
                    ) : (
                      <>
                        <h2 className="text-lg font-bold text-slate-950 dark:text-white mt-1">
                          {item.title}
                        </h2>
                        <p className="text-xs text-slate-600 dark:text-slate-300 mt-1">
                          {item.description}
                        </p>
                      </>
                    )}
                  </div>
                  <StatusLabel status={item.status} t={t} />
                </div>

                {linkedMatches.length > 0 && (
                  <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-2">
                    <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Match suggestions ({linkedMatches.length})
                    </span>
                    <div className="flex flex-wrap gap-2">
                      {linkedMatches.map((m) => (
                        <BandLabel key={m.id} band={m.band} score={m.score} t={t} />
                      ))}
                    </div>
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={() => onSelectItem(item.id)}
                    className="px-3.5 py-2 rounded-lg bg-slate-900 dark:bg-slate-800 text-white text-xs font-semibold"
                  >
                    {t.common.viewDetails}
                  </button>
                  {item.status !== 'closed' && item.status !== 'returned' && (
                    <>
                      <button
                        type="button"
                        onClick={() => startEdit(item)}
                        className="px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium inline-flex items-center gap-1"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        <span>Edit</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleWithdraw(item.id)}
                        className="px-3.5 py-2 rounded-lg border border-red-200 dark:border-red-900 text-red-700 dark:text-red-300 text-xs font-medium inline-flex items-center gap-1"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        <span>Withdraw report</span>
                      </button>
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
