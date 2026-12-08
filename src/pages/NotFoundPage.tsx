import { Compass } from 'lucide-react';
import { useT } from '@/i18n';
import { ButtonLink } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';

export function NotFoundPage() {
  const t = useT();
  return (
    <div className="mx-auto max-w-md px-4 py-20">
      <EmptyState
        icon={<Compass className="size-4.5" aria-hidden="true" />}
        title={t.common.notFoundTitle}
        body={t.common.notFoundBody}
        action={<ButtonLink to="/">{t.common.goHome}</ButtonLink>}
      />
    </div>
  );
}
