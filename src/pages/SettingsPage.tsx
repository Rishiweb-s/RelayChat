import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AlertCircle, CheckCircle2 } from '../components/Icons';
import { WorkspaceLayout } from '../components/WorkspaceLayout';
import { Button } from '../components/Button';
import { useAuth } from '../context/AuthContext';
import { relayApi } from '../services/relayApi';

export function SettingsPage() {
  const { user, setDbUser, prefs, updatePrefs, signOutUser } = useAuth();
  const navigate = useNavigate();
  const [notice, setNotice] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const [savingKey, setSavingKey] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const persistPref = async (
    key: 'browserNotifications' | 'showMessagePreview' | 'soundEnabled',
    nextValue: boolean,
    label: string,
  ) => {
    setNotice(null);
    if (
      key === 'browserNotifications' &&
      nextValue &&
      typeof window !== 'undefined' &&
      'Notification' in window &&
      Notification.permission === 'default'
    ) {
      const permission = await Notification.requestPermission();
      if (permission !== 'granted') {
        setNotice({ kind: 'error', text: 'Browser notification permission was not granted.' });
        return;
      }
    }

    const previous = prefs[key];
    updatePrefs({ [key]: nextValue });

    if (!user) return;

    setSavingKey(key);
    try {
      const res = await relayApi.updateProfile({ [key]: nextValue });
      setDbUser(res.data.user);
      setNotice({ kind: 'ok', text: `${label} updated.` });
    } catch (err) {
      updatePrefs({ [key]: previous });
      setNotice({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Unable to save preference.',
      });
    } finally {
      setSavingKey(null);
    }
  };

  const handleSignOut = async () => {
    await signOutUser();
    navigate('/login');
  };

  const handleDeleteAccount = async () => {
    setDeleting(true);
    setNotice(null);
    try {
      await relayApi.deleteAccount();
      await signOutUser();
      navigate('/', { replace: true });
    } catch (err) {
      setNotice({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Unable to delete account.',
      });
      setDeleting(false);
    }
  };

  return (
    <WorkspaceLayout>
      <main className="flex-1 overflow-y-auto px-5 py-8 sm:px-8 lg:px-10">
        <div className="mx-auto max-w-2xl space-y-6">
          <div>
            <h1 className="font-display text-2xl font-semibold tracking-tight text-slate-950">
              Settings
            </h1>
            <p className="mt-1.5 text-sm text-slate-600">
              Control notification privacy and manage your active session.
            </p>
          </div>

          {notice && (
            <div
              role={notice.kind === 'error' ? 'alert' : 'status'}
              className={`flex items-start gap-2.5 rounded-lg border px-4 py-3 text-sm ${
                notice.kind === 'error'
                  ? 'border-rose-200 bg-rose-50 text-rose-800'
                  : 'border-emerald-200 bg-emerald-50 text-emerald-900'
              }`}
            >
              {notice.kind === 'error' ? (
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              ) : (
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              )}
              <span>{notice.text}</span>
            </div>
          )}

          <section className="divide-y divide-slate-200 overflow-hidden rounded-xl border border-slate-200 bg-white">
            <div className="px-6 py-4">
              <h2 className="font-display text-sm font-semibold text-slate-950">
                Notifications &amp; privacy
              </h2>
            </div>

            <div className="flex items-center justify-between gap-4 px-6 py-4">
              <div>
                <p className="text-sm font-medium text-slate-900">
                  Browser notifications
                </p>
                <p className="mt-0.5 text-xs text-slate-500">
                  Receive desktop alerts when new messages arrive.
                </p>
              </div>
              <button
                type="button"
                role="switch"
                disabled={savingKey === 'browserNotifications'}
                aria-checked={prefs.browserNotifications}
                aria-label="Toggle browser notifications"
                onClick={() =>
                  void persistPref(
                    'browserNotifications',
                    !prefs.browserNotifications,
                    'Browser notifications',
                  )
                }
                className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-2 disabled:opacity-50 ${
                  prefs.browserNotifications ? 'bg-blue-700' : 'bg-slate-200'
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`inline-block h-5 w-5 rounded-full bg-white shadow ${
                    prefs.browserNotifications ? 'translate-x-5' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>

            <div className="flex items-center justify-between gap-4 px-6 py-4">
              <div>
                <p className="text-sm font-medium text-slate-900">
                  Show message previews
                </p>
                <p className="mt-0.5 text-xs text-slate-500">
                  Turn off to hide private message text inside notification banners.
                </p>
              </div>
              <button
                type="button"
                role="switch"
                disabled={savingKey === 'showMessagePreview'}
                aria-checked={prefs.showMessagePreview}
                aria-label="Toggle message previews"
                onClick={() =>
                  void persistPref(
                    'showMessagePreview',
                    !prefs.showMessagePreview,
                    'Message previews',
                  )
                }
                className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-2 disabled:opacity-50 ${
                  prefs.showMessagePreview ? 'bg-blue-700' : 'bg-slate-200'
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`inline-block h-5 w-5 rounded-full bg-white shadow ${
                    prefs.showMessagePreview ? 'translate-x-5' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>

            <div className="flex items-center justify-between gap-4 px-6 py-4">
              <div>
                <p className="text-sm font-medium text-slate-900">
                  Notification sound
                </p>
                <p className="mt-0.5 text-xs text-slate-500">
                  Play a subtle chime for incoming messages.
                </p>
              </div>
              <button
                type="button"
                role="switch"
                disabled={savingKey === 'soundEnabled'}
                aria-checked={prefs.soundEnabled}
                aria-label="Toggle notification sound"
                onClick={() =>
                  void persistPref('soundEnabled', !prefs.soundEnabled, 'Notification sound')
                }
                className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-2 disabled:opacity-50 ${
                  prefs.soundEnabled ? 'bg-blue-700' : 'bg-slate-200'
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`inline-block h-5 w-5 rounded-full bg-white shadow ${
                    prefs.soundEnabled ? 'translate-x-5' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>
          </section>

          <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
            <div className="border-b border-slate-200 px-6 py-4">
              <h2 className="font-display text-sm font-semibold text-slate-950">
                Session &amp; account
              </h2>
            </div>

            <div className="flex flex-col gap-4 px-6 py-5 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="text-sm font-medium text-slate-900">
                  {user ? `Signed in as ${user.email}` : 'Not signed in'}
                </p>
                <p className="mt-0.5 text-xs text-slate-500">
                  {user
                    ? 'Signing out revokes your active server sessions and ends this login.'
                    : 'Sign in to manage account preferences.'}
                </p>
              </div>
              {user ? (
                <Button variant="secondary" onClick={() => void handleSignOut()}>
                  Sign out
                </Button>
              ) : (
                <Link
                  to="/login"
                  className="inline-flex min-h-10 items-center justify-center rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-950 hover:bg-slate-50"
                >
                  Sign in
                </Link>
              )}
            </div>

            {user && (
              <div className="border-t border-slate-100 px-6 py-5">
                {!confirmDelete ? (
                  <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <p className="text-sm font-medium text-slate-900">
                        Delete account
                      </p>
                      <p className="mt-0.5 text-xs text-slate-500">
                        Revokes all active sessions and anonymizes your account record.
                      </p>
                    </div>
                    <Button variant="danger" onClick={() => setConfirmDelete(true)}>
                      Delete account
                    </Button>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <p className="text-sm font-medium text-rose-800">
                      This action revokes your sessions and permanently anonymizes your profile.
                      Are you sure you want to continue?
                    </p>
                    <div className="flex items-center gap-3">
                      <Button
                        variant="danger"
                        disabled={deleting}
                        onClick={() => void handleDeleteAccount()}
                      >
                        {deleting ? 'Deleting…' : 'Confirm deletion'}
                      </Button>
                      <Button
                        variant="secondary"
                        disabled={deleting}
                        onClick={() => setConfirmDelete(false)}
                      >
                        Cancel
                      </Button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </section>
        </div>
      </main>
    </WorkspaceLayout>
  );
}
