import { type ReactNode } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import {
  FileText,
  LogOut,
  MessageSquare,
  Settings,
  User,
} from './Icons';
import { useAuth } from '../context/AuthContext';
import { Avatar } from './Avatar';

interface WorkspaceLayoutProps {
  children: ReactNode;
  hideMobileTopBar?: boolean;
}

const NAV_ITEMS = [
  { to: '/app', label: 'Messages', icon: MessageSquare, end: false },
  { to: '/profile', label: 'Profile', icon: User, end: true },
  { to: '/settings', label: 'Settings', icon: Settings, end: true },
  { to: '/blueprint', label: 'Architecture', icon: FileText, end: true },
];

export function WorkspaceLayout({
  children,
  hideMobileTopBar = false,
}: WorkspaceLayoutProps) {
  const { user, signOutUser } = useAuth();
  const navigate = useNavigate();

  const handleSignOut = async () => {
    await signOutUser();
    navigate('/login');
  };

  return (
    <div className="flex h-dvh w-full overflow-hidden bg-[#F8FAFC] text-slate-900">
      {/* Desktop navigation rail */}
      <aside
        aria-label="Workspace navigation"
        className="hidden w-60 shrink-0 flex-col border-r border-slate-200 bg-white lg:flex"
      >
        <div className="flex h-16 items-center border-b border-slate-200 px-5">
          <Link
            to="/"
            className="font-display shrink-0 text-lg font-bold tracking-tight whitespace-nowrap text-slate-950"
          >
            RelayChat
          </Link>
        </div>

        <nav className="flex-1 space-y-1 p-3">
          {NAV_ITEMS.map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={({ isActive }) =>
                `flex min-h-10 items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium whitespace-nowrap ${
                  isActive
                    ? 'bg-slate-100 text-slate-950'
                    : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                }`
              }
            >
              <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
              {label}
            </NavLink>
          ))}
        </nav>

        <div className="border-t border-slate-200 p-3">
          <div className="flex items-center gap-3 rounded-lg px-2 py-2">
            <Avatar name={user?.displayName || user?.email} src={user?.photoURL} size="sm" />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium text-slate-900">
                {user?.displayName || 'Account'}
              </p>
              <p className="truncate text-xs text-slate-500">
                {user?.email || 'Not signed in'}
              </p>
            </div>
          </div>
          {user && (
            <button
              type="button"
              onClick={() => void handleSignOut()}
              className="mt-1 flex min-h-10 w-full cursor-pointer items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-950"
            >
              <LogOut className="h-4 w-4 shrink-0" aria-hidden="true" />
              Sign out
            </button>
          )}
        </div>
      </aside>

      {/* Main area */}
      <div className="flex min-w-0 flex-1 flex-col">
        {!hideMobileTopBar && (
          <header className="flex h-14 shrink-0 items-center justify-between border-b border-slate-200 bg-white px-4 lg:hidden">
            <Link
              to="/"
              className="font-display shrink-0 text-base font-bold tracking-tight whitespace-nowrap text-slate-950"
            >
              RelayChat
            </Link>
            <nav className="flex items-center gap-1" aria-label="Mobile navigation">
              <NavLink
                to="/app"
                aria-label="Messages"
                className={({ isActive }) =>
                  `flex h-10 w-10 items-center justify-center rounded-lg ${
                    isActive ? 'bg-slate-100 text-slate-950' : 'text-slate-600'
                  }`
                }
              >
                <MessageSquare className="h-4 w-4" aria-hidden="true" />
              </NavLink>
              <NavLink
                to="/profile"
                aria-label="Profile"
                className={({ isActive }) =>
                  `flex h-10 w-10 items-center justify-center rounded-lg ${
                    isActive ? 'bg-slate-100 text-slate-950' : 'text-slate-600'
                  }`
                }
              >
                <User className="h-4 w-4" aria-hidden="true" />
              </NavLink>
              <NavLink
                to="/settings"
                aria-label="Settings"
                className={({ isActive }) =>
                  `flex h-10 w-10 items-center justify-center rounded-lg ${
                    isActive ? 'bg-slate-100 text-slate-950' : 'text-slate-600'
                  }`
                }
              >
                <Settings className="h-4 w-4" aria-hidden="true" />
              </NavLink>
            </nav>
          </header>
        )}

        <div className="flex min-h-0 flex-1 overflow-hidden">{children}</div>
      </div>
    </div>
  );
}
