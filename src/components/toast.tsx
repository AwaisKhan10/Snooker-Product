"use client";

import { createContext, useCallback, useContext, useMemo, useState } from "react";
import { Snackbar, type SnackbarState } from "@/components/snackbar";

type ToastFn = (message: string) => void;

const ToastContext = createContext<ToastFn>(() => {});

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [snack, setSnack] = useState<SnackbarState>(null);

  const toast = useCallback((message: string) => {
    setSnack({ message, id: Date.now() });
  }, []);

  const value = useMemo(() => toast, [toast]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <Snackbar snack={snack} durationMs={3000} onClose={() => setSnack(null)} />
    </ToastContext.Provider>
  );
}

export function useToast() {
  return useContext(ToastContext);
}
