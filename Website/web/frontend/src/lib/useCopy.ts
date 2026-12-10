import { usePreferences } from "../context/PreferencesContext";

/** Pick a copy object by the active language without duplicating markup. */
export function useCopy<T>(en: T, ar: T): T {
  const { lang } = usePreferences();
  return lang === "ar" ? ar : en;
}
