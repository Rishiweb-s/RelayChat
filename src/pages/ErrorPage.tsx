import { Link } from 'react-router-dom';
import { AlertTriangle } from '../components/Icons';

export function ErrorPage() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-[#F8FAFC] px-6 text-center text-slate-900">
      <div className="max-w-md rounded-xl border border-slate-200 bg-white p-8">
        <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full border border-rose-200 bg-rose-50 text-rose-700">
          <AlertTriangle className="h-5 w-5" aria-hidden="true" />
        </div>
        <h1 className="font-display mt-4 text-2xl font-semibold tracking-tight text-slate-950">
          Unable to load page
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-slate-600">
          Something interrupted this request. Please return home or reopen your inbox.
        </p>
        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          <Link
            to="/"
            className="inline-flex min-h-10 items-center justify-center rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-950 hover:bg-slate-50"
          >
            Go home
          </Link>
          <Link
            to="/app"
            className="inline-flex min-h-10 items-center justify-center rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-800 hover:bg-slate-50"
          >
            Open messages
          </Link>
        </div>
      </div>
    </main>
  );
}
