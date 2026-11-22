"use client";

import { useEffect } from "react";
import { ThemeProvider } from "@/components/theme";
import { LocaleProvider } from "@/i18n/provider";
import { OfflineProvider } from "@/components/offline-provider";
import { getFirebaseApp, initFirebaseAnalytics } from "@/lib/firebase-client";

export function Providers({ children }: { children: React.ReactNode }) {
  useEffect(() => {
    getFirebaseApp();
    void initFirebaseAnalytics();
  }, []);

  return (
    <ThemeProvider>
      <LocaleProvider>
        <OfflineProvider>{children}</OfflineProvider>
      </LocaleProvider>
    </ThemeProvider>
  );
}
