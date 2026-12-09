import React, { useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  LogIn,
  Mail,
  Phone,
  Shield,
  UserPlus,
} from 'lucide-react';
import { foundlyApi } from '../lib/api.ts';
import { signInWithGoogle } from '../lib/firebase.ts';
import type { DemoUserProfile } from '../shared/types.ts';

interface AuthPageProps {
  productName: string;
  coordinatorExists: boolean;
  onAuthenticated: (user: DemoUserProfile, coordinatorExists: boolean) => Promise<void>;
  onBack: () => void;
}

type AuthMode = 'signin' | 'register' | 'forgot';

export const AuthPage: React.FC<AuthPageProps> = ({
  productName,
  coordinatorExists,
  onAuthenticated,
  onBack,
}) => {
  const [mode, setMode] = useState<AuthMode>('signin');
  const [displayName, setDisplayName] = useState('');
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [affiliation, setAffiliation] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [claimCoordinator, setClaimCoordinator] = useState(false);
  const [coordinatorPasscode, setCoordinatorPasscode] = useState('');

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfoMessage(null);
    setBusy(true);

    try {
      if (mode === 'signin') {
        const res = await foundlyApi.login({
          identifier: identifier.trim(),
          password,
        });
        await onAuthenticated(res.user, res.coordinatorExists);
        return;
      }

      if (mode === 'register') {
        const res = await foundlyApi.register({
          displayName: displayName.trim(),
          identifier: identifier.trim(),
          password,
          affiliation: affiliation.trim() || undefined,
          claimCoordinator,
          coordinatorPasscode: claimCoordinator ? coordinatorPasscode.trim() : undefined,
        });
        await onAuthenticated(res.user, res.coordinatorExists);
        return;
      }

      if (mode === 'forgot') {
        const res = await foundlyApi.forgotPassword(identifier.trim());
        setInfoMessage(res.message);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to complete request.');
    } finally {
      setBusy(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setError(null);
    setBusy(true);
    try {
      await signInWithGoogle();
      onBack();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Google sign-in popup was closed or blocked.'
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="max-w-md mx-auto py-4 sm:py-8 space-y-5">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white"
      >
        <ArrowLeft className="w-4 h-4" />
        <span>Back to {productName}</span>
      </button>

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 sm:p-7 space-y-6 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
        <div className="space-y-1.5">
          <h1 className="text-2xl font-bold tracking-tight text-slate-950 dark:text-white">
            {mode === 'signin'
              ? `Sign in to ${productName}`
              : mode === 'register'
              ? 'Create your account'
              : 'Reset account access'}
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300">
            {mode === 'signin'
              ? 'Use your mobile number or email and password to post reports and track claims.'
              : mode === 'register'
              ? 'Register with your 10-digit mobile number or email address.'
              : 'Enter the mobile number or email linked to your account.'}
          </p>
        </div>

        {/* Mode Switch Tabs */}
        <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs font-semibold">
          <button
            type="button"
            onClick={() => {
              setMode('signin');
              setError(null);
              setInfoMessage(null);
            }}
            className={`min-h-[38px] rounded-lg transition-colors flex items-center justify-center gap-1.5 ${
              mode === 'signin'
                ? 'bg-white dark:bg-slate-800 text-slate-950 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <LogIn className="w-3.5 h-3.5" />
            <span>Sign In</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('register');
              setError(null);
              setInfoMessage(null);
            }}
            className={`min-h-[38px] rounded-lg transition-colors flex items-center justify-center gap-1.5 ${
              mode === 'register'
                ? 'bg-white dark:bg-slate-800 text-slate-950 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <UserPlus className="w-3.5 h-3.5" />
            <span>Create Account</span>
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {mode === 'register' && (
            <div>
              <label
                htmlFor="auth-fullname"
                className="block text-xs font-semibold text-slate-800 dark:text-slate-200 mb-1.5"
              >
                Full name *
              </label>
              <input
                id="auth-fullname"
                type="text"
                required
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="Enter your name"
                autoComplete="name"
                className="w-full min-h-[44px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100 focus:outline-2 focus:outline-blue-600"
              />
            </div>
          )}

          <div>
            <label
              htmlFor="auth-identifier"
              className="block text-xs font-semibold text-slate-800 dark:text-slate-200 mb-1.5"
            >
              Mobile number or email *
            </label>
            <div className="relative">
              <div className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none flex items-center">
                {identifier.includes('@') ? (
                  <Mail className="w-4 h-4" />
                ) : (
                  <Phone className="w-4 h-4" />
                )}
              </div>
              <input
                id="auth-identifier"
                type="text"
                required
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                placeholder="10-digit mobile number or email"
                autoComplete="username"
                className="w-full min-h-[44px] pl-9 pr-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100 focus:outline-2 focus:outline-blue-600"
              />
            </div>
          </div>

          {mode !== 'forgot' && (
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label
                  htmlFor="auth-password"
                  className="block text-xs font-semibold text-slate-800 dark:text-slate-200"
                >
                  Password *
                </label>
                {mode === 'signin' && (
                  <button
                    type="button"
                    onClick={() => {
                      setMode('forgot');
                      setError(null);
                    }}
                    className="text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline"
                  >
                    Forgot password?
                  </button>
                )}
              </div>
              <div className="relative">
                <input
                  id="auth-password"
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={mode === 'register' ? 'At least 6 characters' : 'Enter password'}
                  autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
                  className="w-full min-h-[44px] pl-3 pr-10 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100 focus:outline-2 focus:outline-blue-600"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>
          )}

          {mode === 'register' && (
            <>
              <div>
                <label
                  htmlFor="auth-affiliation"
                  className="block text-xs font-semibold text-slate-800 dark:text-slate-200 mb-1.5"
                >
                  Campus, organization, or city (optional)
                </label>
                <input
                  id="auth-affiliation"
                  type="text"
                  value={affiliation}
                  onChange={(e) => setAffiliation(e.target.value)}
                  placeholder="e.g. Hyderabad, Computer Science Dept"
                  className="w-full min-h-[42px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100"
                />
              </div>

              <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 space-y-2.5 text-xs">
                <label className="flex items-start gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={claimCoordinator}
                    onChange={(e) => setClaimCoordinator(e.target.checked)}
                    className="mt-0.5 w-4 h-4 rounded border-slate-300 text-blue-700 focus:ring-blue-600"
                  />
                  <span className="text-slate-700 dark:text-slate-300 leading-snug">
                    <strong className="text-slate-950 dark:text-white inline-flex items-center gap-1">
                      <Shield className="w-3.5 h-3.5 text-blue-700 dark:text-blue-400" />
                      Register as Coordinator
                    </strong>
                    <span className="block text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                      {!coordinatorExists
                        ? 'No Coordinator exists yet — first account can set up the Coordinator Desk.'
                        : 'Requires the server Coordinator Passcode.'}
                    </span>
                  </span>
                </label>

                {claimCoordinator && coordinatorExists && (
                  <input
                    type="password"
                    value={coordinatorPasscode}
                    onChange={(e) => setCoordinatorPasscode(e.target.value)}
                    placeholder="Enter Coordinator Passcode"
                    className="w-full min-h-[38px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                  />
                )}
              </div>
            </>
          )}

          {error && (
            <div
              role="alert"
              className="p-3 rounded-lg bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-800 text-xs text-red-800 dark:text-red-200 flex items-start gap-2"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {infoMessage && (
            <div
              role="status"
              className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-900 dark:text-emerald-200 flex items-start gap-2"
            >
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{infoMessage}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={busy}
            className="w-full min-h-[44px] px-4 rounded-lg bg-blue-700 hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 disabled:opacity-60 transition-colors"
          >
            {mode === 'forgot' ? <KeyRound className="w-4 h-4" /> : null}
            <span>
              {busy
                ? 'Please wait...'
                : mode === 'signin'
                ? 'Sign In'
                : mode === 'register'
                ? 'Create Account'
                : 'Request Recovery Info'}
            </span>
          </button>

          {mode === 'forgot' && (
            <button
              type="button"
              onClick={() => {
                setMode('signin');
                setError(null);
                setInfoMessage(null);
              }}
              className="w-full text-center text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline"
            >
              Back to Sign In
            </button>
          )}
        </form>

        <div className="relative flex items-center py-1">
          <div className="flex-grow border-t border-slate-200 dark:border-slate-800" />
          <span className="shrink mx-3 text-[11px] uppercase tracking-wider text-slate-400">
            or
          </span>
          <div className="flex-grow border-t border-slate-200 dark:border-slate-800" />
        </div>

        <button
          type="button"
          disabled={busy}
          onClick={handleGoogleSignIn}
          className="w-full min-h-[42px] px-4 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-100 text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 disabled:opacity-60 transition-colors"
        >
          <span>Continue with Google</span>
        </button>
      </div>
    </div>
  );
};
