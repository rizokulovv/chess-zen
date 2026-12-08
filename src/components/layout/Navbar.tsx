import { useEffect, useState } from 'react';
import { Link, NavLink, useLocation } from 'react-router';
import { LogIn, Menu, X } from 'lucide-react';
import { useAuth } from '@/features/auth/auth-context';
import { useInvitations } from '@/features/online/invitations-context';
import { useT } from '@/i18n';
import { Avatar } from '@/components/ui/Avatar';
import { Button, ButtonLink } from '@/components/ui/Button';
import { Logo } from '@/components/ui/Logo';
import { cn } from '@/utils/cn';
import { ThemeToggle } from './ThemeToggle';

function useLinks() {
  const t = useT();
  const { status } = useAuth();
  const links = [
    { to: '/play', label: t.nav.play },
    { to: '/play/friends', label: t.nav.friends },
    { to: '/history', label: t.nav.history },
    { to: '/settings', label: t.nav.settings },
  ];
  if (status === 'signed-in') links.unshift({ to: '/dashboard', label: t.nav.dashboard });
  return links;
}

const linkClass = ({ isActive }: { isActive: boolean }) =>
  cn(
    'rounded-full px-3.5 py-2 text-sm font-medium transition-colors motion-reduce:transition-none',
    isActive ? 'bg-surface-2 text-ink' : 'text-muted hover:text-ink',
  );

export function Navbar() {
  const t = useT();
  const { status, profile } = useAuth();
  const { incoming } = useInvitations();
  const links = useLinks();
  const location = useLocation();
  const [open, setOpen] = useState(false);
  const [openedAt, setOpenedAt] = useState(location.pathname);
  // Close the mobile menu whenever the route changes.
  const menuOpen = open && openedAt === location.pathname;

  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [menuOpen]);

  const account =
    status === 'signed-in' ? (
      <Link
        to="/dashboard"
        className="relative flex items-center gap-2 rounded-full py-1 pr-1 pl-1 transition-colors hover:bg-surface-2 sm:pr-3"
        aria-label={t.nav.dashboard}
      >
        <Avatar src={profile?.avatarUrl} name={profile?.username ?? t.common.player} size="sm" />
        <span className="hidden max-w-[9rem] truncate text-sm font-medium text-ink sm:inline">{profile?.username}</span>
        {incoming.length > 0 && (
          <span className="absolute top-0.5 left-6.5 size-2.5 rounded-full bg-accent ring-2 ring-bg" aria-hidden="true" />
        )}
      </Link>
    ) : status === 'signed-out' ? (
      <ButtonLink to="/auth" variant="secondary" size="sm" icon={<LogIn className="size-4" aria-hidden="true" />}>
        {t.nav.signIn}
      </ButtonLink>
    ) : null;

  return (
    <header className="sticky top-0 z-40 border-b border-line/70 bg-bg/80 backdrop-blur-md supports-[backdrop-filter]:bg-bg/70">
      <div className="mx-auto flex h-16 max-w-6xl items-center gap-3 px-4 sm:px-6">
        <Link to="/" className="mr-2 rounded-xl" aria-label={t.nav.home}>
          <Logo />
        </Link>
        <nav aria-label={t.nav.mainNavigation} className="hidden flex-1 items-center gap-1 md:flex">
          {links.map((link) => (
            <NavLink key={link.to} to={link.to} className={linkClass} end={link.to === '/play'}>
              {link.label}
            </NavLink>
          ))}
        </nav>
        <div className="ml-auto flex items-center gap-1.5">
          <ThemeToggle />
          {account}
          <Button
            variant="ghost"
            size="icon-sm"
            className="md:hidden"
            aria-expanded={menuOpen}
            aria-controls="mobile-menu"
            aria-label={menuOpen ? t.nav.closeMenu : t.nav.openMenu}
            onClick={() => {
              setOpenedAt(location.pathname);
              setOpen(!menuOpen);
            }}
          >
            {menuOpen ? <X className="size-4.5" aria-hidden="true" /> : <Menu className="size-4.5" aria-hidden="true" />}
          </Button>
        </div>
      </div>
      {menuOpen && (
        <nav
          id="mobile-menu"
          aria-label={t.nav.mainNavigation}
          className="animate-fade-in border-t border-line bg-bg px-4 pt-2 pb-4 md:hidden motion-reduce:animate-none"
        >
          <ul className="flex flex-col gap-1">
            {links.map((link) => (
              <li key={link.to}>
                <NavLink
                  to={link.to}
                  end={link.to === '/play'}
                  className={({ isActive }) =>
                    cn('block rounded-xl px-3.5 py-3 text-base font-medium', isActive ? 'bg-surface-2 text-ink' : 'text-muted')
                  }
                >
                  {link.label}
                </NavLink>
              </li>
            ))}
          </ul>
        </nav>
      )}
    </header>
  );
}
