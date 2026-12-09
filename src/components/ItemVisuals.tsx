import React, { useState } from 'react';
import {
  BookOpen,
  Briefcase,
  CheckCircle2,
  Clock,
  CreditCard,
  HelpCircle,
  KeyRound,
  Package,
  SearchCheck,
  ShieldAlert,
  Shirt,
  Smartphone,
  Sparkles,
} from 'lucide-react';
import type { ConfidenceBand, ItemCategory, ItemStatus } from '../shared/types.ts';
import type { TranslationDictionary } from '../i18n/index.ts';

export const CategoryIcon: React.FC<{ category: ItemCategory; className?: string }> = ({
  category,
  className = 'w-5 h-5',
}) => {
  switch (category) {
    case 'id_card':
      return <CreditCard className={className} />;
    case 'electronics':
      return <Smartphone className={className} />;
    case 'wallet_bag':
      return <Briefcase className={className} />;
    case 'clothing':
      return <Shirt className={className} />;
    case 'books':
      return <BookOpen className={className} />;
    case 'keys':
      return <KeyRound className={className} />;
    default:
      return <Package className={className} />;
  }
};

export const ItemImage: React.FC<{
  src?: string;
  alt: string;
  category: ItemCategory;
  className?: string;
}> = ({ src, alt, category, className = 'w-full h-48' }) => {
  const [failed, setFailed] = useState(false);

  if (!src || failed) {
    return (
      <div
        className={`${className} flex flex-col items-center justify-center bg-gradient-to-br from-slate-100 via-slate-50 to-blue-50/70 dark:from-slate-800 dark:via-slate-900 dark:to-slate-800 border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400`}
      >
        <div className="p-3 rounded-xl bg-white/80 dark:bg-slate-800/90 border border-slate-200 dark:border-slate-700 mb-2">
          <CategoryIcon category={category} className="w-7 h-7 text-blue-700 dark:text-blue-400" />
        </div>
        <span className="text-xs font-medium text-slate-600 dark:text-slate-300 px-3 text-center truncate max-w-full">
          {alt}
        </span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`${className} object-cover bg-slate-100 dark:bg-slate-800`}
    />
  );
};

export const StatusLabel: React.FC<{
  status: ItemStatus;
  t: TranslationDictionary;
}> = ({ status, t }) => {
  const config: Record<
    ItemStatus,
    { label: string; classes: string; Icon: React.FC<{ className?: string }> }
  > = {
    open: {
      label: t.status.open,
      classes:
        'bg-slate-100 text-slate-800 border-slate-300 dark:bg-slate-800 dark:text-slate-200 dark:border-slate-700',
      Icon: Clock,
    },
    potential_match: {
      label: t.status.potential_match,
      classes:
        'bg-amber-50 text-amber-900 border-amber-300 dark:bg-amber-950/60 dark:text-amber-200 dark:border-amber-800',
      Icon: SearchCheck,
    },
    verification_pending: {
      label: t.status.verification_pending,
      classes:
        'bg-orange-50 text-orange-900 border-orange-300 dark:bg-orange-950/60 dark:text-orange-200 dark:border-orange-800',
      Icon: ShieldAlert,
    },
    ready_for_pickup: {
      label: t.status.ready_for_pickup,
      classes:
        'bg-sky-50 text-sky-900 border-sky-300 dark:bg-sky-950/60 dark:text-sky-200 dark:border-sky-800',
      Icon: Sparkles,
    },
    returned: {
      label: t.status.returned,
      classes:
        'bg-emerald-50 text-emerald-900 border-emerald-300 dark:bg-emerald-950/60 dark:text-emerald-200 dark:border-emerald-800',
      Icon: CheckCircle2,
    },
    closed: {
      label: t.status.closed,
      classes:
        'bg-slate-100 text-slate-600 border-slate-300 dark:bg-slate-900 dark:text-slate-400 dark:border-slate-700',
      Icon: HelpCircle,
    },
  };

  const { label, classes, Icon } = config[status];
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-xs font-medium whitespace-nowrap shrink-0 ${classes}`}
    >
      <Icon className="w-3.5 h-3.5 shrink-0" />
      <span>{label}</span>
    </span>
  );
};

export const BandLabel: React.FC<{
  band: ConfidenceBand;
  score: number;
  t: TranslationDictionary;
}> = ({ band, score, t }) => {
  const styles: Record<ConfidenceBand, string> = {
    strong:
      'bg-emerald-50 text-emerald-900 border-emerald-300 dark:bg-emerald-950/60 dark:text-emerald-200 dark:border-emerald-800',
    possible:
      'bg-amber-50 text-amber-900 border-amber-300 dark:bg-amber-950/60 dark:text-amber-200 dark:border-amber-800',
    low: 'bg-slate-100 text-slate-700 border-slate-300 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
  };

  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-xs font-medium tabular-nums whitespace-nowrap shrink-0 ${styles[band]}`}
    >
      <span>{t.bands[band]}</span>
      <span aria-hidden="true">·</span>
      <span className="font-mono">{score}/100</span>
    </span>
  );
};

export function formatShortDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}
