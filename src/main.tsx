import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { RouterProvider } from 'react-router/dom';
import '@fontsource-variable/fraunces';
import '@fontsource-variable/fraunces/wght-italic.css';
import '@fontsource-variable/manrope';
import './styles/index.css';
import { router } from './app/router';
import { ToastProvider } from './components/ui/ToastProvider';
import { AuthProvider } from './features/auth/AuthProvider';
import { PreferencesProvider } from './features/settings/PreferencesProvider';
import { I18nProvider } from './i18n/I18nProvider';

const root = document.getElementById('root');
if (!root) throw new Error('#root element missing');

createRoot(root).render(
  <StrictMode>
    <I18nProvider>
      <PreferencesProvider>
        <ToastProvider>
          <AuthProvider>
            <RouterProvider router={router} />
          </AuthProvider>
        </ToastProvider>
      </PreferencesProvider>
    </I18nProvider>
  </StrictMode>,
);
