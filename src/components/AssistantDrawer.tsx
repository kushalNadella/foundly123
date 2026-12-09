import React, { useEffect, useRef, useState } from 'react';
import {
  AudioLines,
  MessageSquare,
  Send,
  ShieldCheck,
  Square,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { foundlyApi } from '../lib/api.ts';
import { getLanguageMeta, type LanguageCode, type TranslationDictionary } from '../i18n/index.ts';
import type { NavRoute } from './Navbar.tsx';
import { VoiceInputButton } from './VoiceInputButton.tsx';

interface AssistantDrawerProps {
  language: LanguageCode;
  t: TranslationDictionary;
  aiConfigured: boolean;
  activeRoute: NavRoute;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onNavigate: (route: NavRoute) => void;
}

interface ChatMessage {
  id: string;
  sender: 'user' | 'assistant';
  text: string;
  mode?: 'gemini_live' | 'built_in';
}

const QUICK_PROMPTS = [
  'How do I report a lost item?',
  'How does private verification work?',
  'Where are campus pickup desks?',
];

export const AssistantDrawer: React.FC<AssistantDrawerProps> = ({
  language,
  t,
  aiConfigured,
  activeRoute,
  open,
  onOpenChange,
  onNavigate,
}) => {
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [autoSpeak, setAutoSpeak] = useState(false);
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'welcome',
      sender: 'assistant',
      text: t.assistant.welcome,
    },
  ]);

  const scrollRef = useRef<HTMLDivElement | null>(null);
  const ttsSupported =
    typeof window !== 'undefined' && typeof window.speechSynthesis !== 'undefined';

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, open]);

  useEffect(() => {
    return () => {
      if (ttsSupported) {
        window.speechSynthesis.cancel();
      }
    };
  }, [ttsSupported]);

  const stopSpeaking = () => {
    if (ttsSupported) {
      window.speechSynthesis.cancel();
    }
    setSpeakingId(null);
  };

  const speakText = (msgId: string, text: string) => {
    if (!ttsSupported) return;
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    const meta = getLanguageMeta(language);
    utterance.lang = meta.speechLang;
    utterance.rate = 1;
    utterance.onend = () => setSpeakingId(null);
    utterance.onerror = () => setSpeakingId(null);
    setSpeakingId(msgId);
    window.speechSynthesis.speak(utterance);
  };

  const sendPrompt = async (rawText: string) => {
    const text = rawText.trim();
    if (!text || sending) return;

    const userMsg: ChatMessage = {
      id: `u_${Date.now()}`,
      sender: 'user',
      text,
    };
    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    setInput('');
    setSending(true);

    try {
      const res = await foundlyApi.askAssistant(
        text,
        language,
        activeRoute,
        nextHistory.map((m) => ({ sender: m.sender, text: m.text }))
      );
      const replyText = res.errorNotice ? `${res.errorNotice}\n\n${res.reply}` : res.reply;
      const assistantId = `a_${Date.now()}`;
      setMessages((prev) => [
        ...prev,
        {
          id: assistantId,
          sender: 'assistant',
          text: replyText,
          mode: res.mode,
        },
      ]);
      if (autoSpeak && ttsSupported) {
        speakText(assistantId, replyText);
      }
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          id: `a_err_${Date.now()}`,
          sender: 'assistant',
          text: 'Could not reach the assistant right now. Please visit the Help page or try again.',
        },
      ]);
    } finally {
      setSending(false);
    }
  };

  const handleSend = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    await sendPrompt(input);
  };

  return (
    <>
      {!open && (
        <button
          type="button"
          onClick={() => onOpenChange(true)}
          aria-label={t.assistant.buttonLabel}
          className="fixed bottom-4 right-4 z-40 min-h-[44px] px-4 py-2.5 rounded-xl bg-slate-900 dark:bg-blue-600 hover:bg-blue-800 dark:hover:bg-blue-500 text-white text-xs sm:text-sm font-semibold shadow-lg inline-flex items-center gap-2 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
        >
          <AudioLines className="w-4 h-4" />
          <span>{t.assistant.buttonLabel}</span>
        </button>
      )}

      {open && (
        <aside
          aria-label={t.assistant.title}
          className="fixed bottom-4 right-4 z-50 w-[calc(100vw-2rem)] sm:w-[400px] max-h-[82vh] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl shadow-2xl flex flex-col overflow-hidden"
        >
          <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <MessageSquare className="w-4 h-4 text-blue-700 dark:text-blue-400 shrink-0" />
                <h2 className="text-sm font-bold text-slate-950 dark:text-white truncate">
                  {t.assistant.title}
                </h2>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                {aiConfigured ? t.assistant.subtitleLive : t.assistant.subtitleDemo}
              </p>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {ttsSupported && (
                <button
                  type="button"
                  onClick={() => {
                    if (autoSpeak) {
                      stopSpeaking();
                    }
                    setAutoSpeak((v) => !v);
                  }}
                  aria-pressed={autoSpeak}
                  title={autoSpeak ? 'Turn off auto voice reply' : 'Read replies aloud'}
                  className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-[11px] font-medium transition-colors ${
                    autoSpeak
                      ? 'bg-blue-50 dark:bg-blue-950/60 border-blue-600 text-blue-800 dark:text-blue-200'
                      : 'bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  {autoSpeak ? (
                    <Volume2 className="w-3.5 h-3.5" />
                  ) : (
                    <VolumeX className="w-3.5 h-3.5" />
                  )}
                  <span>{autoSpeak ? 'Voice On' : 'Voice Off'}</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  stopSpeaking();
                  onOpenChange(false);
                }}
                aria-label="Close assistant"
                className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 dark:text-slate-400"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="px-4 py-2 bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 text-[11px] text-slate-600 dark:text-slate-400 flex items-start gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5 text-blue-700 dark:text-blue-400 shrink-0 mt-0.5" />
            <span>{t.assistant.privacyBanner}</span>
          </div>

          {/* Quick Starter Prompts + Shortcut Actions */}
          <div className="px-3.5 py-2.5 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-2">
            <div className="flex flex-wrap gap-1.5">
              {QUICK_PROMPTS.map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => sendPrompt(q)}
                  disabled={sending}
                  className="px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 hover:border-blue-500 text-[11px] font-medium text-slate-700 dark:text-slate-200 transition-colors text-left"
                >
                  {q}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-3 text-[11px] text-slate-500 dark:text-slate-400">
              <span>Jump to:</span>
              <button
                type="button"
                onClick={() => onNavigate('report_lost')}
                className="font-medium text-blue-700 dark:text-blue-400 hover:underline"
              >
                {t.nav.reportLost}
              </button>
              <button
                type="button"
                onClick={() => onNavigate('matches')}
                className="font-medium text-blue-700 dark:text-blue-400 hover:underline"
              >
                {t.nav.matches}
              </button>
              <button
                type="button"
                onClick={() => onNavigate('map')}
                className="font-medium text-blue-700 dark:text-blue-400 hover:underline"
              >
                {t.nav.map}
              </button>
            </div>
          </div>

          <div
            ref={scrollRef}
            className="flex-1 overflow-y-auto p-4 space-y-3 min-h-[200px] max-h-[320px]"
          >
            {messages.map((msg) => (
              <div
                key={msg.id}
                className={`p-3 rounded-xl text-xs leading-relaxed whitespace-pre-wrap ${
                  msg.sender === 'user'
                    ? 'ml-8 bg-blue-700 text-white'
                    : 'mr-4 bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100 space-y-2'
                }`}
              >
                <div>{msg.text}</div>
                {msg.sender === 'assistant' && ttsSupported && (
                  <div className="flex items-center justify-end pt-1 border-t border-slate-200/70 dark:border-slate-700/70">
                    {speakingId === msg.id ? (
                      <button
                        type="button"
                        onClick={stopSpeaking}
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-red-700 dark:text-red-300 hover:underline"
                      >
                        <Square className="w-3 h-3" />
                        <span>Stop audio</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => speakText(msg.id, msg.text)}
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-blue-700 dark:text-blue-300 hover:underline"
                      >
                        <Volume2 className="w-3 h-3" />
                        <span>Listen</span>
                      </button>
                    )}
                  </div>
                )}
              </div>
            ))}
            {sending && (
              <div className="mr-4 p-3 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs text-slate-500 dark:text-slate-400">
                Thinking...
              </div>
            )}
          </div>

          <form
            onSubmit={handleSend}
            className="p-3 border-t border-slate-200 dark:border-slate-800 flex items-center gap-1.5 bg-white dark:bg-slate-900"
          >
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={t.assistant.placeholder}
              aria-label={t.assistant.placeholder}
              className="flex-1 min-h-[40px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100"
            />
            <VoiceInputButton
              language={language}
              t={t}
              fieldLabel="Voice assistant microphone"
              onTranscript={(txt) => {
                setInput(txt);
                sendPrompt(txt);
              }}
            />
            <button
              type="submit"
              disabled={sending || !input.trim()}
              aria-label="Send message"
              className="min-h-[40px] min-w-[40px] rounded-lg bg-blue-700 hover:bg-blue-800 text-white flex items-center justify-center disabled:opacity-50"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>
        </aside>
      )}
    </>
  );
};
