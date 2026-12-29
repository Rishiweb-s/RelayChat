import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

export function PublicHeader() {
  const { user } = useAuth();

  return (
    <header className="sticky top-0 z-30 border-b border-slate-200 bg-white">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-8 px-5 sm:px-8">
        <Link
          to="/"
          className="font-display shrink-0 text-lg font-bold tracking-tight whitespace-nowrap text-slate-950"
        >
          RelayChat
        </Link>

        <nav
          aria-label="Primary navigation"
          className="hidden items-center gap-6 text-sm font-medium text-slate-600 md:flex"
        >
          <a
            href="/#capabilities"
            className="shrink-0 whitespace-nowrap hover:text-slate-950"
          >
            Capabilities
          </a>
          <a
            href="/#security"
            className="shrink-0 whitespace-nowrap hover:text-slate-950"
          >
            Security
          </a>
          <a
            href="/#lifecycle"
            className="shrink-0 whitespace-nowrap hover:text-slate-950"
          >
            Delivery
          </a>
          <Link
            to="/blueprint"
            className="shrink-0 whitespace-nowrap hover:text-slate-950"
          >
            Architecture
          </Link>
        </nav>

        <div className="flex shrink-0 items-center">
          <Link
            to={user ? '/app' : '/login'}
            className="inline-flex min-h-9 shrink-0 items-center justify-center rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium whitespace-nowrap text-slate-950 hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-700 focus-visible:ring-offset-2"
          >
            {user ? 'Open app' : 'Sign in'}
          </Link>
        </div>
      </div>
    </header>
  );
}
