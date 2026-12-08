import { Moon, Sun } from 'lucide-react';
import { usePreferences } from '@/features/settings/preferences-context';
import { useT } from '@/i18n';
import { Button } from '@/components/ui/Button';

export function ThemeToggle() {
  const t = useT();
  const { isDark, setPref } = usePreferences();
  const label = isDark ? t.nav.toLight : t.nav.toDark;
  return (
    <Button variant="ghost" size="icon-sm" onClick={() => setPref('theme', isDark ? 'light' : 'dark')} aria-label={label} title={label}>
      {isDark ? <Sun className="size-4.5" aria-hidden="true" /> : <Moon className="size-4.5" aria-hidden="true" />}
    </Button>
  );
}
