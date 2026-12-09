import React, { useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ImagePlus,
  Lock,
  RefreshCw,
  Trash2,
  Wand2,
} from 'lucide-react';
import { foundlyApi } from '../lib/api.ts';
import type { LiveLocationState } from '../lib/liveLocation.ts';
import type { LanguageCode, TranslationDictionary } from '../i18n/index.ts';
import { validateReportInput } from '../shared/matching.ts';
import type {
  AppSettings,
  CustodyStatus,
  DemoUserProfile,
  ItemCategory,
  ItemType,
  MatchSuggestion,
  PublicLostFoundItem,
} from '../shared/types.ts';
import { BandLabel, StatusLabel } from './ItemVisuals.tsx';
import { LocationPickerMap } from './LocationPickerMap.tsx';
import { QrPickupPass } from './QrPickupPass.tsx';
import { VoiceInputButton } from './VoiceInputButton.tsx';

interface ReportFormPageProps {
  mode: ItemType;
  settings: AppSettings;
  currentUser: DemoUserProfile;
  liveLocation?: LiveLocationState;
  onLocateOnce?: () => Promise<{
    lat: number;
    lng: number;
    placeName: string;
    areaDetail: string;
  } | null>;
  language: LanguageCode;
  t: TranslationDictionary;
  onSwitchRoleToStudent: () => void;
  onSuccessNavigate: (itemId: string) => void;
  onRefreshData: () => Promise<void>;
}

const CATEGORIES: ItemCategory[] = [
  'id_card',
  'electronics',
  'wallet_bag',
  'clothing',
  'books',
  'keys',
  'other',
];

