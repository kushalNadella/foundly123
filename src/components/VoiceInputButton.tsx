import React, { useEffect, useRef, useState } from 'react';
import { Mic, MicOff } from 'lucide-react';
import { getLanguageMeta, type LanguageCode, type TranslationDictionary } from '../i18n/index.ts';

interface SpeechRecognitionEventLike {
  results: ArrayLike<ArrayLike<{ transcript: string }>>;
}

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  continuous: boolean;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
  onerror: ((ev: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

interface VoiceInputButtonProps {
  language: LanguageCode;
  t: TranslationDictionary;
  onTranscript: (text: string) => void;
  fieldLabel?: string;
  className?: string;
}

export const VoiceInputButton: React.FC<VoiceInputButtonProps> = ({
  language,
  t,
  onTranscript,
  fieldLabel,
  className = '',
}) => {
  const [listening, setListening] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);

  useEffect(() => {
    return () => {
      if (recognitionRef.current) {
        try {
          recognitionRef.current.stop();
        } catch {
          // ignore cleanup error
        }
      }
    };
  }, []);

  const handleToggle = () => {
    setNotice(null);
    if (listening && recognitionRef.current) {
      recognitionRef.current.stop();
      setListening(false);
      return;
    }

    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionLike;
      webkitSpeechRecognition?: new () => SpeechRecognitionLike;
    };
    const SpeechCtor = win.SpeechRecognition || win.webkitSpeechRecognition;

    if (!SpeechCtor) {
      setNotice(t.common.micUnsupported);
      return;
    }

    try {
      const recognition = new SpeechCtor();
      const meta = getLanguageMeta(language);
      recognition.lang = meta.speechLang;
      recognition.interimResults = false;
      recognition.maxAlternatives = 1;
      recognition.continuous = false;

      recognition.onresult = (event) => {
        const transcript = event.results?.[0]?.[0]?.transcript?.trim();
        if (transcript) {
          onTranscript(transcript);
        }
      };

      recognition.onerror = (event) => {
        setListening(false);
        if (event.error === 'not-allowed') {
          setNotice('Microphone permission denied. Please allow mic access or type instead.');
        } else {
          setNotice(t.common.micUnsupported);
        }
      };

      recognition.onend = () => {
        setListening(false);
      };

      recognitionRef.current = recognition;
      recognition.start();
      setListening(true);
    } catch {
      setListening(false);
      setNotice(t.common.micUnsupported);
    }
  };

  return (
    <div className={`relative inline-flex items-center ${className}`}>
      <button
        type="button"
        onClick={handleToggle}
        aria-label={
          listening
            ? t.common.micStop
            : `${t.common.micStart}${fieldLabel ? ` — ${fieldLabel}` : ''}`
        }
        aria-pressed={listening}
        title={listening ? t.common.micStop : t.common.micStart}
        className={`inline-flex items-center justify-center min-h-[40px] min-w-[40px] px-2.5 py-2 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 ${
          listening
            ? 'bg-red-600 text-white border-red-600 hover:bg-red-700'
            : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'
        }`}
      >
        {listening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
        <span className="sr-only md:not-sr-only md:ml-1.5">
          {listening ? t.common.micStop : 'Mic'}
        </span>
      </button>
      {notice && (
        <div
          role="status"
          className="absolute right-0 top-full mt-1.5 z-30 w-64 p-2.5 rounded-lg bg-slate-900 dark:bg-slate-800 text-white text-xs shadow-lg border border-slate-700"
        >
          {notice}
        </div>
      )}
    </div>
  );
};
