import React, { createContext, useContext, useEffect, useMemo, useState } from "react";
import { TRANSLATIONS, type Lang } from "../i18n/translations";

export type ThemeMode = "system" | "dark" | "light";
export type UnitsMode = "metric" | "imperial";

export interface PreferencesState {
  lang: Lang;
  theme: ThemeMode;
  resolvedTheme: "dark" | "light";
  glassIntensity: number; // 0 to 1.5
  units: UnitsMode;
  voiceEnabled: boolean;
  voiceUri: string;
  cuesEnabled: boolean;
  demoMode: boolean;
  setLang: (lang: Lang) => void;
  setTheme: (theme: ThemeMode) => void;
  setGlassIntensity: (val: number) => void;
  setUnits: (units: UnitsMode) => void;
  setVoiceEnabled: (on: boolean) => void;
  setVoiceUri: (uri: string) => void;
  setCuesEnabled: (on: boolean) => void;
  setDemoMode: (demo: boolean) => void;
  t: (typeof TRANSLATIONS)["en"] | (typeof TRANSLATIONS)["ar"];
  formatExercise: (key: string) => string;
  formatFault: (key: string) => string;
}

const STORAGE_KEY = "afc_prefs_v1";

interface StoredPrefs {
  lang?: Lang;
  theme?: ThemeMode;
  glassIntensity?: number;
  glassV2?: boolean;
  units?: UnitsMode;
  voiceEnabled?: boolean;
  voiceUri?: string;
  cuesEnabled?: boolean;
  demoMode?: boolean;
}

function readStored(): StoredPrefs {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as StoredPrefs) : {};
  } catch {
    return {};
  }
}

const PreferencesContext = createContext<PreferencesState | null>(null);

export function PreferencesProvider({ children }: { children: React.ReactNode }) {
  const initial = useMemo(() => {
    const stored = readStored();
    // One-time upgrade: older saves kept the previous default and should start at max glass.
    return stored.glassV2 ? stored : { ...stored, glassIntensity: 1.5 };
  }, []);
  const [lang, setLang] = useState<Lang>(initial.lang ?? "en");
  const [theme, setTheme] = useState<ThemeMode>(initial.theme ?? "system");
  const [systemDark, setSystemDark] = useState<boolean>(() =>
    typeof window !== "undefined"
      ? window.matchMedia("(prefers-color-scheme: dark)").matches
      : true,
  );
  const [glassIntensity, setGlassIntensity] = useState<number>(
    initial.glassIntensity ?? 1.5,
  );
  const [units, setUnits] = useState<UnitsMode>(initial.units ?? "metric");
  const [voiceEnabled, setVoiceEnabled] = useState<boolean>(
    initial.voiceEnabled ?? true,
  );
  const [voiceUri, setVoiceUri] = useState<string>(initial.voiceUri ?? "");
  const [cuesEnabled, setCuesEnabled] = useState<boolean>(
    initial.cuesEnabled ?? true,
  );
  const [demoMode, setDemoMode] = useState<boolean>(initial.demoMode ?? false);

  useEffect(() => {
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const listener = (e: MediaQueryListEvent) => setSystemDark(e.matches);
    mq.addEventListener("change", listener);
    return () => mq.removeEventListener("change", listener);
  }, []);

  const resolvedTheme: "dark" | "light" =
    theme === "system" ? (systemDark ? "dark" : "light") : theme;

  useEffect(() => {
    const root = document.documentElement;
    root.lang = lang;
    root.dir = lang === "ar" ? "rtl" : "ltr";
    root.setAttribute("data-theme", resolvedTheme);
    // Mobile browsers tint the address bar / status bar with this value.
    document
      .querySelector('meta[name="theme-color"]')
      ?.setAttribute("content", resolvedTheme === "light" ? "#f4f7fb" : "#0b1020");
    root.style.setProperty("--glass-intensity", String(glassIntensity));
    if (glassIntensity === 0) {
      root.classList.add("no-backdrop");
    } else {
      root.classList.remove("no-backdrop");
    }
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          lang,
          theme,
          glassIntensity,
          glassV2: true,
          units,
          voiceEnabled,
          voiceUri,
          cuesEnabled,
          demoMode,
        }),
      );
    } catch {
      // ignore storage quota
    }
  }, [
    lang,
    theme,
    resolvedTheme,
    glassIntensity,
    units,
    voiceEnabled,
    voiceUri,
    cuesEnabled,
    demoMode,
  ]);

  const t = TRANSLATIONS[lang];

  const formatExercise = (key: string) => {
    const map = t.exercises as Record<string, string>;
    return map[key] ?? key.replace(/_/g, " ");
  };

  const formatFault = (key: string) => {
    const map = t.faults as Record<string, string>;
    return map[key] ?? key.replace(/_/g, " ");
  };

  const value: PreferencesState = {
    lang,
    theme,
    resolvedTheme,
    glassIntensity,
    units,
    voiceEnabled,
    voiceUri,
    cuesEnabled,
    demoMode,
    setLang,
    setTheme,
    setGlassIntensity,
    setUnits,
    setVoiceEnabled,
    setVoiceUri,
    setCuesEnabled,
    setDemoMode,
    t,
    formatExercise,
    formatFault,
  };

  return (
    <PreferencesContext.Provider value={value}>
      {children}
    </PreferencesContext.Provider>
  );
}

export function usePreferences(): PreferencesState {
  const ctx = useContext(PreferencesContext);
  if (!ctx) {
    throw new Error("usePreferences must be used within PreferencesProvider");
  }
  return ctx;
}
