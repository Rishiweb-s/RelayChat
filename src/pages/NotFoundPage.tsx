import { Link } from 'react-router-dom';

export function NotFoundPage() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-[#F8FAFC] px-6 text-center text-slate-900">
      <div className="max-w-md rounded-xl border border-slate-200 bg-white p-8">
        <p className="font-mono text-xs font-medium text-slate-500 tabular-nums">
          404
        </p>
        <h1 className="font-display mt-2 text-2xl font-semibold tracking-tight text-slate-950">
          Page not found
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-slate-600">
          The page you requested does not exist or has been moved.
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
