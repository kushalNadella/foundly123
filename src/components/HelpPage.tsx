import React from 'react';
import { Clock, Lock, MapPin, ShieldCheck } from 'lucide-react';
import type { TranslationDictionary } from '../i18n/index.ts';
import type { AppSettings } from '../shared/types.ts';

interface HelpPageProps {
  settings: AppSettings;
  t: TranslationDictionary;
}

export const HelpPage: React.FC<HelpPageProps> = ({ settings, t }) => {
  return (
    <div className="max-w-4xl mx-auto space-y-8">
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold text-slate-950 dark:text-white tracking-tight">
          {t.help.title}
        </h1>
        <p className="text-sm sm:text-base text-slate-600 dark:text-slate-300 mt-1">
          {t.help.subtitle}
        </p>
      </div>

      {/* Plain-language 4-step workflow */}
      <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {[
          {
            num: '01',
            title: 'Submit a clear report',
            body: 'Describe what was lost or found, pick a campus building or any Indian village/town on the map, or speak using the microphone button if typing is difficult.',
          },
          {
            num: '02',
            title: 'Review explainable matches',
            body: 'Our matching engine scores category, shared keywords, time proximity, and distance. Confidence bands (Strong, Possible, Low) explain why reports were paired.',
          },
          {
            num: '03',
            title: 'Verify ownership privately',
            body: 'Claimants answer private questions prepared from hidden details. Expected answers are never displayed, and sensitive items always require human coordinator review.',
          },
          {
            num: '04',
            title: 'Arrange a safe desk return',
            body: 'Once verified, the coordinator schedules a pickup window at a supervised campus desk or community kiosk and logs every status change.',
          },
        ].map((step) => (
          <div
            key={step.num}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-2"
          >
            <div className="text-xs font-mono font-semibold text-blue-700 dark:text-blue-400">
              {step.num}
            </div>
            <h2 className="text-base font-bold text-slate-950 dark:text-white">{step.title}</h2>
            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              {step.body}
            </p>
          </div>
        ))}
      </section>

      {/* Privacy & Retention */}
      <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-2.5">
          <div className="flex items-center gap-2 font-bold text-slate-950 dark:text-white">
            <Lock className="w-4 h-4 text-blue-700 dark:text-blue-400" />
            <h2>{t.help.privacyTitle}</h2>
          </div>
          <ul className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 space-y-1.5 list-disc pl-5">
            <li>Private distinguishing details and verification answers are stripped from public API responses.</li>
            <li>Public map pins are offset into approximate ~100m zones to avoid exposing home addresses.</li>
            <li>Never upload passwords, full payment cards, or national ID numbers.</li>
            <li>You can withdraw your report or cancel a claim at any time.</li>
          </ul>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-2.5">
          <div className="flex items-center gap-2 font-bold text-slate-950 dark:text-white">
            <Clock className="w-4 h-4 text-blue-700 dark:text-blue-400" />
            <h2>{t.help.retentionTitle}</h2>
          </div>
          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
            Foundly uses category, title, description, approximate time, and area coordinates strictly for matching and return coordination. Active reports are retained for{' '}
            <strong>{settings.retentionDays} days</strong> (configurable by the institution coordinator).
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4" />
            <span>Authentication: Mobile number / Email + Password & Google Sign-In</span>
          </p>
        </div>
      </section>

      {/* Campus Pickup Desks */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
        <h2 className="text-base font-bold text-slate-950 dark:text-white flex items-center gap-2">
          <MapPin className="w-4 h-4 text-blue-700 dark:text-blue-400" />
          <span>{t.help.deskTitle}</span>
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {settings.pickupPoints.map((desk) => (
            <div
              key={desk.id}
              className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-1.5 text-xs"
            >
              <div className="font-bold text-slate-900 dark:text-white">{desk.name}</div>
              <div className="text-slate-600 dark:text-slate-400">{desk.building}</div>
              <div className="font-medium text-blue-700 dark:text-blue-400">{desk.hours}</div>
              <p className="text-slate-600 dark:text-slate-300 pt-1">{desk.instructions}</p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
};
