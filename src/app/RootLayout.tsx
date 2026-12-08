import { Outlet, ScrollRestoration, useNavigation } from 'react-router';
import { Footer } from '@/components/layout/Footer';
import { Navbar } from '@/components/layout/Navbar';
import { IncomingInvitations } from '@/features/online/IncomingInvitations';
import { InvitationsProvider } from '@/features/online/InvitationsProvider';
import { useT } from '@/i18n';

/** Thin progress bar shown while a lazily-loaded route is being fetched. */
function NavigationProgress() {
  const navigation = useNavigation();
  if (navigation.state === 'idle') return null;
  return (
    <div className="fixed inset-x-0 top-0 z-[70] h-0.5 overflow-hidden" role="progressbar" aria-hidden="true">
      <div className="h-full w-1/3 animate-[progress_1.1s_ease-in-out_infinite] bg-accent motion-reduce:animate-none" />
    </div>
  );
}

export function RootLayout() {
  const t = useT();
  return (
    <InvitationsProvider>
      <a
        href="#main"
        className="sr-only z-[80] rounded-full bg-ink px-4 py-2 font-medium text-bg focus:not-sr-only focus:fixed focus:top-3 focus:left-3"
      >
        {t.nav.skipToContent}
      </a>
      <NavigationProgress />
      <div className="flex min-h-dvh flex-col">
        <Navbar />
        <main id="main" tabIndex={-1} className="flex-1 outline-none">
          <Outlet />
        </main>
        <Footer />
      </div>
      <IncomingInvitations />
      <ScrollRestoration />
    </InvitationsProvider>
  );
}
