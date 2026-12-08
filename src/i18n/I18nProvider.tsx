import type { ReactNode } from 'react';
import { I18nContext, dictionaries, type Locale } from './index';

export function I18nProvider({ locale = 'uz', children }: { locale?: Locale; children: ReactNode }) {
  return <I18nContext.Provider value={dictionaries[locale]}>{children}</I18nContext.Provider>;
}
