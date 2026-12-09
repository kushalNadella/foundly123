import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  CalendarClock,
  CheckCircle2,
  Languages,
  Lock,
  MapPin,
  ShieldAlert,
} from 'lucide-react';
import { foundlyApi } from '../lib/api.ts';
import { getLanguageMeta, type LanguageCode, type TranslationDictionary } from '../i18n/index.ts';
import type {
  AppSettings,
  AuditEvent,
  DemoUserProfile,
  ItemStatus,
  MatchSuggestion,
  PickupArrangement,
  PublicLostFoundItem,
  VerificationClaim,
} from '../shared/types.ts';
import { IndiaMapView } from './IndiaMapView.tsx';
import { BandLabel, ItemImage, StatusLabel, formatShortDate } from './ItemVisuals.tsx';
import { QrPickupPass } from './QrPickupPass.tsx';
import { VoiceInputButton } from './VoiceInputButton.tsx';

interface ItemDetailPageProps {
  itemId: string;
  allItems: PublicLostFoundItem[];
  settings: AppSettings;
  currentUser: DemoUserProfile;
  language: LanguageCode;
  t: TranslationDictionary;
  onBack: () => void;
  onSwitchRoleToStudent: () => void;
  onRefreshData: () => Promise<void>;
  onOpenHelp: () => void;
}

const TIMELINE_STEPS: ItemStatus[] = [
  'open',
  'potential_match',
  'verification_pending',
  'ready_for_pickup',
  'returned',
  'closed',
];

