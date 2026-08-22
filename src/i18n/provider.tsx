"use client";

import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { en, type Dictionary } from "@/i18n/en";
import { ur } from "@/i18n/ur";

export type Locale = "en" | "ur";

const LocaleContext = createContext<{
  locale: Locale;
  dir: "ltr" | "rtl";
  t: Dictionary;
  setLocale: (l: Locale) => void;
} | null>(null);

export function LocaleProvider({ children }: { children: React.ReactNode }) {
  const [locale, setLocaleState] = useState<Locale>("en");

  useEffect(() => {
    const saved = localStorage.getItem("sc_locale") as Locale | null;
    if (saved === "en" || saved === "ur") setLocaleState(saved);
  }, []);

  const setLocale = (l: Locale) => {
    setLocaleState(l);
    localStorage.setItem("sc_locale", l);
    document.documentElement.lang = l === "ur" ? "ur" : "en";
    document.documentElement.dir = l === "ur" ? "rtl" : "ltr";
  };

  useEffect(() => {
    document.documentElement.lang = locale === "ur" ? "ur" : "en";
    document.documentElement.dir = locale === "ur" ? "rtl" : "ltr";
  }, [locale]);

  const value = useMemo(
    () => ({
      locale,
      dir: (locale === "ur" ? "rtl" : "ltr") as "ltr" | "rtl",
      t: locale === "ur" ? ur : en,
      setLocale,
    }),
    [locale],
  );

  return <LocaleContext.Provider value={value}>{children}</LocaleContext.Provider>;
}

export function useI18n() {
  const ctx = useContext(LocaleContext);
  if (!ctx) throw new Error("useI18n must be used within LocaleProvider");
  return ctx;
}
