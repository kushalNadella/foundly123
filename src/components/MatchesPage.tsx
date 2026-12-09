import React, { useState } from 'react';
import { Bot, CheckCircle2, Info, Sparkles } from 'lucide-react';
import type { TranslationDictionary } from '../i18n/index.ts';
import type { MatchSuggestion, PublicLostFoundItem } from '../shared/types.ts';
import { BandLabel, ItemImage, StatusLabel } from './ItemVisuals.tsx';

interface MatchesPageProps {
  items: PublicLostFoundItem[];
  matches: MatchSuggestion[];
  t: TranslationDictionary;
  onSelectItem: (itemId: string) => void;
}

export const MatchesPage: React.FC<MatchesPageProps> = ({
  items,
  matches,
  t,
  onSelectItem,
}) => {
  const [selectedMatchId, setSelectedMatchId] = useState<string | null>(
    matches[0]?.id || null
  );

  const itemById = new Map(items.map((i) => [i.id, i]));
  const activeMatch =
    matches.find((m) => m.id === selectedMatchId) || matches[0] || null;

  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <h1 className="text-2xl sm:text-3xl font-bold text-slate-950 dark:text-white tracking-tight">
          {t.matches.title}
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-300 max-w-3xl">
          {t.matches.subtitle}
        </p>
        <div className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 text-xs text-amber-950 dark:text-amber-100 flex items-start gap-2">
          <Info className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{t.matches.advisoryNotice}</span>
        </div>
      </div>

      {matches.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-10 text-center text-sm text-slate-600 dark:text-slate-400">
          No potential matches generated yet. Submit a lost or found report to trigger the matching workflow.
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Match List */}
          <div className="lg:col-span-5 space-y-3">
            {matches.map((m) => {
              const lost = itemById.get(m.lostItemId);
              const found = itemById.get(m.foundItemId);
              if (!lost || !found) return null;
              const isSelected = activeMatch?.id === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setSelectedMatchId(m.id)}
                  className={`w-full text-left p-4 rounded-xl border transition-colors space-y-2.5 ${
                    isSelected
                      ? 'bg-white dark:bg-slate-900 border-blue-600 ring-1 ring-blue-600'
                      : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <BandLabel band={m.band} score={m.score} t={t} />
                    <span className="text-xs font-mono text-slate-500 dark:text-slate-400">
                      {m.status}
                    </span>
                  </div>
                  <div className="text-sm font-semibold text-slate-950 dark:text-white">
                    {lost.title}
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    Paired with: {found.title}
                  </div>
                  <div className="text-xs text-slate-600 dark:text-slate-300">
                    {m.reasons.slice(0, 3).join(' · ') || 'Minimal signal overlap'}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Explainability & 6-Specialist-Agent Panel */}
          {activeMatch && (() => {
            const lost = itemById.get(activeMatch.lostItemId);
            const found = itemById.get(activeMatch.foundItemId);
            if (!lost || !found) return null;

            return (
              <div className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6 space-y-6">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-lg font-bold text-slate-950 dark:text-white">
                      {t.matches.howSuggested}
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      Pair: {lost.reportCode} ↔ {found.reportCode}
                    </p>
                  </div>
                  <BandLabel band={activeMatch.band} score={activeMatch.score} t={t} />
                </div>

                {/* Side-by-side item summary */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {[lost, found].map((it) => (
                    <div
                      key={it.id}
                      className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden bg-slate-50 dark:bg-slate-950"
                    >
                      <ItemImage
                        src={it.imageUrl}
                        alt={it.title}
                        category={it.category}
                        className="w-full h-32"
                      />
                      <div className="p-3 space-y-1.5">
                        <div className="text-xs font-mono text-slate-500 dark:text-slate-400">
                          {it.type.toUpperCase()} · {it.reportCode}
                        </div>
                        <div className="text-sm font-semibold text-slate-900 dark:text-white line-clamp-1">
                          {it.title}
                        </div>
                        <div className="text-xs text-slate-600 dark:text-slate-400 truncate">
                          {it.locationName}
                        </div>
                        <div className="pt-1 flex items-center justify-between gap-2">
                          <StatusLabel status={it.status} t={t} />
                          <button
                            type="button"
                            onClick={() => onSelectItem(it.id)}
                            className="text-xs font-semibold text-blue-700 dark:text-blue-400 hover:underline"
                          >
                            Open
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Signal Score Breakdown */}
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-xs">
                  {[
                    ['Category', activeMatch.breakdown.categoryPoints, 30],
                    ['Keywords', activeMatch.breakdown.keywordPoints, 30],
                    ['Time', activeMatch.breakdown.timePoints, 20],
                    ['Location', activeMatch.breakdown.locationPoints, 20],
                    ['Visual cue', activeMatch.breakdown.visualPoints, 10],
                  ].map(([label, pts, max]) => (
                    <div
                      key={String(label)}
                      className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800"
                    >
                      <div className="text-slate-500 dark:text-slate-400">{label}</div>
                      <div className="font-mono font-bold text-slate-950 dark:text-white mt-0.5 tabular-nums">
                        {pts}/{max}
                      </div>
                    </div>
                  ))}
                </div>

                {/* 6 Specialist Agents Trace */}
                <div className="space-y-3">
                  <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                    <span className="font-semibold text-slate-900 dark:text-white text-sm">
                      Specialist Agent Workflow (6 Stages)
                    </span>
                    <span>Simulated vs Computed clearly labeled</span>
                  </div>

                  <div className="space-y-2.5">
                    {activeMatch.agentTrace.map((step, i) => (
                      <div
                        key={step.agentKey}
                        className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/60 space-y-1.5"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-white">
                            {step.isSimulated ? (
                              <Sparkles className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                            ) : (
                              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                            )}
                            <span>
                              0{i + 1}. {step.agentName}
                            </span>
                          </div>
                          <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                            {step.isSimulated ? t.matches.simulatedTag : t.matches.computedTag}
                          </span>
                        </div>
                        <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                          {step.summary}
                        </p>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 flex flex-wrap gap-x-3 gap-y-1">
                          {step.signals.map((sig, idx) => (
                            <span key={idx} className="inline-flex items-center gap-1">
                              <Bot className="w-3 h-3" />
                              {sig}
                            </span>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            );
          })()}
        </div>
      )}
    </div>
  );
};
