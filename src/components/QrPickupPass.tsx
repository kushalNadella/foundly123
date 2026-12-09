import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { CalendarClock, Printer, QrCode, ShieldCheck } from 'lucide-react';
import type { TranslationDictionary } from '../i18n/index.ts';
import type { PickupArrangement, PublicLostFoundItem } from '../shared/types.ts';
import { StatusLabel, formatShortDate } from './ItemVisuals.tsx';

interface QrPickupPassProps {
  item: PublicLostFoundItem;
  pickup?: PickupArrangement;
  t: TranslationDictionary;
}

export const QrPickupPass: React.FC<QrPickupPassProps> = ({ item, pickup, t }) => {
  const [svgMarkup, setSvgMarkup] = useState<string>('');

  const qrPayload = [
    'FOUNDLY',
    `CODE:${item.reportCode}`,
    `ID:${item.id}`,
    `TYPE:${item.type}`,
    `STATUS:${item.status}`,
    pickup ? `DESK:${pickup.pickupPointId}` : `LOC:${item.locationName.slice(0, 32)}`,
    pickup ? `DATE:${pickup.scheduledDate}` : '',
  ]
    .filter(Boolean)
    .join('|');

  useEffect(() => {
    let active = true;
    QRCode.toString(qrPayload, {
      type: 'svg',
      margin: 1,
      width: 120,
      errorCorrectionLevel: 'M',
      color: {
        dark: '#0f172a',
        light: '#ffffff',
      },
    })
      .then((svg) => {
        if (active) setSvgMarkup(svg);
      })
      .catch(() => {
        if (active) setSvgMarkup('');
      });

    return () => {
      active = false;
    };
  }, [qrPayload]);

  return (
    <section className="print-pass-card bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <QrCode className="w-4 h-4 text-blue-700 dark:text-blue-400 shrink-0" />
          <h2 className="text-base font-bold text-slate-950 dark:text-white">
            {pickup ? 'Verified Desk Pickup Pass' : 'Report Receipt & Desk QR Pass'}
          </h2>
        </div>
        <button
          type="button"
          onClick={() => window.print()}
          className="no-print inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold text-slate-800 dark:text-slate-100 transition-colors"
        >
          <Printer className="w-3.5 h-3.5" />
          <span>Print Pass</span>
        </button>
      </div>

      <div className="flex flex-col sm:flex-row items-start sm:items-center gap-4 p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
        <div
          aria-label={`QR verification code for ${item.reportCode}`}
          className="w-[120px] h-[120px] p-2 rounded-xl bg-white border border-slate-200 shrink-0 flex items-center justify-center overflow-hidden"
        >
          {svgMarkup ? (
            <div
              className="w-full h-full [&>svg]:w-full [&>svg]:h-full"
              dangerouslySetInnerHTML={{ __html: svgMarkup }}
            />
          ) : (
            <span className="text-[11px] font-mono text-slate-500">{item.reportCode}</span>
          )}
        </div>

        <div className="flex-1 min-w-0 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-mono text-sm font-bold text-slate-950 dark:text-white">
              {item.reportCode}
            </span>
            <StatusLabel status={item.status} t={t} />
          </div>

          <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
            {item.title}
          </div>

          {pickup ? (
            <div className="text-xs text-slate-700 dark:text-slate-300 space-y-1">
              <div className="flex items-center gap-1.5 font-medium text-sky-800 dark:text-sky-300">
                <CalendarClock className="w-3.5 h-3.5 shrink-0" />
                <span>
                  {pickup.pickupPointName} · {pickup.scheduledDate} · {pickup.windowLabel}
                </span>
              </div>
              <p className="text-slate-600 dark:text-slate-400">{pickup.instructions}</p>
            </div>
          ) : (
            <div className="text-xs text-slate-600 dark:text-slate-400 space-y-1">
              <div>
                {item.locationName} · {formatShortDate(item.eventDateTime)}
              </div>
              <div className="flex items-center gap-1.5 text-slate-500 dark:text-slate-400">
                <ShieldCheck className="w-3.5 h-3.5 text-blue-700 dark:text-blue-400 shrink-0" />
                <span>Present this code at any campus help desk for quick report lookup.</span>
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
};