export const ItemDetailPage: React.FC<ItemDetailPageProps> = ({
  itemId,
  allItems,
  settings,
  currentUser,
  language,
  t,
  onBack,
  onSwitchRoleToStudent,
  onRefreshData,
  onOpenHelp,
}) => {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [detail, setDetail] = useState<{
    item: PublicLostFoundItem;
    ownerPrivateDetails?: string;
    matches: MatchSuggestion[];
    claims: VerificationClaim[];
    pickups: PickupArrangement[];
    auditEvents: AuditEvent[];
  } | null>(null);

  const [showVerifyForm, setShowVerifyForm] = useState(false);
  const [answers, setAnswers] = useState<string[]>(['']);
  const [additionalNote, setAdditionalNote] = useState('');
  const [claimSubmitting, setClaimSubmitting] = useState(false);
  const [claimFeedback, setClaimFeedback] = useState<string | null>(null);
  const [followUpDraft, setFollowUpDraft] = useState('');
  const [translating, setTranslating] = useState(false);
  const [translateError, setTranslateError] = useState<string | null>(null);
  const [translatedReport, setTranslatedReport] = useState<{
    lang: LanguageCode;
    title: string;
    description: string;
    prompts: string[];
  } | null>(null);

  const loadDetail = async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await foundlyApi.getItemDetail(itemId);
      setDetail(data);
      const promptCount = Math.max(1, data.item.verificationPrompts.length);
      setAnswers(Array.from({ length: promptCount }, () => ''));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load report details.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setTranslatedReport(null);
    setTranslateError(null);
    loadDetail();
  }, [itemId, currentUser.id, currentUser.role]);

  if (loading) {
    return (
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-8 text-sm text-slate-600 dark:text-slate-300">
        {t.common.loading}
      </div>
    );
  }

  if (error || !detail) {
    return (
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-8 space-y-3">
        <p className="text-sm text-red-700 dark:text-red-300">{error || 'Report not found.'}</p>
        <button
          type="button"
          onClick={onBack}
          className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold"
        >
          {t.common.back}
        </button>
      </div>
    );
  }

  const { item, ownerPrivateDetails, matches, claims, pickups, auditEvents } = detail;
  const itemById = new Map(allItems.map((i) => [i.id, i]));
  const prompts =
    item.verificationPrompts.length > 0
      ? item.verificationPrompts
      : ['Describe one distinguishing mark, sticker, or unlisted accessory inside this item.'];

  const handleSubmitClaim = async (e: React.FormEvent) => {
    e.preventDefault();
    setClaimFeedback(null);
    if (answers.every((a) => !a.trim())) {
      setClaimFeedback('Please provide an answer to the verification question.');
      return;
    }
    setClaimSubmitting(true);
    try {
      await foundlyApi.submitClaim({
        itemId: item.id,
        linkedMatchId: matches[0]?.id,
        answers: answers.map((a) => a.trim()).filter(Boolean),
        additionalNote: additionalNote.trim() || undefined,
      });
      setShowVerifyForm(false);
      setClaimFeedback(
        'Your verification response was saved privately. Status is now Verification pending (Needs coordinator review).'
      );
      await loadDetail();
      await onRefreshData();
    } catch (err) {
      setClaimFeedback(err instanceof Error ? err.message : 'Unable to submit claim.');
    } finally {
      setClaimSubmitting(false);
    }
  };

  const handleCancelClaim = async (claimId: string) => {
    await foundlyApi.cancelClaim(claimId);
    await loadDetail();
    await onRefreshData();
  };

  const handleTranslateReport = async () => {
    if (translatedReport && translatedReport.lang === language) {
      setTranslatedReport(null);
      setTranslateError(null);
      return;
    }
    setTranslating(true);
    setTranslateError(null);
    try {
      const res = await foundlyApi.translateTexts(
        [item.title, item.description, ...prompts],
        language
      );
      setTranslatedReport({
        lang: language,
        title: res.translations[0] || item.title,
        description: res.translations[1] || item.description,
        prompts: res.translations.slice(2),
      });
    } catch (err) {
      setTranslateError(
        err instanceof Error ? err.message : 'Unable to translate report right now.'
      );
    } finally {
      setTranslating(false);
    }
  };

  const handleFollowUpSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!followUpDraft.trim()) return;
    setClaimSubmitting(true);
    setClaimFeedback(null);
    try {
      await foundlyApi.submitClaim({
        itemId: item.id,
        linkedMatchId: matches[0]?.id,
        answers: [followUpDraft.trim()],
        additionalNote: 'Follow-up detail in response to coordinator request.',
      });
      setFollowUpDraft('');
      setClaimFeedback('Your additional detail was submitted privately for coordinator review.');
      await loadDetail();
      await onRefreshData();
    } catch (err) {
      setClaimFeedback(err instanceof Error ? err.message : 'Unable to send follow-up detail.');
    } finally {
      setClaimSubmitting(false);
    }
  };

  const isTranslatedActive = Boolean(translatedReport && translatedReport.lang === language);
  const displayTitle = isTranslatedActive ? translatedReport!.title : item.title;
  const displayDescription = isTranslatedActive ? translatedReport!.description : item.description;
  const displayPrompts =
    isTranslatedActive && translatedReport!.prompts.length === prompts.length
      ? translatedReport!.prompts
      : prompts;
  const langMeta = getLanguageMeta(language);
  const activeIdx = TIMELINE_STEPS.indexOf(item.status);

  return (
    <div className="space-y-6">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white"
      >
        <ArrowLeft className="w-4 h-4" />
        <span>{t.common.back}</span>
      </button>

      {/* Main Split Header */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
          <ItemImage
            src={item.imageUrl}
            alt={item.title}
            category={item.category}
            className="w-full h-72"
          />
          <div className="p-4 border-t border-slate-200 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-400 space-y-1">
            <div>
              <strong>Area:</strong> {item.locationName} · {item.areaDetail}
            </div>
            <div>
              <strong>Approximate time:</strong> {formatShortDate(item.eventDateTime)}
            </div>
            {item.custodyStatus && (
              <div>
                <strong>Custody:</strong> {item.custodyStatus.replace('_', ' ')}
              </div>
            )}
          </div>
        </div>

        <div className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs text-slate-500 dark:text-slate-400">
              <span className="font-mono font-semibold text-slate-800 dark:text-slate-200">
                {item.reportCode}
              </span>{' '}
              · {item.type === 'lost' ? t.common.lost : t.common.found} · {t.categories[item.category]}
            </div>
            <StatusLabel status={item.status} t={t} />
          </div>

          <div className="flex flex-wrap items-start justify-between gap-3">
            <h1 className="text-2xl sm:text-3xl font-bold text-slate-950 dark:text-white">
              {displayTitle}
            </h1>
            <button
              type="button"
              onClick={handleTranslateReport}
              disabled={translating}
              className="no-print inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 hover:border-blue-500 text-xs font-semibold text-slate-800 dark:text-slate-100 whitespace-nowrap shrink-0 transition-colors disabled:opacity-60"
            >
              <Languages className="w-3.5 h-3.5 text-blue-700 dark:text-blue-400" />
              <span>
                {translating
                  ? 'Translating...'
                  : isTranslatedActive
                  ? 'Show original'
                  : `Translate to ${langMeta.englishLabel}`}
              </span>
            </button>
          </div>

          {isTranslatedActive && (
            <p className="text-xs text-blue-700 dark:text-blue-400 font-medium">
              Showing live translation in {langMeta.nativeLabel} ({langMeta.englishLabel})
            </p>
          )}

          {translateError && (
            <p className="text-xs text-amber-800 dark:text-amber-200 bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 rounded-lg px-3 py-2">
              {translateError}
            </p>
          )}

          <p className="text-sm sm:text-base text-slate-700 dark:text-slate-300 leading-relaxed">
            {displayDescription}
          </p>

          {/* Public privacy indicator */}
          <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-300 flex items-start gap-2.5">
            <Lock className="w-4 h-4 text-blue-700 dark:text-blue-400 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold text-slate-900 dark:text-white">
                Private verification & coordinate protection active
              </p>
              <p className="mt-0.5">
                Distinguishing details, verification answers, and personal contact details are never shown on public pages.
              </p>
              {ownerPrivateDetails && (
                <p className="mt-2 p-2 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200">
                  <strong>Your / Coordinator private detail:</strong> {ownerPrivateDetails}
                </p>
              )}
            </div>
          </div>

          {/* Primary Claim / Match Actions */}
          <div className="flex flex-wrap items-center gap-3 pt-1">
            {item.status !== 'returned' && item.status !== 'closed' && (
              <button
                type="button"
                onClick={() => setShowVerifyForm((v) => !v)}
                className="min-h-[44px] px-5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold"
              >
                {item.type === 'found' ? t.verification.claimMine : t.verification.mayMatchMine}
              </button>
            )}
            <button
              type="button"
              onClick={onOpenHelp}
              className="min-h-[44px] px-4 rounded-lg border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-700 dark:text-slate-200"
            >
              Request Coordinator Help
            </button>
          </div>

          {claimFeedback && (
            <div
              role="status"
              className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-900 dark:text-emerald-200"
            >
              {claimFeedback}
            </div>
          )}

          {/* Private Ownership Verification Drawer */}
          {showVerifyForm && (
            <form
              onSubmit={handleSubmitClaim}
              className="p-4 sm:p-5 rounded-xl border border-blue-200 dark:border-blue-900 bg-blue-50/40 dark:bg-blue-950/20 space-y-4"
            >
              <div>
                <h2 className="text-base font-semibold text-slate-950 dark:text-white">
                  {t.verification.title}
                </h2>
                <p className="text-xs text-slate-600 dark:text-slate-300 mt-1">
                  {t.verification.subtitle}
                </p>
              </div>

              {currentUser.role === 'visitor' && (
                <div className="p-3 rounded-lg bg-amber-50 dark:bg-amber-950/60 border border-amber-200 dark:border-amber-800 flex items-center justify-between gap-2 text-xs">
                  <span>Sign in with your mobile number or email to submit your private verification answer.</span>
                  <button
                    type="button"
                    onClick={onSwitchRoleToStudent}
                    className="px-3 py-1.5 rounded bg-blue-700 hover:bg-blue-800 text-white font-semibold whitespace-nowrap"
                  >
                    Sign In
                  </button>
                </div>
              )}

              {displayPrompts.map((prompt, idx) => (
                <div key={idx} className="space-y-1.5">
                  <label className="block text-xs font-semibold text-slate-800 dark:text-slate-200">
                    {prompt}
                  </label>
                  <div className="flex gap-2">
                    <textarea
                      rows={2}
                      value={answers[idx] || ''}
                      onChange={(e) => {
                        const next = [...answers];
                        next[idx] = e.target.value;
                        setAnswers(next);
                      }}
                      placeholder="Write or dictate your private answer..."
                      className="flex-1 p-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-slate-900 dark:text-slate-100"
                    />
                    <VoiceInputButton
                      language={language}
                      t={t}
                      fieldLabel="Verification answer"
                      onTranscript={(txt) => {
                        const next = [...answers];
                        next[idx] = next[idx] ? `${next[idx]} ${txt}` : txt;
                        setAnswers(next);
                      }}
                    />
                  </div>
                </div>
              ))}

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  {t.verification.extraNoteLabel}
                </label>
                <input
                  type="text"
                  value={additionalNote}
                  onChange={(e) => setAdditionalNote(e.target.value)}
                  className="w-full min-h-[40px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm"
                />
              </div>

              <div className="flex items-center justify-between gap-2">
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  {t.verification.answersPrivateNote}
                </span>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setShowVerifyForm(false)}
                    className="px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium"
                  >
                    {t.common.cancel}
                  </button>
                  <button
                    type="submit"
                    disabled={claimSubmitting || currentUser.role === 'visitor'}
                    className="px-4 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold disabled:opacity-50"
                  >
                    {claimSubmitting ? 'Sending...' : t.verification.submitClaim}
                  </button>
                </div>
              </div>
            </form>
          )}
        </div>
      </div>

      {/* Status Timeline */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-4">
        <h2 className="text-base font-bold text-slate-950 dark:text-white">
          Return Status Timeline
        </h2>
        <ol className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
          {TIMELINE_STEPS.map((st, idx) => {
            const reached = idx <= activeIdx;
            return (
              <li
                key={st}
                className={`p-3 rounded-lg border text-xs ${
                  st === item.status
                    ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/60 text-blue-900 dark:text-blue-200 font-semibold'
                    : reached
                    ? 'border-emerald-200 dark:border-emerald-900 bg-emerald-50/40 dark:bg-emerald-950/20 text-slate-800 dark:text-slate-200'
                    : 'border-slate-200 dark:border-slate-800 text-slate-400'
                }`}
              >
                <span className="font-mono block text-[11px]">0{idx + 1}</span>
                <span>{t.status[st]}</span>
              </li>
            );
          })}
        </ol>
      </section>

      {/* Verification Claims + Pickups + Map Preview */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="space-y-4">
          {/* Claims status */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-3">
            <h2 className="text-base font-bold text-slate-950 dark:text-white">
              Verification Status ({claims.length})
            </h2>
            {claims.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                No ownership verification claims submitted yet.
              </p>
            ) : (
              claims.map((c) => (
                <div
                  key={c.id}
                  className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 space-y-2 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-slate-900 dark:text-white">
                      {c.claimantName}
                    </span>
                    <span className="inline-flex items-center gap-1 font-medium text-amber-800 dark:text-amber-200">
                      <ShieldAlert className="w-3.5 h-3.5" />
                      {c.status === 'needs_coordinator_review'
                        ? t.verification.needsReview
                        : c.status === 'answers_reviewed'
                        ? t.verification.answersReviewed
                        : c.status === 'verified'
                        ? t.verification.verified
                        : c.status}
                    </span>
                  </div>
                  {c.answers && (
                    <div className="p-2 rounded bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-300">
                      <strong>Submitted private answer:</strong> {c.answers.join(' / ')}
                    </div>
                  )}
                  {c.coordinatorDecisionNote && (
                    <div className="text-slate-600 dark:text-slate-400">
                      Coordinator note: {c.coordinatorDecisionNote}
                    </div>
                  )}
                  {(c.claimantId === currentUser.id || currentUser.role === 'coordinator') &&
                    c.status === 'needs_coordinator_review' && (
                      <button
                        type="button"
                        onClick={() => handleCancelClaim(c.id)}
                        className="px-3 py-1 rounded border border-red-200 dark:border-red-900 text-red-700 dark:text-red-300 font-medium"
                      >
                        {t.verification.cancelClaim}
                      </button>
                    )}
                  {c.claimantId === currentUser.id && c.status === 'answers_reviewed' && (
                    <form onSubmit={handleFollowUpSubmit} className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-2">
                      <label className="block text-xs font-semibold text-slate-900 dark:text-white">
                        Send requested follow-up detail
                      </label>
                      <div className="flex gap-2">
                        <input
                          type="text"
                          value={followUpDraft}
                          onChange={(e) => setFollowUpDraft(e.target.value)}
                          placeholder="Add the extra distinguishing detail..."
                          className="flex-1 min-h-[38px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                        />
                        <button
                          type="submit"
                          disabled={claimSubmitting || !followUpDraft.trim()}
                          className="px-3.5 py-1.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white font-semibold disabled:opacity-50"
                        >
                          Reply
                        </button>
                      </div>
                    </form>
                  )}
                </div>
              ))
            )}
          </div>

          {/* Printable Desk Pickup Pass & QR Receipt */}
          <QrPickupPass item={item} pickup={pickups[0]} t={t} />

          {/* Pickup Arrangements */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-3">
            <h2 className="text-base font-bold text-slate-950 dark:text-white">
              Pickup Arrangements ({pickups.length})
            </h2>
            {pickups.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Pickup details will appear once a coordinator verifies ownership.
              </p>
            ) : (
              pickups.map((p) => (
                <div
                  key={p.id}
                  className="p-3.5 rounded-xl border border-sky-200 dark:border-sky-900 bg-sky-50/50 dark:bg-sky-950/30 space-y-1.5 text-xs"
                >
                  <div className="font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                    <CalendarClock className="w-4 h-4 text-sky-700 dark:text-sky-300" />
                    <span>{p.pickupPointName}</span>
                  </div>
                  <div className="text-slate-700 dark:text-slate-200">
                    {p.scheduledDate} · {p.windowLabel} · Status: <strong>{p.status}</strong>
                  </div>
                  <div className="text-slate-600 dark:text-slate-400">{p.instructions}</div>
                </div>
              ))
            )}
          </div>

          {/* Related Matches */}
          {matches.length > 0 && (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-3">
              <h2 className="text-base font-bold text-slate-950 dark:text-white">
                Linked Match Suggestions
              </h2>
              {matches.map((m) => {
                const otherId = m.lostItemId === item.id ? m.foundItemId : m.lostItemId;
                const other = itemById.get(otherId);
                return (
                  <div
                    key={m.id}
                    className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 space-y-1.5 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-slate-900 dark:text-white">
                        {other?.title || otherId}
                      </span>
                      <BandLabel band={m.band} score={m.score} t={t} />
                    </div>
                    <p className="text-slate-600 dark:text-slate-400">{m.reasons.join(' · ')}</p>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Map Preview + Audit History */}
        <div className="space-y-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-3">
            <h2 className="text-base font-bold text-slate-950 dark:text-white flex items-center gap-1.5">
              <MapPin className="w-4 h-4 text-blue-700 dark:text-blue-400" />
              <span>Approximate Location Preview</span>
            </h2>
            <IndiaMapView
              items={allItems}
              settings={settings}
              language={language}
              t={t}
              onSelectItem={() => {}}
              focusItem={item}
              compactHeight
            />
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-3">
            <h2 className="text-base font-bold text-slate-950 dark:text-white">
              Activity History
            </h2>
            {auditEvents.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">No history events yet.</p>
            ) : (
              <div className="space-y-2.5">
                {auditEvents.map((ev) => (
                  <div
                    key={ev.id}
                    className="flex items-start gap-2 text-xs pb-2 border-b border-slate-100 dark:border-slate-800 last:border-0"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                    <div>
                      <p className="text-slate-800 dark:text-slate-200">{ev.summary}</p>
                      <p className="text-slate-500 dark:text-slate-400 tabular-nums">
                        {ev.actorName} · {formatShortDate(ev.createdAt)}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