export const ReportFormPage: React.FC<ReportFormPageProps> = ({
  mode,
  settings,
  currentUser,
  liveLocation,
  onLocateOnce,
  language,
  t,
  onSwitchRoleToStudent,
  onSuccessNavigate,
  onRefreshData,
}) => {
  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);
  const [category, setCategory] = useState<ItemCategory>('electronics');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [privateDetails, setPrivateDetails] = useState('');
  const [verificationPrompt, setVerificationPrompt] = useState('');
  const [eventDateTime, setEventDateTime] = useState(() => {
    const d = new Date(Date.now() - 3600 * 1000);
    return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  });
  const [locationName, setLocationName] = useState(
    liveLocation?.placeName || ''
  );
  const [areaDetail, setAreaDetail] = useState(
    liveLocation?.areaDetail || 'India'
  );
  const [lat, setLat] = useState(liveLocation?.lat ?? settings.campusCenterLat);
  const [lng, setLng] = useState(liveLocation?.lng ?? settings.campusCenterLng);

  const [custodyStatus, setCustodyStatus] = useState<CustodyStatus>('with_finder');
  const [handoffPreference, setHandoffPreference] = useState(
    'Available for verified handoff at help desk or public spot'
  );
  const [contactPreference, setContactPreference] = useState<
    'in_app' | 'campus_desk' | 'phone_masked' | 'email_masked'
  >('in_app');
  const [contactInfo, setContactInfo] = useState('');

  const [imageUrl, setImageUrl] = useState<string | undefined>(undefined);
  const [imageName, setImageName] = useState<string | undefined>(undefined);
  const [imageError, setImageError] = useState<string | null>(null);
  const [analyzingPhoto, setAnalyzingPhoto] = useState(false);
  const [photoAiNotice, setPhotoAiNotice] = useState<string | null>(null);
  const [photoVisualTags, setPhotoVisualTags] = useState<string[]>([]);

  const [consentChecked, setConsentChecked] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const [submittedResult, setSubmittedResult] = useState<{
    item: PublicLostFoundItem;
    matches: MatchSuggestion[];
  } | null>(null);

  const handleAnalyzePhoto = async () => {
    if (!imageUrl || analyzingPhoto) return;
    setAnalyzingPhoto(true);
    setPhotoAiNotice(null);
    setImageError(null);
    try {
      const res = await foundlyApi.analyzeItemPhoto(imageUrl, language);
      setCategory(res.category);
      if (res.title) setTitle(res.title);
      if (res.description) setDescription(res.description);
      setPhotoVisualTags(res.visualTags || []);
      setPhotoAiNotice(res.privacyNote);
    } catch (err) {
      setImageError(
        err instanceof Error
          ? err.message
          : 'Unable to analyze photo right now. Please enter details manually.'
      );
    } finally {
      setAnalyzingPhoto(false);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setImageError(null);
    const file = e.target.files?.[0];
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setImageError('Only JPEG, PNG, or WebP images are supported.');
      return;
    }
    if (file.size > 4 * 1024 * 1024) {
      setImageError('Image exceeds the 4 MB limit.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== 'string') return;
      const rawDataUrl = reader.result;
      if (rawDataUrl.length <= 280000) {
        setImageUrl(rawDataUrl);
        setImageName(file.name);
        return;
      }
      const img = new Image();
      img.onload = () => {
        const maxDim = 900;
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          setImageError('Unable to process image.');
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const compressed = canvas.toDataURL('image/jpeg', 0.78);
        if (compressed.length > 340000) {
          setImageUrl(canvas.toDataURL('image/jpeg', 0.58));
        } else {
          setImageUrl(compressed);
        }
        setImageName(file.name);
      };
      img.onerror = () => setImageError('Could not read the selected image.');
      img.src = rawDataUrl;
    };
    reader.readAsDataURL(file);
  };

  const validateCurrentStep = (targetStep: number): boolean => {
    const errs: Record<string, string> = {};
    if (targetStep >= 2) {
      if (title.trim().length < 3 || title.trim().length > 100) {
        errs.title = t.forms.errTitleLen;
      }
      if (description.trim().length < 10) {
        errs.description = t.forms.errDescLen;
      }
    }
    if (targetStep >= 3) {
      if (!eventDateTime) errs.eventDateTime = t.forms.errRequired;
      if (locationName.trim().length < 2) errs.locationName = t.forms.errLocation;
    }
    setFieldErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const handleNext = () => {
    if (step === 1) {
      setStep(2);
      return;
    }
    if (step === 2 && validateCurrentStep(2)) {
      setStep(3);
      return;
    }
    if (step === 3 && validateCurrentStep(3)) {
      setStep(4);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError(null);

    if (!consentChecked) {
      setFieldErrors({ consent: t.forms.errConsent });
      return;
    }

    const isoDateTime = new Date(eventDateTime).toISOString();
    const payload = {
      type: mode,
      category,
      title: title.trim(),
      description: description.trim(),
      eventDateTime: isoDateTime,
      locationName: locationName.trim(),
      areaDetail: areaDetail.trim(),
      lat,
      lng,
      imageUrl,
      imageName,
      custodyStatus: mode === 'found' ? custodyStatus : undefined,
      handoffPreference: mode === 'found' ? handoffPreference.trim() : undefined,
      privateDetails: privateDetails.trim() || undefined,
      verificationPrompts: verificationPrompt.trim() ? [verificationPrompt.trim()] : [],
      contactPreference,
      contactInfo: contactInfo.trim() || undefined,
      originalLanguage: language,
    };

    const check = validateReportInput(payload);
    if (!check.valid) {
      setFieldErrors(check.errors);
      return;
    }

    setSubmitting(true);
    try {
      const res = await foundlyApi.createReport(payload);
      setSubmittedResult(res);
      await onRefreshData();
    } catch (err) {
      setSubmitError(
        err instanceof Error ? err.message : 'Unable to save report. Please retry.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  if (submittedResult) {
    return (
      <div className="max-w-3xl mx-auto bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 sm:p-8 space-y-6">
        <div className="flex items-start gap-3">
          <div className="p-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300">
            <CheckCircle2 className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
              {t.forms.submitSuccessTitle}
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-300 mt-1">
              {t.forms.reportIdLabel}:{' '}
              <span className="font-mono font-semibold text-slate-900 dark:text-white">
                {submittedResult.item.reportCode}
              </span>
            </p>
          </div>
        </div>

        <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="font-semibold text-slate-900 dark:text-white">
              {submittedResult.item.title}
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              {t.categories[submittedResult.item.category]} · {submittedResult.item.locationName}
            </div>
          </div>
          <StatusLabel status={submittedResult.item.status} t={t} />
        </div>

        <QrPickupPass item={submittedResult.item} t={t} />

        <div className="space-y-2">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
            {t.forms.nextStepsTitle}
          </h2>
          <ul className="text-sm text-slate-600 dark:text-slate-300 space-y-1.5 list-disc pl-5">
            <li>Intake Agent normalized your report and shielded exact coordinates publicly.</li>
            <li>Match Ranking Agent scanned opposite reports for overlapping category, keywords, time, and area.</li>
            <li>Private distinguishing notes remain hidden until a coordinator reviews any ownership claim.</li>
          </ul>
        </div>

        {submittedResult.matches.length > 0 && (
          <div className="space-y-3 pt-2 border-t border-slate-200 dark:border-slate-800">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              Potential matches found ({submittedResult.matches.length})
            </h2>
            <div className="space-y-2">
              {submittedResult.matches.map((m) => (
                <div
                  key={m.id}
                  className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2"
                >
                  <div className="text-xs text-slate-700 dark:text-slate-200">
                    {m.reasons.join(' · ')}
                  </div>
                  <BandLabel band={m.band} score={m.score} t={t} />
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="flex flex-wrap gap-3 pt-2">
          <button
            type="button"
            onClick={() => onSuccessNavigate(submittedResult.item.id)}
            className="min-h-[44px] px-5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold"
          >
            Open Report & Matches
          </button>
          <button
            type="button"
            onClick={() => {
              setSubmittedResult(null);
              setStep(1);
              setTitle('');
              setDescription('');
              setPrivateDetails('');
              setImageUrl(undefined);
              setConsentChecked(false);
            }}
            className="min-h-[44px] px-5 rounded-lg border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-700 dark:text-slate-200"
          >
            Submit Another Report
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white tracking-tight">
          {mode === 'lost' ? t.forms.lostTitle : t.forms.foundTitle}
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-300 mt-1">
          {mode === 'found'
            ? t.forms.fieldFoundPrivacyWarning
            : t.forms.fieldPrivateHint}
        </p>
      </div>

      {currentUser.role === 'visitor' && (
        <div className="p-4 rounded-xl bg-amber-50 dark:bg-amber-950/60 border border-amber-200 dark:border-amber-800 flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs sm:text-sm text-amber-950 dark:text-amber-100">
            Please <strong>sign in</strong> with your mobile number or email to submit a report.
          </div>
          <button
            type="button"
            onClick={onSwitchRoleToStudent}
            className="min-h-[40px] px-3.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold whitespace-nowrap"
          >
            Sign In / Create Account
          </button>
        </div>
      )}

      {/* Progress Stepper */}
      <ol className="grid grid-cols-4 gap-2" aria-label="Report steps">
        {(
          [
            [1, t.forms.stepCategory],
            [2, t.forms.stepDetails],
            [3, t.forms.stepLocation],
            [4, t.forms.stepReview],
          ] as Array<[1 | 2 | 3 | 4, string]>
        ).map(([idx, label]) => (
          <li key={idx}>
            <button
              type="button"
              onClick={() => {
                if (idx < step) setStep(idx);
              }}
              className={`w-full text-left p-2.5 rounded-lg border text-xs transition-colors ${
                step === idx
                  ? 'bg-blue-50 dark:bg-blue-950/60 border-blue-600 text-blue-900 dark:text-blue-200 font-semibold'
                  : idx < step
                  ? 'bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                  : 'bg-slate-100 dark:bg-slate-900/50 border-slate-200 dark:border-slate-800 text-slate-400'
              }`}
            >
              <span className="font-mono block text-[11px]">0{idx}</span>
              <span className="truncate block">{label}</span>
            </button>
          </li>
        ))}
      </ol>

      <form
        onSubmit={handleSubmit}
        className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6 space-y-5"
      >
        {step === 1 && (
          <div className="space-y-4">
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              {t.forms.stepCategory}
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {CATEGORIES.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategory(cat)}
                  className={`min-h-[48px] px-4 py-3 rounded-xl border text-left text-sm font-medium transition-colors ${
                    category === cat
                      ? 'bg-blue-700 text-white border-blue-700'
                      : 'bg-slate-50 dark:bg-slate-950 text-slate-800 dark:text-slate-200 border-slate-200 dark:border-slate-800 hover:border-slate-400'
                  }`}
                >
                  {t.categories[cat]}
                </button>
              ))}
            </div>
          </div>
        )}

        {step === 2 && (
          <div className="space-y-4">
            <div>
              <label
                htmlFor="report-title"
                className="block text-sm font-medium text-slate-800 dark:text-slate-200 mb-1.5"
              >
                {t.forms.fieldTitle} *
              </label>
              <div className="flex gap-2">
                <input
                  id="report-title"
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g., Blue water bottle or Samsung phone"
                  className="flex-1 min-h-[44px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100"
                />
                <VoiceInputButton
                  language={language}
                  t={t}
                  fieldLabel={t.forms.fieldTitle}
                  onTranscript={(txt) => setTitle((prev) => (prev ? `${prev} ${txt}` : txt))}
                />
              </div>
              {fieldErrors.title && (
                <p className="text-xs text-red-600 dark:text-red-400 mt-1">{fieldErrors.title}</p>
              )}
            </div>

            <div>
              <label
                htmlFor="report-desc"
                className="block text-sm font-medium text-slate-800 dark:text-slate-200 mb-1.5"
              >
                {mode === 'found' ? t.forms.fieldPublicDescription : t.forms.fieldDescription} *
              </label>
              <div className="flex items-start gap-2">
                <textarea
                  id="report-desc"
                  rows={3}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Describe color, brand, size, and general appearance without private numbers..."
                  className="flex-1 p-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100"
                />
                <VoiceInputButton
                  language={language}
                  t={t}
                  fieldLabel={t.forms.fieldDescription}
                  onTranscript={(txt) => setDescription((prev) => (prev ? `${prev} ${txt}` : txt))}
                />
              </div>
              {fieldErrors.description && (
                <p className="text-xs text-red-600 dark:text-red-400 mt-1">
                  {fieldErrors.description}
                </p>
              )}
            </div>

            {/* Optional photo upload with preview, replace, remove */}
            <div className="space-y-2">
              <label className="block text-sm font-medium text-slate-800 dark:text-slate-200">
                {t.forms.fieldPhoto}
              </label>
              {!imageUrl ? (
                <label className="flex flex-col items-center justify-center p-5 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 cursor-pointer hover:border-blue-600 transition-colors">
                  <ImagePlus className="w-6 h-6 text-slate-500 mb-1.5" />
                  <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    Choose JPEG, PNG, or WebP photo
                  </span>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={handleFileChange}
                    className="sr-only"
                  />
                </label>
              ) : (
                <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden bg-slate-50 dark:bg-slate-950">
                  <img
                    src={imageUrl}
                    alt={imageName || 'Uploaded item preview'}
                    className="w-full h-48 object-cover"
                  />
                  <div className="p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="text-slate-600 dark:text-slate-300 truncate">
                      {imageName}
                    </span>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={handleAnalyzePhoto}
                        disabled={analyzingPhoto}
                        className="px-3 py-1.5 rounded-md bg-blue-700 hover:bg-blue-800 text-white inline-flex items-center gap-1.5 font-semibold transition-colors disabled:opacity-60"
                      >
                        <Wand2 className="w-3.5 h-3.5" />
                        <span>{analyzingPhoto ? 'Analyzing photo...' : 'Auto-Fill from Photo'}</span>
                      </button>
                      <label className="px-3 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 cursor-pointer inline-flex items-center gap-1 font-medium">
                        <RefreshCw className="w-3.5 h-3.5" />
                        <span>{t.forms.replacePhoto}</span>
                        <input
                          type="file"
                          accept="image/jpeg,image/png,image/webp"
                          onChange={handleFileChange}
                          className="sr-only"
                        />
                      </label>
                      <button
                        type="button"
                        onClick={() => {
                          setImageUrl(undefined);
                          setImageName(undefined);
                          setPhotoAiNotice(null);
                          setPhotoVisualTags([]);
                        }}
                        className="px-3 py-1.5 rounded-md border border-red-200 dark:border-red-900 text-red-700 dark:text-red-300 inline-flex items-center gap-1 font-medium"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>{t.forms.removePhoto}</span>
                      </button>
                    </div>
                  </div>
                  {photoAiNotice && (
                    <div className="px-3 pb-3 text-xs text-blue-800 dark:text-blue-300">
                      {photoAiNotice}
                      {photoVisualTags.length > 0 && (
                        <span className="text-slate-500 dark:text-slate-400">
                          {' '}· Visual keywords: {photoVisualTags.join(', ')}
                        </span>
                      )}
                    </div>
                  )}
                </div>
              )}
              {imageError && <p className="text-xs text-red-600 dark:text-red-400">{imageError}</p>}
            </div>

            {/* Private distinguishing details */}
            <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-3">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
                <Lock className="w-4 h-4 text-blue-700 dark:text-blue-400" />
                <span>{t.forms.fieldPrivateDetails}</span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {t.forms.fieldPrivateHint}
              </p>
              <div className="flex items-start gap-2">
                <textarea
                  rows={2}
                  value={privateDetails}
                  onChange={(e) => setPrivateDetails(e.target.value)}
                  placeholder="e.g., Sticker inside lid, last 4 digits, engraving, or pocket item..."
                  className="flex-1 p-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-slate-900 dark:text-slate-100"
                />
                <VoiceInputButton
                  language={language}
                  t={t}
                  fieldLabel="Private details"
                  onTranscript={(txt) =>
                    setPrivateDetails((prev) => (prev ? `${prev} ${txt}` : txt))
                  }
                />
              </div>
              <div>
                <label
                  htmlFor="verify-prompt-input"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                >
                  Optional verification question for claimants
                </label>
                <input
                  id="verify-prompt-input"
                  type="text"
                  value={verificationPrompt}
                  onChange={(e) => setVerificationPrompt(e.target.value)}
                  placeholder="e.g., What sticker or engraving is inside the case?"
                  className="w-full min-h-[40px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100"
                />
              </div>
            </div>
          </div>
        )}

        {step === 3 && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label
                  htmlFor="report-datetime"
                  className="block text-sm font-medium text-slate-800 dark:text-slate-200 mb-1.5"
                >
                  {t.forms.fieldDateTime} *
                </label>
                <input
                  id="report-datetime"
                  type="datetime-local"
                  value={eventDateTime}
                  onChange={(e) => setEventDateTime(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100"
                />
              </div>

              <div>
                <label
                  htmlFor="report-location-name"
                  className="block text-sm font-medium text-slate-800 dark:text-slate-200 mb-1.5"
                >
                  {t.forms.fieldLocationName} *
                </label>
                <div className="flex gap-2">
                  <input
                    id="report-location-name"
                    type="text"
                    value={locationName}
                    onChange={(e) => setLocationName(e.target.value)}
                    placeholder="e.g. Library, Metro Station, Main Road"
                    className="flex-1 min-h-[44px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100"
                  />
                  <VoiceInputButton
                    language={language}
                    t={t}
                    fieldLabel={t.forms.fieldLocationName}
                    onTranscript={(txt) => setLocationName(txt)}
                  />
                </div>
                {fieldErrors.locationName && (
                  <p className="text-xs text-red-600 dark:text-red-400 mt-1">
                    {fieldErrors.locationName}
                  </p>
                )}
              </div>
            </div>

            <LocationPickerMap
              settings={settings}
              language={language}
              t={t}
              lat={lat}
              lng={lng}
              locationName={locationName}
              areaDetail={areaDetail}
              onLocateOnce={onLocateOnce}
              onChangeLocation={(next) => {
                setLat(next.lat);
                setLng(next.lng);
                setLocationName(next.locationName);
                setAreaDetail(next.areaDetail);
              }}
            />

            {mode === 'found' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-slate-200 dark:border-slate-800">
                <div>
                  <label
                    htmlFor="custody-select"
                    className="block text-sm font-medium text-slate-800 dark:text-slate-200 mb-1.5"
                  >
                    {t.forms.fieldCustody}
                  </label>
                  <select
                    id="custody-select"
                    value={custodyStatus}
                    onChange={(e) => setCustodyStatus(e.target.value as CustodyStatus)}
                    className="w-full min-h-[44px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100"
                  >
                    <option value="with_finder">{t.forms.custodyFinder}</option>
                    <option value="campus_office">{t.forms.custodyOffice}</option>
                    <option value="security_desk">{t.forms.custodySecurity}</option>
                    <option value="other">{t.forms.custodyOther}</option>
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="handoff-pref"
                    className="block text-sm font-medium text-slate-800 dark:text-slate-200 mb-1.5"
                  >
                    {t.forms.fieldHandoffPref}
                  </label>
                  <input
                    id="handoff-pref"
                    type="text"
                    value={handoffPreference}
                    onChange={(e) => setHandoffPreference(e.target.value)}
                    className="w-full min-h-[44px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label
                  htmlFor="contact-pref"
                  className="block text-sm font-medium text-slate-800 dark:text-slate-200 mb-1.5"
                >
                  {t.forms.fieldContactPref}
                </label>
                <select
                  id="contact-pref"
                  value={contactPreference}
                  onChange={(e) =>
                    setContactPreference(
                      e.target.value as 'in_app' | 'campus_desk' | 'phone_masked' | 'email_masked'
                    )
                  }
                  className="w-full min-h-[44px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100"
                >
                  <option value="in_app">In-app notifications & coordinator desk</option>
                  <option value="campus_desk">Campus help desk coordination</option>
                  <option value="email_masked">Private coordinator-only email</option>
                  <option value="phone_masked">Private coordinator-only phone</option>
                </select>
              </div>
              <div>
                <label
                  htmlFor="contact-info"
                  className="block text-sm font-medium text-slate-800 dark:text-slate-200 mb-1.5"
                >
                  Optional private contact note (coordinator only)
                </label>
                <input
                  id="contact-info"
                  type="text"
                  value={contactInfo}
                  onChange={(e) => setContactInfo(e.target.value)}
                  placeholder="Optional — never published publicly"
                  className="w-full min-h-[44px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100"
                />
              </div>
            </div>
          </div>
        )}

        {step === 4 && (
          <div className="space-y-4">
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              {t.forms.reviewNotice}
            </h2>
            <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm">
              <div>
                <dt className="text-xs text-slate-500 dark:text-slate-400">Type & Category</dt>
                <dd className="font-medium text-slate-900 dark:text-white">
                  {mode === 'lost' ? t.common.lost : t.common.found} · {t.categories[category]}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500 dark:text-slate-400">Location</dt>
                <dd className="font-medium text-slate-900 dark:text-white">
                  {locationName} ({areaDetail})
                </dd>
              </div>
              <div className="sm:col-span-2">
                <dt className="text-xs text-slate-500 dark:text-slate-400">{t.forms.fieldTitle}</dt>
                <dd className="font-semibold text-slate-900 dark:text-white">{title}</dd>
              </div>
              <div className="sm:col-span-2">
                <dt className="text-xs text-slate-500 dark:text-slate-400">Public description</dt>
                <dd className="text-slate-700 dark:text-slate-300">{description}</dd>
              </div>
              {privateDetails && (
                <div className="sm:col-span-2">
                  <dt className="text-xs text-slate-500 dark:text-slate-400">
                    Private verification detail (hidden publicly)
                  </dt>
                  <dd className="text-slate-700 dark:text-slate-300">{privateDetails}</dd>
                </div>
              )}
            </dl>

            <label className="flex items-start gap-2.5 cursor-pointer text-xs sm:text-sm text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={consentChecked}
                onChange={(e) => setConsentChecked(e.target.checked)}
                className="mt-1 w-4 h-4 rounded border-slate-300 text-blue-700 focus:ring-blue-600"
              />
              <span>{t.forms.consentLabel}</span>
            </label>
            {fieldErrors.consent && (
              <p className="text-xs text-red-600 dark:text-red-400">{fieldErrors.consent}</p>
            )}
          </div>
        )}

        {submitError && (
          <div
            role="alert"
            className="p-3 rounded-lg bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-800 text-xs text-red-800 dark:text-red-200 flex items-center gap-2"
          >
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{submitError}</span>
          </div>
        )}

        <div className="flex items-center justify-between gap-3 pt-3 border-t border-slate-200 dark:border-slate-800">
          {step > 1 ? (
            <button
              type="button"
              onClick={() => setStep((s) => (s - 1) as 1 | 2 | 3 | 4)}
              className="min-h-[44px] px-4 rounded-lg border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-700 dark:text-slate-200"
            >
              {t.common.back}
            </button>
          ) : (
            <div />
          )}

          {step < 4 ? (
            <button
              type="button"
              onClick={handleNext}
              className="min-h-[44px] px-5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold"
            >
              {t.common.next}
            </button>
          ) : (
            <button
              type="submit"
              disabled={submitting || currentUser.role === 'visitor'}
              className="min-h-[44px] px-5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold disabled:opacity-50"
            >
              {submitting ? 'Submitting...' : t.common.submit}
            </button>
          )}
        </div>
      </form>
    </div>
  );
};
