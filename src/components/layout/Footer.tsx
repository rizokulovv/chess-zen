import { Link } from 'react-router';
import { useT } from '@/i18n';
import { Logo } from '@/components/ui/Logo';

export function Footer() {
  const t = useT();
  return (
    <footer className="border-t border-line/70">
      <div className="mx-auto flex max-w-6xl flex-col gap-4 px-4 py-8 text-sm text-muted sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <div className="flex items-center gap-3">
          <Logo compact />
          <span>
            {t.app.name} — {t.app.tagline}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
          <span className="text-faint">{t.landing.footerEngine}</span>
          <Link to="/licenses" className="font-medium text-muted underline-offset-4 hover:text-ink hover:underline">
            {t.nav.licenses}
          </Link>
        </div>
      </div>
    </footer>
  );
}
