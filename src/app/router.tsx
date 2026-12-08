import { createBrowserRouter } from 'react-router';
import { PageLoader } from '@/components/ui/Spinner';
import { RequireAuth } from '@/features/auth/RequireAuth';
import { RootLayout } from './RootLayout';
import { RouteError } from './RouteError';

/** Pages are code-split: the chess engine glue and Supabase-heavy pages load on demand. */
export const router = createBrowserRouter([
  {
    Component: RootLayout,
    ErrorBoundary: RouteError,
    HydrateFallback: PageLoader,
    children: [
      { index: true, lazy: async () => ({ Component: (await import('@/pages/LandingPage')).LandingPage }) },
      { path: 'auth', lazy: async () => ({ Component: (await import('@/pages/AuthPage')).AuthPage }) },
      { path: 'auth/callback', lazy: async () => ({ Component: (await import('@/pages/AuthCallbackPage')).AuthCallbackPage }) },
      { path: 'play', lazy: async () => ({ Component: (await import('@/pages/PlayPage')).PlayPage }) },
      { path: 'play/ai', lazy: async () => ({ Component: (await import('@/pages/AiSetupPage')).AiSetupPage }) },
      { path: 'play/ai/game', lazy: async () => ({ Component: (await import('@/pages/AiGamePage')).AiGamePage }) },
      { path: 'history', lazy: async () => ({ Component: (await import('@/pages/HistoryPage')).HistoryPage }) },
      { path: 'history/:source/:id', lazy: async () => ({ Component: (await import('@/pages/ReviewPage')).ReviewPage }) },
      { path: 'settings', lazy: async () => ({ Component: (await import('@/pages/SettingsPage')).SettingsPage }) },
      { path: 'licenses', lazy: async () => ({ Component: (await import('@/pages/LicensesPage')).LicensesPage }) },
      {
        Component: RequireAuth,
        children: [
          { path: 'dashboard', lazy: async () => ({ Component: (await import('@/pages/DashboardPage')).DashboardPage }) },
          { path: 'play/friends', lazy: async () => ({ Component: (await import('@/pages/FriendsPage')).FriendsPage }) },
          { path: 'play/online/:gameId', lazy: async () => ({ Component: (await import('@/pages/OnlineGamePage')).OnlineGameRoute }) },
        ],
      },
      { path: '*', lazy: async () => ({ Component: (await import('@/pages/NotFoundPage')).NotFoundPage }) },
    ],
  },
]);
