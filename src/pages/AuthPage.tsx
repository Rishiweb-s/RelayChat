import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AlertCircle, ArrowRight, ShieldCheck } from '../components/Icons';
import { PublicHeader } from '../components/PublicHeader';
import { Button } from '../components/Button';
import { useAuth } from '../context/AuthContext';

interface AuthPageProps {
  mode: 'login' | 'register';
}

export function AuthPage({ mode }: AuthPageProps) {
  const { user, loading, error, clearError, signIn } = useAuth();
  const [submitting, setSubmitting] = useState(false);
  const navigate = useNavigate();

  useEffect(() => {
    clearError();
  }, [mode, clearError]);

  useEffect(() => {
    if (!loading && user) {
      navigate('/app', { replace: true });
    }
  }, [loading, user, navigate]);

  const handleGoogleAuth = async () => {
    setSubmitting(true);
    const ok = await signIn();
    setSubmitting(false);
    if (ok) {
      navigate('/app', { replace: true });
    }
  };

  const isRegister = mode === 'register';

  return (
    <div className="flex min-h-screen flex-col bg-[#F8FAFC] text-slate-900">
      <PublicHeader />

      <main className="flex flex-1 items-center justify-center px-5 py-12 sm:px-8">
        <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-7 sm:p-8">
          <h1 className="font-display text-2xl font-semibold tracking-tight text-slate-950">
            {isRegister ? 'Create your account' : 'Sign in to RelayChat'}
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-slate-600">
            {isRegister
              ? 'Use your Google account to create a verified RelayChat identity and access private conversations.'
              : 'Continue with your verified Google account to open your inbox.'}
          </p>

          {error && (
            <div
              role="alert"
              className="mt-5 flex items-start gap-2.5 rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}

          <div className="mt-6">
            <Button
              type="button"
              size="lg"
              disabled={submitting || loading}
              onClick={() => void handleGoogleAuth()}
              className="w-full"
            >
              {submitting
                ? 'Waiting for sign-in…'
                : isRegister
                  ? 'Continue with Google'
                  : 'Sign in with Google'}
              {!submitting && <ArrowRight className="h-4 w-4" aria-hidden="true" />}
            </Button>
          </div>

          <div className="mt-5 flex items-start gap-2.5 border-t border-slate-100 pt-5 text-xs leading-relaxed text-slate-500">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-slate-500" aria-hidden="true" />
            <p>
              Identity tokens are fetched on demand for each verified request and are never
              stored in <code className="font-mono">localStorage</code>.
            </p>
          </div>

          <p className="mt-6 text-center text-sm text-slate-600">
            {isRegister ? (
              <>
                Already have an account?{' '}
                <Link
                  to="/login"
                  className="font-medium text-blue-700 underline-offset-4 hover:underline"
                >
                  Sign in
                </Link>
              </>
            ) : (
              <>
                New to RelayChat?{' '}
                <Link
                  to="/register"
                  className="font-medium text-blue-700 underline-offset-4 hover:underline"
                >
                  Create an account
                </Link>
              </>
            )}
          </p>
        </div>
      </main>
    </div>
  );
}
