import React, { useState } from 'react';
import { AlertTriangle, KeyRound, Lock, LogOut, ShieldCheck, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export const AuthModal: React.FC = () => {
  const {
    authModalOpen,
    closeAuthModal,
    authenticated,
    user,
    domain,
    usingDefaultPassword,
    login,
    logout,
    changePassword,
  } = useAuth();

  const [username, setUsername] = useState('admin');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [curPwd, setCurPwd] = useState('');
  const [newPwd, setNewPwd] = useState('');
  const [pwdMsg, setPwdMsg] = useState<{ ok: boolean; text: string } | null>(null);

  if (!authModalOpen) return null;

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    const res = await login(username, password);
    setSubmitting(false);
    if (res.ok) {
      setPassword('');
      closeAuthModal();
    } else {
      setError(res.message || 'Sign in failed.');
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwdMsg(null);
    const res = await changePassword(curPwd, newPwd);
    setPwdMsg({ ok: res.ok, text: res.message || (res.ok ? 'Password updated.' : 'Update failed.') });
    if (res.ok) {
      setCurPwd('');
      setNewPwd('');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-sm overflow-y-auto"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) closeAuthModal();
      }}
    >
      <div className="w-full max-w-md my-auto rounded-2xl border border-slate-200 dark:border-lab-border bg-white dark:bg-lab-panel shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-lab-border">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-emerald-500/15 text-emerald-500 flex items-center justify-center">
              {authenticated ? <ShieldCheck className="w-5 h-5" /> : <Lock className="w-5 h-5" />}
            </div>
            <div>
              <h2 className="text-sm font-semibold">
                {authenticated ? 'Administrator Account & Security' : 'Administrator Sign In'}
              </h2>
              <p className="text-[11px] text-slate-500 font-mono">{domain}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={closeAuthModal}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-lab-card"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 max-h-[80vh] overflow-y-auto">
          {!authenticated ? (
            <>
              <div className="rounded-xl bg-slate-50 dark:bg-lab-bg border border-slate-200 dark:border-lab-border p-3 text-xs text-slate-600 dark:text-slate-300 leading-relaxed space-y-1">
                <div className="font-semibold text-slate-800 dark:text-slate-100">
                  Open Public Mode · Optional Admin Sync
                </div>
                <p>
                  All public embedded tools work immediately with browser local storage. Sign in as administrator to unlock SQLite cloud preset sync and the Private Vault.
                </p>
              </div>

              <form onSubmit={handleLogin} className="space-y-3">
                <div>
                  <label className="block text-xs font-medium mb-1 text-slate-600 dark:text-slate-300">
                    Admin Username
                  </label>
                  <input
                    type="text"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-lab-border bg-white dark:bg-lab-bg focus:outline-none focus:ring-2 focus:ring-emerald-500/50"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1 text-slate-600 dark:text-slate-300">
                    Admin Password
                  </label>
                  <input
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter administrator password"
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-lab-border bg-white dark:bg-lab-bg focus:outline-none focus:ring-2 focus:ring-emerald-500/50"
                    autoFocus
                    required
                  />
                </div>
                {error && (
                  <div className="text-xs text-rose-500 bg-rose-500/10 border border-rose-500/20 rounded-lg px-3 py-2">
                    {error}
                  </div>
                )}
                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-sm font-medium transition-colors"
                >
                  {submitting ? 'Signing in...' : 'Sign In as Admin & Enable Cloud Sync'}
                </button>
              </form>
            </>
          ) : (
            <>
              <div className="flex items-center justify-between rounded-xl bg-emerald-500/10 border border-emerald-500/25 p-3.5">
                <div>
                  <div className="text-xs text-emerald-600 dark:text-emerald-400 font-medium">
                    Authenticated via HttpOnly Session
                  </div>
                  <div className="text-sm font-semibold mt-0.5 font-mono">
                    {user?.username}{' '}
                    <span className="text-xs font-normal text-slate-500">({user?.role})</span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    await logout();
                    closeAuthModal();
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-500/15 text-rose-500 hover:bg-rose-500/25 text-xs font-medium transition-colors"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  Sign Out
                </button>
              </div>

              {usingDefaultPassword && (
                <div className="flex items-start gap-2 rounded-xl bg-amber-500/10 border border-amber-500/30 p-3 text-xs text-amber-700 dark:text-amber-300">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>
                    You are still using the default administrator password. Please update it below before exposing this instance publicly.
                  </span>
                </div>
              )}

              <form onSubmit={handleChangePassword} className="space-y-2.5 pt-2 border-t border-slate-200 dark:border-lab-border">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200">
                  <KeyRound className="w-3.5 h-3.5 text-cyan-500" />
                  Change Administrator Password
                </div>
                <input
                  type="password"
                  value={curPwd}
                  onChange={(e) => setCurPwd(e.target.value)}
                  placeholder="Current administrator password"
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-lab-border bg-white dark:bg-lab-bg focus:outline-none focus:ring-2 focus:ring-emerald-500/50"
                  required
                />
                <input
                  type="password"
                  value={newPwd}
                  onChange={(e) => setNewPwd(e.target.value)}
                  placeholder="New administrator password (min 8 chars)"
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-lab-border bg-white dark:bg-lab-bg focus:outline-none focus:ring-2 focus:ring-emerald-500/50"
                  required
                />
                {pwdMsg && (
                  <div
                    className={`text-xs px-3 py-2 rounded-lg ${
                      pwdMsg.ok
                        ? 'bg-emerald-500/10 text-emerald-500'
                        : 'bg-rose-500/10 text-rose-500'
                    }`}
                  >
                    {pwdMsg.text}
                  </div>
                )}
                <button
                  type="submit"
                  className="w-full py-2 rounded-lg bg-slate-800 dark:bg-slate-700 hover:bg-slate-700 dark:hover:bg-slate-600 text-white text-xs font-medium transition-colors"
                >
                  Update Admin Password
                </button>
              </form>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
