import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { AlertCircle, CheckCircle2 } from '../components/Icons';
import { WorkspaceLayout } from '../components/WorkspaceLayout';
import { Avatar } from '../components/Avatar';
import { Button } from '../components/Button';
import { useAuth } from '../context/AuthContext';
import { relayApi } from '../services/relayApi';
import { profileFormSchema, type ProfileFormValues } from '../utils/validation';

export function ProfilePage() {
  const { user, dbUser, setDbUser } = useAuth();
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const [saving, setSaving] = useState(false);

  const {
    register,
    handleSubmit,
    reset,
    watch,
    formState: { errors },
  } = useForm<ProfileFormValues>({
    resolver: zodResolver(profileFormSchema),
    defaultValues: {
      displayName: dbUser?.displayName || user?.displayName || '',
      username: dbUser?.username || '',
      bio: dbUser?.bio || '',
    },
  });

  useEffect(() => {
    if (dbUser) {
      reset({
        displayName: dbUser.displayName,
        username: dbUser.username,
        bio: dbUser.bio,
      });
    }
  }, [dbUser, reset]);

  const bioLength = (watch('bio') ?? '').length;

  const onSubmit = async (values: ProfileFormValues) => {
    setFeedback(null);
    setSaving(true);
    try {
      const res = await relayApi.updateProfile({
        displayName: values.displayName,
        username: values.username,
        bio: values.bio,
      });
      setDbUser(res.data.user);
      setFeedback({ kind: 'ok', text: 'Profile saved to your account.' });
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Unable to save profile changes.',
      });
    } finally {
      setSaving(false);
    }
  };

  if (!user) {
    return (
      <WorkspaceLayout>
        <div className="flex flex-1 items-center justify-center p-6">
          <div className="max-w-md rounded-xl border border-slate-200 bg-white p-8 text-center">
            <h1 className="font-display text-xl font-semibold text-slate-950">
              Sign in to edit your profile
            </h1>
            <p className="mt-2 text-sm text-slate-600">
              Your display name, handle, and bio are linked to your verified account.
            </p>
            <Link
              to="/login"
              className="mt-6 inline-flex min-h-10 items-center justify-center rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-950 hover:bg-slate-50"
            >
              Sign in
            </Link>
          </div>
        </div>
      </WorkspaceLayout>
    );
  }

  return (
    <WorkspaceLayout>
      <main className="flex-1 overflow-y-auto px-5 py-8 sm:px-8 lg:px-10">
        <div className="mx-auto max-w-2xl">
          <h1 className="font-display text-2xl font-semibold tracking-tight text-slate-950">
            Profile
          </h1>
          <p className="mt-1.5 text-sm text-slate-600">
            Manage how other people identify you in private conversations.
          </p>

          <section className="mt-8 rounded-xl border border-slate-200 bg-white p-6 sm:p-8">
            <div className="flex items-center gap-4 border-b border-slate-100 pb-6">
              <Avatar
                name={dbUser?.displayName || user.displayName || user.email}
                src={dbUser?.avatarUrl || user.photoURL}
                size="lg"
              />
              <div className="min-w-0">
                <p className="truncate text-base font-semibold text-slate-950">
                  {dbUser?.displayName || user.displayName || 'Account'}
                </p>
                <p className="truncate text-sm text-slate-500">{user.email}</p>
              </div>
            </div>

            {feedback && (
              <div
                role={feedback.kind === 'error' ? 'alert' : 'status'}
                className={`mt-6 flex items-start gap-2.5 rounded-lg border p-3 text-sm ${
                  feedback.kind === 'error'
                    ? 'border-rose-200 bg-rose-50 text-rose-800'
                    : 'border-emerald-200 bg-emerald-50 text-emerald-900'
                }`}
              >
                {feedback.kind === 'error' ? (
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                ) : (
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                )}
                <span>{feedback.text}</span>
              </div>
            )}

            <form
              onSubmit={handleSubmit(onSubmit)}
              className="mt-6 space-y-5"
              noValidate
            >
              <div>
                <label
                  htmlFor="profile-display-name"
                  className="block text-sm font-medium text-slate-800"
                >
                  Display name
                </label>
                <input
                  id="profile-display-name"
                  type="text"
                  {...register('displayName')}
                  className="mt-1.5 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
                />
                {errors.displayName && (
                  <p role="alert" className="mt-1.5 text-xs text-rose-700">
                    {errors.displayName.message}
                  </p>
                )}
              </div>

              <div>
                <label
                  htmlFor="profile-username"
                  className="block text-sm font-medium text-slate-800"
                >
                  Username
                </label>
                <input
                  id="profile-username"
                  type="text"
                  {...register('username')}
                  className="mt-1.5 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 font-mono text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
                />
                <p className="mt-1.5 text-xs text-slate-500">
                  3–30 characters using letters, numbers, or underscores.
                </p>
                {errors.username && (
                  <p role="alert" className="mt-1 text-xs text-rose-700">
                    {errors.username.message}
                  </p>
                )}
              </div>

              <div>
                <div className="flex items-center justify-between">
                  <label
                    htmlFor="profile-bio"
                    className="block text-sm font-medium text-slate-800"
                  >
                    Bio
                  </label>
                  <span className="font-mono text-xs text-slate-400 tabular-nums">
                    {bioLength} / 160
                  </span>
                </div>
                <textarea
                  id="profile-bio"
                  rows={3}
                  placeholder="Optional short note shown in your profile"
                  {...register('bio')}
                  className="mt-1.5 w-full resize-none rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
                />
                {errors.bio && (
                  <p role="alert" className="mt-1 text-xs text-rose-700">
                    {errors.bio.message}
                  </p>
                )}
              </div>

              <div className="flex justify-end pt-2">
                <Button type="submit" size="md" disabled={saving}>
                  {saving ? 'Saving…' : 'Save profile'}
                </Button>
              </div>
            </form>
          </section>
        </div>
      </main>
    </WorkspaceLayout>
  );
}
