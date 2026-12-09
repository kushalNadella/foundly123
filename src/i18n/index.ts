import { en } from './locales/en.ts';
import { bn, hi, kn, ml, ta, te, ur } from './locales/indian.ts';
import type { LanguageCode, LanguageMeta, TranslationDictionary } from './types.ts';

export const LANGUAGES: LanguageMeta[] = [
  { code: 'en', nativeLabel: 'English', englishLabel: 'English', speechLang: 'en-IN', dir: 'ltr' },
  { code: 'te', nativeLabel: 'తెలుగు', englishLabel: 'Telugu', speechLang: 'te-IN', dir: 'ltr' },
  { code: 'ta', nativeLabel: 'தமிழ்', englishLabel: 'Tamil', speechLang: 'ta-IN', dir: 'ltr' },
  { code: 'ml', nativeLabel: 'മലയാളം', englishLabel: 'Malayalam', speechLang: 'ml-IN', dir: 'ltr' },
  { code: 'ur', nativeLabel: 'اردو', englishLabel: 'Urdu', speechLang: 'ur-IN', dir: 'rtl' },
  { code: 'hi', nativeLabel: 'हिन्दी', englishLabel: 'Hindi', speechLang: 'hi-IN', dir: 'ltr' },
  { code: 'kn', nativeLabel: 'ಕನ್ನಡ', englishLabel: 'Kannada', speechLang: 'kn-IN', dir: 'ltr' },
  { code: 'bn', nativeLabel: 'বাংলা', englishLabel: 'Bengali', speechLang: 'bn-IN', dir: 'ltr' },
];

export const DICTIONARIES: Record<LanguageCode, TranslationDictionary> = {
  en,
  te,
  ta,
  ml,
  ur,
  hi,
  kn,
  bn,
};

export function getLanguageMeta(code: LanguageCode): LanguageMeta {
  return LANGUAGES.find((l) => l.code === code) || LANGUAGES[0];
}

export function getDictionary(code: LanguageCode): TranslationDictionary {
  return DICTIONARIES[code] || en;
}

export type { LanguageCode, LanguageMeta, TranslationDictionary } from './types.ts';
