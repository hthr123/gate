import { FormEvent, useEffect, useState } from 'react';
import { signInWithCustomToken } from 'firebase/auth';
import { CheckCircle2, Loader2, ShieldCheck } from 'lucide-react';
import { auth } from '../lib/firebase';

interface InviteDetails {
  email: string;
  displayName: string | null;
  role: string;
  companyName: string;
}

function tokenFromPath(): string {
  const match = /^\/invite\/([A-Za-z0-9_-]{43})\/?$/.exec(window.location.pathname);
  return match ? match[1] : '';
}

export function AcceptInviteView() {
  const token = tokenFromPath();
  const [loadingInvite, setLoadingInvite] = useState(true);
  const [invite, setInvite] = useState<InviteDetails | null>(null);
  const [loadError, setLoadError] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [accepted, setAccepted] = useState(false);

  useEffect(() => {
    if (!token) {
      setLoadError('This invitation link is incomplete.');
      setLoadingInvite(false);
      return;
    }
    fetch(`/api/invites/${token}`)
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || 'This invitation is invalid or has already been used.');
        setInvite(data);
      })
      .catch((err) => setLoadError(err instanceof Error ? err.message : 'Unable to load this invitation.'))
      .finally(() => setLoadingInvite(false));
  }, [token]);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (password.length < 8) {
      setSubmitError('Choose a password of at least 8 characters.');
      return;
    }
    if (password !== confirmPassword) {
      setSubmitError('Passwords do not match.');
      return;
    }
    setSubmitting(true);
    setSubmitError('');
    try {
      const response = await fetch(`/api/invites/${token}/accept`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Unable to accept this invitation.');
      await signInWithCustomToken(auth, data.customToken);
      setAccepted(true);
      setTimeout(() => { window.location.href = '/'; }, 1200);
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Unable to accept this invitation.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center p-6 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      <div className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-7 shadow-sm space-y-6">
        <div className="inline-flex items-center gap-2 text-blue-600 dark:text-blue-400">
          <ShieldCheck className="h-5 w-5" />
          <span className="font-mono text-xs font-semibold uppercase tracking-wider">Watchpost Dispatch</span>
        </div>

        {loadingInvite && (
          <div className="flex items-center gap-2 text-sm text-slate-500">
            <Loader2 className="h-4 w-4 animate-spin" /> Loading your invitation...
          </div>
        )}

        {!loadingInvite && loadError && (
          <div className="p-3 rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 text-sm text-red-700 dark:text-red-300">
            {loadError}
          </div>
        )}

        {!loadingInvite && invite && !accepted && (
          <>
            <div>
              <h1 className="font-display text-2xl font-bold tracking-tight">Set your password</h1>
              <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
                You've been invited to <strong>{invite.companyName}</strong> as a{' '}
                <strong>{invite.role.replaceAll('_', ' ')}</strong>. Set a password for{' '}
                <strong>{invite.email}</strong> to finish joining.
              </p>
            </div>
            {submitError && (
              <div className="p-3 rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 text-xs text-red-700 dark:text-red-300">
                {submitError}
              </div>
            )}
            <form onSubmit={handleSubmit} className="space-y-3">
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Choose a password"
                autoComplete="new-password"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
              <input
                type="password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Confirm password"
                autoComplete="new-password"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
              <button
                type="submit"
                disabled={submitting}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 rounded-lg text-sm font-medium bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-60 transition-colors"
              >
                {submitting ? 'Setting up your account...' : 'Accept invitation'}
              </button>
            </form>
          </>
        )}

        {accepted && (
          <div className="flex items-center gap-2 text-sm text-emerald-600 dark:text-emerald-400">
            <CheckCircle2 className="h-5 w-5" /> You're all set — taking you to your dashboard...
          </div>
        )}
      </div>
    </div>
  );
}
