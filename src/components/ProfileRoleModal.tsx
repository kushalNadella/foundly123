import React, { useState } from 'react';
import {
  CheckCircle2,
  KeyRound,
  LogIn,
  LogOut,
  Shield,
  UserCheck,
  X,
} from 'lucide-react';
import { foundlyApi } from '../lib/api.ts';
import { signInWithGoogle, signOutFirebase } from '../lib/firebase.ts';
import type { TranslationDictionary } from '../i18n/index.ts';
import type { DemoUserProfile } from '../shared/types.ts';

interface ProfileRoleModalProps {
  open: boolean;
  onClose: () => void;
  currentUser: DemoUserProfile;
  coordinatorExists: boolean;
  cloudConnectedEmail: string | null;
  t: TranslationDictionary;
  onOpenAuthPage: () => void;
  onSessionUpdated: (user: DemoUserProfile, coordinatorExists: boolean) => Promise<void>;
  onSignedOut: () => Promise<void>;
}

export const ProfileRoleModal: React.FC<ProfileRoleModalProps> = ({
  open,
  onClose,
  currentUser,
  coordinatorExists,
  cloudConnectedEmail,
  t,
  onOpenAuthPage,
  onSessionUpdated,
  onSignedOut,
}) => {
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const [showCoordClaim, setShowCoordClaim] = useState(false);
  const [coordPasscode, setCoordPasscode] = useState('');

  const [showChangePassword, setShowChangePassword] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');

  if (!open) return null;

  const isSignedIn = currentUser.role !== 'visitor';
  const isLocalPasswordAccount = isSignedIn && !cloudConnectedEmail;

  const handleGoogleSignIn = async () => {
    setAuthError(null);
    setAuthBusy(true);
    try {
      await signInWithGoogle();
      onClose();
    } catch (err) {
      setAuthError(
        err instanceof Error
          ? err.message
          : 'Google sign-in popup was closed or blocked.'
      );
    } finally {
      setAuthBusy(false);
    }
  };

  const handleSignOut = async () => {
    setAuthError(null);
    setSuccessMsg(null);
    setAuthBusy(true);
    try {
      if (cloudConnectedEmail) {
        await signOutFirebase();
      } else {
        foundlyApi.logout();
      }
      await onSignedOut();
      onClose();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Unable to sign out cleanly.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleClaimCoordinator = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setSuccessMsg(null);
    setAuthBusy(true);
    try {
      const res = await foundlyApi.claimCoordinator(coordPasscode.trim() || undefined);
      setShowCoordClaim(false);
      setCoordPasscode('');
      setSuccessMsg('Coordinator access enabled for this account.');
      await onSessionUpdated(res.user, res.coordinatorExists);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Unable to enable Coordinator access.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handlePasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setSuccessMsg(null);
    setAuthBusy(true);
    try {
      await foundlyApi.changePassword(currentPassword, newPassword);
      setCurrentPassword('');
      setNewPassword('');
      setShowChangePassword(false);
      setSuccessMsg('Password updated successfully.');
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Unable to change password.');
    } finally {
      setAuthBusy(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="role-modal-title"
      className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4"
    >
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-md w-full p-5 sm:p-6 space-y-5 shadow-xl max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between gap-2">
          <h2 id="role-modal-title" className="text-lg font-bold text-slate-950 dark:text-white">
            Account & Access
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close account dialog"
            className="p-2 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {isSignedIn ? (
          <div className="space-y-4">
            <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-1.5 text-xs">
              <div className="flex items-center gap-2 font-bold text-sm text-slate-950 dark:text-white">
                {currentUser.role === 'coordinator' ? (
                  <Shield className="w-4 h-4 text-blue-700 dark:text-blue-400" />
                ) : (
                  <UserCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                )}
                <span>{currentUser.name}</span>
              </div>
              {(currentUser.identifier || cloudConnectedEmail) && (
                <div className="font-mono text-slate-600 dark:text-slate-300">
                  {cloudConnectedEmail || currentUser.identifier}
                </div>
              )}
              <div className="text-slate-600 dark:text-slate-400">
                Role: <strong className="text-slate-900 dark:text-white">{t.roles[currentUser.role]}</strong> · {currentUser.affiliation}
              </div>
            </div>

            {isLocalPasswordAccount && currentUser.role !== 'coordinator' && (
              <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 space-y-2.5 text-xs">
                <button
                  type="button"
                  onClick={() => setShowCoordClaim((v) => !v)}
                  className="font-semibold text-blue-700 dark:text-blue-400 inline-flex items-center gap-1.5 hover:underline"
                >
                  <Shield className="w-3.5 h-3.5" />
                  <span>
                    {coordinatorExists
                      ? 'Activate Coordinator access with passcode'
                      : 'Set up as primary Coordinator'}
                  </span>
                </button>
                {showCoordClaim && (
                  <form onSubmit={handleClaimCoordinator} className="space-y-2">
                    {coordinatorExists && (
                      <input
                        type="password"
                        value={coordPasscode}
                        onChange={(e) => setCoordPasscode(e.target.value)}
                        placeholder="Enter Coordinator Passcode"
                        className="w-full min-h-[38px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
                      />
                    )}
                    <button
                      type="submit"
                      disabled={authBusy}
                      className="px-3.5 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white font-semibold"
                    >
                      Confirm Coordinator Role
                    </button>
                  </form>
                )}
              </div>
            )}

            {isLocalPasswordAccount && (
              <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 space-y-2.5 text-xs">
                <button
                  type="button"
                  onClick={() => setShowChangePassword((v) => !v)}
                  className="font-semibold text-slate-800 dark:text-slate-200 inline-flex items-center gap-1.5 hover:underline"
                >
                  <KeyRound className="w-3.5 h-3.5" />
                  <span>Change password</span>
                </button>
                {showChangePassword && (
                  <form onSubmit={handlePasswordChange} className="space-y-2">
                    <input
                      type="password"
                      required
                      value={currentPassword}
                      onChange={(e) => setCurrentPassword(e.target.value)}
                      placeholder="Current password"
                      className="w-full min-h-[38px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
                    />
                    <input
                      type="password"
                      required
                      minLength={6}
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="New password (6+ characters)"
                      className="w-full min-h-[38px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
                    />
                    <button
                      type="submit"
                      disabled={authBusy}
                      className="px-3.5 py-2 rounded-lg bg-slate-900 dark:bg-blue-700 text-white font-semibold"
                    >
                      Save new password
                    </button>
                  </form>
                )}
              </div>
            )}

            {successMsg && (
              <p className="text-xs text-emerald-700 dark:text-emerald-300 flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{successMsg}</span>
              </p>
            )}
            {authError && (
              <p className="text-xs text-red-700 dark:text-red-300">{authError}</p>
            )}

            <button
              type="button"
              disabled={authBusy}
              onClick={handleSignOut}
              className="w-full min-h-[42px] rounded-lg border border-slate-300 dark:border-slate-700 text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <LogOut className="w-4 h-4" />
              <span>{authBusy ? 'Signing out...' : 'Sign out'}</span>
            </button>
          </div>
        ) : (
          <div className="space-y-3 text-xs sm:text-sm">
            <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
              Sign in with your mobile number or email and password to report lost or found items, verify ownership, and manage returns.
            </p>
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenAuthPage();
              }}
              className="w-full min-h-[44px] rounded-lg bg-blue-700 hover:bg-blue-800 text-white font-semibold inline-flex items-center justify-center gap-2"
            >
              <LogIn className="w-4 h-4" />
              <span>Sign in with Mobile / Email</span>
            </button>
            <button
              type="button"
              disabled={authBusy}
              onClick={handleGoogleSignIn}
              className="w-full min-h-[42px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-100 font-semibold inline-flex items-center justify-center gap-2 disabled:opacity-60"
            >
              <span>{authBusy ? 'Connecting Google...' : 'Continue with Google'}</span>
            </button>
            {authError && (
              <p className="text-xs text-red-700 dark:text-red-300">{authError}</p>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
