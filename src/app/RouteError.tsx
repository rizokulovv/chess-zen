import { isRouteErrorResponse, Link, useRouteError } from 'react-router';
import { TriangleAlert } from 'lucide-react';
import { useT } from '@/i18n';
import { buttonClasses } from '@/components/ui/button-styles';

/**
 * Route-level error boundary. Also handles failed lazy chunk loads after a
 * new deployment (a reload fetches the new assets).
 */
export function RouteError() {
  const t = useT();
  const error = useRouteError();
  const notFound = isRouteErrorResponse(error) && error.status === 404;
  if (!notFound) console.error(error);
  return (
    <div className="flex min-h-dvh items-center justify-center bg-bg px-6">
      <div className="max-w-md text-center">
        <div className="mx-auto mb-5 flex size-12 items-center justify-center rounded-2xl bg-warn-soft text-warn">
          <TriangleAlert className="size-4.5" aria-hidden="true" />
        </div>
        <h1 className="text-3xl text-ink">{notFound ? t.common.notFoundTitle : t.common.somethingWrong}</h1>
        <p className="mt-3 text-muted">{notFound ? t.common.notFoundBody : t.common.somethingWrongBody}</p>
        <div className="mt-7 flex flex-wrap justify-center gap-3">
          {!notFound && (
            <button type="button" className={buttonClasses('primary')} onClick={() => window.location.reload()}>
              {t.common.reload}
            </button>
          )}
          <Link to="/" className={buttonClasses('secondary')}>
            {t.common.goHome}
          </Link>
        </div>
      </div>
    </div>
  );
}
