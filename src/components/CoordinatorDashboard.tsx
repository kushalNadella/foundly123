import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Flag,
  Lock,
  RotateCcw,
  Shield,
} from 'lucide-react';
import { foundlyApi } from '../lib/api.ts';
import type { TranslationDictionary } from '../i18n/index.ts';
import type {
  AppSettings,
  AuditEvent,
  DemoUserProfile,
  ItemStatus,
  LostFoundItemRecord,
  MatchSuggestion,
  PickupArrangement,
  VerificationClaim,
} from '../shared/types.ts';
import { BandLabel, StatusLabel, formatShortDate } from './ItemVisuals.tsx';

interface CoordinatorDashboardProps {
  currentUser: DemoUserProfile;
  t: TranslationDictionary;
  onSwitchToCoordinator: () => void;
  onRefreshPublicData: () => Promise<void>;
  onSelectItem: (itemId: string) => void;
}

type CoordTab = 'queue' | 'matches' | 'pickups' | 'settings' | 'audit';

export const CoordinatorDashboard: React.FC<CoordinatorDashboardProps> = ({
  currentUser,
  t,
  onSwitchToCoordinator,
  onRefreshPublicData,
  onSelectItem,
}) => {
  const [tab, setTab] = useState<CoordTab>('queue');
  const [loading, setLoading] = useState(true);
  const [forbiddenMessage, setForbiddenMessage] = useState<string | null>(null);
  const [data, setData] = useState<{
    items: LostFoundItemRecord[];
    matches: MatchSuggestion[];
    claims: VerificationClaim[];
    pickups: PickupArrangement[];
    auditEvents: AuditEvent[];
    settings: AppSettings;
  } | null>(null);

  const [queueSearch, setQueueSearch] = useState('');
  const [queueStatus, setQueueStatus] = useState<'all' | ItemStatus>('all');
  const [noteDrafts, setNoteDrafts] = useState<Record<string, string>>({});
  const [followUpPrompts, setFollowUpPrompts] = useState<Record<string, string>>({});

  // Pickup scheduling state
  const [pickupPointId, setPickupPointId] = useState('pickup_union_desk');
  const [pickupDate, setPickupDate] = useState('2026-12-09');
  const [pickupWindow, setPickupWindow] = useState('2:00 PM – 5:00 PM');

  // Confirmation modal state
  const [confirmModal, setConfirmModal] = useState<{
    title: string;
    body: string;
    onConfirm: () => Promise<void>;
  } | null>(null);

  // Settings form state
  const [productNameInput, setProductNameInput] = useState('Foundly');
  const [institutionInput, setInstitutionInput] = useState('');
  const [centerLatInput, setCenterLatInput] = useState('');
  const [centerLngInput, setCenterLngInput] = useState('');
  const [retentionInput, setRetentionInput] = useState('90');
  const [settingsSavedMsg, setSettingsSavedMsg] = useState<string | null>(null);

  const loadCoordinator = async () => {
    setLoading(true);
    setForbiddenMessage(null);
    try {
      const res = await foundlyApi.getCoordinatorOverview();
      setData(res);
      setProductNameInput(res.settings.productName);
      setInstitutionInput(res.settings.institutionName);
      setCenterLatInput(String(res.settings.campusCenterLat));
      setCenterLngInput(String(res.settings.campusCenterLng));
      setRetentionInput(String(res.settings.retentionDays));
      if (res.settings.pickupPoints[0]) {
        setPickupPointId(res.settings.pickupPoints[0].id);
      }
    } catch (err) {
      setData(null);
      setForbiddenMessage(
        err instanceof Error ? err.message : 'Coordinator authorization required.'
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadCoordinator();
  }, [currentUser.role, currentUser.id]);

  const filteredQueue = useMemo(() => {
    if (!data) return [];
    const q = queueSearch.trim().toLowerCase();
    return data.items.filter((item) => {
      if (queueStatus !== 'all' && item.status !== queueStatus) return false;
      if (q) {
        const hay = `${item.reportCode} ${item.title} ${item.locationName} ${item.reporterName}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [data, queueSearch, queueStatus]);

  if (loading) {
    return (
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-8 text-sm text-slate-600 dark:text-slate-300">
        {t.common.loading}
      </div>
    );
  }

  if (forbiddenMessage || !data) {
    return (
      <div className="max-w-2xl mx-auto bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-8 space-y-4 text-center">
        <div className="mx-auto w-12 h-12 rounded-xl bg-amber-50 dark:bg-amber-950/60 border border-amber-200 dark:border-amber-800 flex items-center justify-center text-amber-700 dark:text-amber-300">
          <Lock className="w-6 h-6" />
        </div>
        <h1 className="text-xl font-bold text-slate-950 dark:text-white">
          {t.coordinator.accessDeniedTitle}
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
          {forbiddenMessage || t.coordinator.accessDeniedBody}
        </p>
        <button
          type="button"
          onClick={onSwitchToCoordinator}
          className="min-h-[44px] px-5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold"
        >
          {t.coordinator.switchToCoordinator}
        </button>
      </div>
    );
  }

  const itemById = new Map(data.items.map((i) => [i.id, i]));
  const openLostCount = data.items.filter(
    (i) => i.type === 'lost' && i.status !== 'returned' && i.status !== 'closed'
  ).length;
  const foundCount = data.items.filter(
    (i) => i.type === 'found' && i.status !== 'returned' && i.status !== 'closed'
  ).length;
  const possibleMatchesCount = data.matches.filter(
    (m) => m.band !== 'low' && m.status !== 'rejected'
  ).length;
  const pendingVerifyCount = data.claims.filter(
    (c) => c.status === 'needs_coordinator_review'
  ).length;
  const readyPickupCount = data.items.filter((i) => i.status === 'ready_for_pickup').length;

  const runConfirmed = (title: string, body: string, action: () => Promise<unknown>) => {
    setConfirmModal({
      title,
      body,
      onConfirm: async () => {
        await action();
        setConfirmModal(null);
        await loadCoordinator();
        await onRefreshPublicData();
      },
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-slate-950 dark:text-white flex items-center gap-2">
            <Shield className="w-6 h-6 text-blue-700 dark:text-blue-400" />
            <span>{t.coordinator.title}</span>
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-300 mt-1">
            {t.coordinator.subtitle}
          </p>
        </div>

        <button
          type="button"
          onClick={() => void loadCoordinator()}
          className="min-h-[40px] px-3.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          <span>{t.coordinator.resetDemoData}</span>
        </button>
      </div>

      {/* 5 Summary Counters */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        {[
          [t.coordinator.openLostCount, openLostCount],
          [t.coordinator.foundCount, foundCount],
          [t.coordinator.possibleMatchesCount, possibleMatchesCount],
          [t.coordinator.pendingVerifyCount, pendingVerifyCount],
          [t.coordinator.readyPickupCount, readyPickupCount],
        ].map(([label, val]) => (
          <div
            key={String(label)}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4"
          >
            <div className="text-2xl font-bold font-mono tabular-nums text-slate-950 dark:text-white">
              {val}
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">{label}</div>
          </div>
        ))}
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-1.5 p-1 rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
        {(
          [
            ['queue', t.coordinator.tabQueue],
            ['matches', t.coordinator.tabMatches],
            ['pickups', t.coordinator.tabPickups],
            ['settings', t.coordinator.tabSettings],
            ['audit', t.coordinator.tabAudit],
          ] as Array<[CoordTab, string]>
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
              tab === key
                ? 'bg-blue-700 text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* TAB 1: Report Queue */}
      {tab === 'queue' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              value={queueSearch}
              onChange={(e) => setQueueSearch(e.target.value)}
              placeholder="Search queue by report code, title, location, or reporter..."
              className="flex-1 min-h-[40px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
            />
            <select
              value={queueStatus}
              onChange={(e) => setQueueStatus(e.target.value as 'all' | ItemStatus)}
              className="min-h-[40px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
            >
              <option value="all">All statuses</option>
              {Object.entries(t.status).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-3">
            {filteredQueue.map((item) => (
              <div
                key={item.id}
                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="text-xs font-mono text-slate-500 dark:text-slate-400">
                      {item.reportCode} · {item.type.toUpperCase()} · {item.reporterName}
                      {item.flagged ? ' · FLAGGED' : ''}
                    </div>
                    <h2 className="text-base font-bold text-slate-950 dark:text-white mt-0.5">
                      {item.title}
                    </h2>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      {item.locationName} · {formatShortDate(item.eventDateTime)}
                    </div>
                  </div>
                  <StatusLabel status={item.status} t={t} />
                </div>

                {item.privateDetails && (
                  <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs text-slate-700 dark:text-slate-300">
                    <strong>Private distinguishing details (coordinator view):</strong>{' '}
                    {item.privateDetails}
                  </div>
                )}

                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    value={noteDrafts[item.id] ?? item.coordinatorNotes ?? ''}
                    onChange={(e) =>
                      setNoteDrafts((prev) => ({ ...prev, [item.id]: e.target.value }))
                    }
                    placeholder="Private coordinator note..."
                    className="flex-1 min-h-[38px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs"
                  />
                  <button
                    type="button"
                    onClick={async () => {
                      await foundlyApi.coordinatorItemAction(item.id, {
                        coordinatorNotes: noteDrafts[item.id] ?? item.coordinatorNotes ?? '',
                      });
                      await loadCoordinator();
                    }}
                    className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium whitespace-nowrap"
                  >
                    Save note
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => onSelectItem(item.id)}
                    className="px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-slate-800 text-white text-xs font-medium"
                  >
                    Open detail
                  </button>
                  {item.type === 'found' && (
                    <button
                      type="button"
                      onClick={() =>
                        runConfirmed(
                          'Update custody to Campus Office',
                          `Confirm ${item.reportCode} is now stored at the Campus Office desk?`,
                          () =>
                            foundlyApi.coordinatorItemAction(item.id, {
                              custodyStatus: 'campus_office',
                            })
                        )
                      }
                      className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium"
                    >
                      Mark in campus office
                    </button>
                  )}
                  {item.status !== 'returned' && (
                    <button
                      type="button"
                      onClick={() =>
                        runConfirmed(
                          t.coordinator.markReturned,
                          `Confirm ${item.reportCode} (${item.title}) has been safely returned to its owner?`,
                          () =>
                            foundlyApi.coordinatorItemAction(item.id, {
                              status: 'returned',
                            })
                        )
                      }
                      className="px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold inline-flex items-center gap-1"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>{t.coordinator.markReturned}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() =>
                      runConfirmed(
                        item.flagged ? 'Clear flag' : t.coordinator.flagReport,
                        `${item.flagged ? 'Unflag' : 'Flag'} ${item.reportCode} for manual attention?`,
                        () =>
                          foundlyApi.coordinatorItemAction(item.id, {
                            flagged: !item.flagged,
                            flagReason: !item.flagged ? 'Flagged by coordinator for review' : '',
                          })
                      )
                    }
                    className="px-3 py-1.5 rounded-lg border border-amber-300 dark:border-amber-800 text-amber-900 dark:text-amber-200 text-xs font-medium inline-flex items-center gap-1"
                  >
                    <Flag className="w-3.5 h-3.5" />
                    <span>{item.flagged ? 'Unflag' : t.coordinator.flagReport}</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 2: Match Review Queue */}
      {tab === 'matches' && (
        <div className="space-y-4">
          {data.matches.map((m) => {
            const lost = itemById.get(m.lostItemId);
            const found = itemById.get(m.foundItemId);
            if (!lost || !found) return null;
            return (
              <div
                key={m.id}
                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <BandLabel band={m.band} score={m.score} t={t} />
                  <span className="text-xs font-mono text-slate-500">Status: {m.status}</span>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                  <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-1">
                    <div className="font-mono text-slate-500">LOST · {lost.reportCode}</div>
                    <div className="font-semibold text-sm text-slate-900 dark:text-white">
                      {lost.title}
                    </div>
                    <div>Private: {lost.privateDetails || 'None supplied'}</div>
                  </div>
                  <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-1">
                    <div className="font-mono text-slate-500">FOUND · {found.reportCode}</div>
                    <div className="font-semibold text-sm text-slate-900 dark:text-white">
                      {found.title}
                    </div>
                    <div>Private: {found.privateDetails || 'None supplied'}</div>
                  </div>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-300">
                  Reasons: {m.reasons.join(' · ') || 'Low signal match'}
                </p>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      runConfirmed(
                        t.coordinator.approveMatch,
                        `Approve suggested match ${lost.reportCode} ↔ ${found.reportCode}?`,
                        () => foundlyApi.decideMatch(m.id, 'approved', 'Approved by coordinator')
                      )
                    }
                    className="px-3.5 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold"
                  >
                    {t.coordinator.approveMatch}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      runConfirmed(
                        t.coordinator.rejectMatch,
                        `Reject suggested match ${lost.reportCode} ↔ ${found.reportCode}?`,
                        () => foundlyApi.decideMatch(m.id, 'rejected', 'Rejected after review')
                      )
                    }
                    className="px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium"
                  >
                    {t.coordinator.rejectMatch}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* TAB 3: Verification Review & Pickup Scheduling */}
      {tab === 'pickups' && (
        <div className="space-y-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            <div>
              <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                Default pickup desk
              </label>
              <select
                value={pickupPointId}
                onChange={(e) => setPickupPointId(e.target.value)}
                className="w-full min-h-[38px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
              >
                {data.settings.pickupPoints.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                Pickup date
              </label>
              <input
                type="date"
                value={pickupDate}
                onChange={(e) => setPickupDate(e.target.value)}
                className="w-full min-h-[38px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                Pickup window
              </label>
              <input
                type="text"
                value={pickupWindow}
                onChange={(e) => setPickupWindow(e.target.value)}
                className="w-full min-h-[38px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
              />
            </div>
          </div>

          {data.claims.map((claim) => {
            const item = itemById.get(claim.itemId);
            return (
              <div
                key={claim.id}
                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="font-mono text-slate-500">{item?.reportCode}</span>{' '}
                    <span className="text-sm font-bold text-slate-900 dark:text-white">
                      {item?.title || claim.itemId}
                    </span>
                    <div className="text-slate-500 mt-0.5">
                      Claimant: <strong>{claim.claimantName}</strong> · Status: {claim.status}
                    </div>
                  </div>
                  {item && <StatusLabel status={item.status} t={t} />}
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                    <div className="font-semibold text-slate-900 dark:text-white mb-1">
                      Hidden expected detail
                    </div>
                    <p className="text-slate-700 dark:text-slate-300">
                      {item?.privateDetails || 'No private detail saved'}
                    </p>
                  </div>
                  <div className="p-3 rounded-lg bg-blue-50/50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900">
                    <div className="font-semibold text-slate-900 dark:text-white mb-1">
                      Claimant private response
                    </div>
                    <p className="text-slate-800 dark:text-slate-200">
                      {claim.answers?.join(' / ')}
                    </p>
                  </div>
                </div>

                {claim.status !== 'verified' && claim.status !== 'cancelled' && (
                  <div className="space-y-2.5 pt-1">
                    <input
                      type="text"
                      value={followUpPrompts[claim.id] || ''}
                      onChange={(e) =>
                        setFollowUpPrompts((prev) => ({ ...prev, [claim.id]: e.target.value }))
                      }
                      placeholder="Optional custom note or follow-up question for claimant..."
                      className="w-full min-h-[36px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs"
                    />
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          runConfirmed(
                            t.coordinator.verifyAndSchedule,
                            `Verify ownership for ${claim.claimantName} and schedule pickup on ${pickupDate} (${pickupWindow})?`,
                            () =>
                              foundlyApi.reviewClaim(claim.id, {
                                decision: 'verified',
                                note:
                                  followUpPrompts[claim.id]?.trim() ||
                                  'Private answer matches custody details.',
                                pickupPointId,
                                scheduledDate: pickupDate,
                                windowLabel: pickupWindow,
                              })
                          )
                        }
                        className="px-3.5 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white font-semibold"
                      >
                        {t.coordinator.verifyAndSchedule}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          runConfirmed(
                            t.coordinator.requestMoreInfo,
                            'Send this follow-up verification request to the claimant?',
                            () =>
                              foundlyApi.reviewClaim(claim.id, {
                                decision: 'answers_reviewed',
                                note:
                                  followUpPrompts[claim.id]?.trim() ||
                                  'Please provide one more distinguishing detail (color, brand, or inside item).',
                              })
                          )
                        }
                        className="px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 font-medium"
                      >
                        {t.coordinator.requestMoreInfo}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* TAB 4: Configurable Campus, Map & Retention Settings */}
      {tab === 'settings' && (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setSettingsSavedMsg(null);
            await foundlyApi.updateSettings({
              productName: productNameInput,
              institutionName: institutionInput,
              campusCenterLat: Number(centerLatInput),
              campusCenterLng: Number(centerLngInput),
              retentionDays: Number(retentionInput),
            });
            setSettingsSavedMsg('Configuration saved and synced.');
            await loadCoordinator();
            await onRefreshPublicData();
          }}
          className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4 max-w-2xl text-sm"
        >
          <h2 className="text-base font-bold text-slate-950 dark:text-white">
            Institution, Map & Retention Settings
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Product name</label>
              <input
                type="text"
                value={productNameInput}
                onChange={(e) => setProductNameInput(e.target.value)}
                className="w-full min-h-[40px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Institution / Campus name</label>
              <input
                type="text"
                value={institutionInput}
                onChange={(e) => setInstitutionInput(e.target.value)}
                className="w-full min-h-[40px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Map center latitude</label>
              <input
                type="number"
                step="0.0001"
                value={centerLatInput}
                onChange={(e) => setCenterLatInput(e.target.value)}
                className="w-full min-h-[40px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Map center longitude</label>
              <input
                type="number"
                step="0.0001"
                value={centerLngInput}
                onChange={(e) => setCenterLngInput(e.target.value)}
                className="w-full min-h-[40px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Data retention period (days)</label>
              <input
                type="number"
                min={7}
                max={365}
                value={retentionInput}
                onChange={(e) => setRetentionInput(e.target.value)}
                className="w-full min-h-[40px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 font-mono"
              />
            </div>
          </div>

          {settingsSavedMsg && (
            <p className="text-xs text-emerald-700 dark:text-emerald-300 font-medium">
              {settingsSavedMsg}
            </p>
          )}

          <button
            type="submit"
            className="min-h-[42px] px-5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold"
          >
            {t.common.save}
          </button>
        </form>
      )}

      {/* TAB 5: Audit Timeline */}
      {tab === 'audit' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
          <h2 className="text-base font-bold text-slate-950 dark:text-white">
            Coordinator Audit Timeline ({data.auditEvents.length})
          </h2>
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {data.auditEvents.map((ev) => (
              <div key={ev.id} className="py-3 flex flex-wrap justify-between gap-2 text-xs">
                <div>
                  <span className="font-semibold text-slate-900 dark:text-white">{ev.summary}</span>
                  <div className="text-slate-500 dark:text-slate-400 mt-0.5">
                    {ev.actorName} ({ev.actorRole}) · Action: <span className="font-mono">{ev.action}</span>
                  </div>
                </div>
                <span className="font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                  {formatShortDate(ev.createdAt)}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Consequential Action Confirmation Dialog */}
      {confirmModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="coord-confirm-title"
          className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4"
        >
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-md w-full p-5 space-y-4 shadow-xl">
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
              <div>
                <h3 id="coord-confirm-title" className="text-base font-bold text-slate-950 dark:text-white">
                  {confirmModal.title}
                </h3>
                <p className="text-sm text-slate-600 dark:text-slate-300 mt-1">
                  {confirmModal.body}
                </p>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmModal(null)}
                className="min-h-[40px] px-4 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold"
              >
                {t.common.cancel}
              </button>
              <button
                type="button"
                onClick={confirmModal.onConfirm}
                className="min-h-[40px] px-4 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold"
              >
                Confirm
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
