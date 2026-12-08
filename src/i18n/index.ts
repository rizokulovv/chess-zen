import { createContext, useContext } from 'react';
import { uz } from './uz';

/** Widens literal string types so other locales only need the same shape. */
type Widen<T> = T extends string
  ? string
  : T extends readonly (infer U)[]
    ? readonly Widen<U>[]
    : { readonly [K in keyof T]: Widen<T[K]> };

export type Messages = Widen<typeof uz>;
export type Locale = 'uz';

/** Add a new locale here (e.g. `en`) once its dictionary satisfies `Messages`. */
export const dictionaries: Record<Locale, Messages> = { uz };

export const I18nContext = createContext<Messages>(uz);

/** Returns the active message dictionary, e.g. `const t = useT(); t.nav.play`. */
export function useT(): Messages {
  return useContext(I18nContext);
}

/** Fills `{placeholders}` in a message. Unknown placeholders are left untouched. */
export function fmt(message: string, params: Record<string, string | number>): string {
  return message.replace(/\{(\w+)\}/g, (match, key: string) =>
    Object.prototype.hasOwnProperty.call(params, key) ? String(params[key]) : match,
  );
}

/** Non-React access (services, workers). */
export const messages: Messages = uz;
