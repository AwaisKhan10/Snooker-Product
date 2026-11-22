"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import { Eye, EyeOff } from "lucide-react";
import { useI18n } from "@/i18n/provider";
import { SelectField } from "@/components/select-field";
import { ClubLogo } from "@/components/club-logo";
import { cacheOfflineUser } from "@/lib/offline/session-cache";
import { pullClubSync } from "@/lib/offline/sync";

export default function LoginPage() {
  const { t, locale, setLocale } = useI18n();
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(typeof data.error === "string" ? data.error : t.login.error);
      if (data.user) cacheOfflineUser(data.user);
      // Prime local club DB so the floor keeps working if Wi‑Fi drops later
      void pullClubSync().catch(() => undefined);
      router.push("/");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error && err.message ? err.message : t.login.error);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen grid lg:grid-cols-2">
      <section className="felt-panel flex lg:hidden items-center gap-3 px-5 py-4 text-[#f6f1e6]">
        <ClubLogo size="sm" priority />
        <div className="min-w-0">
          <div className="font-[family-name:var(--font-display)] text-lg leading-tight">{t.appName}</div>
          <div className="text-xs text-[#9ae66e]">PSL</div>
        </div>
      </section>
      <section className="felt-panel hidden lg:flex flex-col justify-between p-10 text-[#f6f1e6]">
        <div className="flex items-center gap-4">
          <ClubLogo size="lg" priority />
          <div>
            <div className="font-[family-name:var(--font-display)] text-2xl leading-tight">{t.appName}</div>
            <div className="text-sm text-[#9ae66e] tracking-[0.2em]">PSL</div>
          </div>
        </div>
        <div className="grid gap-6">
          <ClubLogo size="hero" className="!rounded-2xl !w-full !h-auto aspect-[3/2] max-w-md" />
          <div>
            <h1 className="font-[family-name:var(--font-display)] text-5xl leading-tight">
              Live tables. Exact billing. Full control.
            </h1>
            <p className="mt-4 max-w-md text-[#f0d77a]">
              Timers are calculated from database start timestamps — refresh-safe, per-minute accurate.
            </p>
          </div>
        </div>
        <div className="text-sm opacity-80">Peshawar Snooker Lounge · PSL</div>
      </section>
      <section className="grid place-items-center p-4 sm:p-6">
        <form onSubmit={onSubmit} className="w-full max-w-md kpi">
          <div className="mb-6 flex items-start justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <ClubLogo size="md" className="lg:hidden" />
              <div>
                <h2 className="text-2xl font-bold">{t.login.title}</h2>
                <p className="text-sm" style={{ color: "var(--muted)" }}>{t.login.subtitle}</p>
              </div>
            </div>
            <SelectField
              autoWidth
              className="!w-auto !min-h-10 !py-2"
              value={locale}
              onChange={(e) => setLocale(e.target.value as "en" | "ur")}
              aria-label={t.common.language}
            >
              <option value="en">EN</option>
              <option value="ur">اردو</option>
            </SelectField>
          </div>
          <label className="grid gap-1 mb-3 text-sm">
            {t.login.email}
            <input
              className="input"
              type="email"
              autoComplete="username"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </label>
          <label className="grid gap-1 mb-4 text-sm">
            {t.login.password}
            <div className="password-field">
              <input
                className="input"
                type={showPassword ? "text" : "password"}
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
              <button
                type="button"
                className="password-toggle"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={showPassword ? "Hide password" : "Show password"}
                aria-pressed={showPassword}
              >
                {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </div>
          </label>
          {error && <p className="mb-3 text-sm text-[#c8102e]">{error}</p>}
          <button className="btn btn-gold w-full" disabled={loading}>
            {loading ? t.common.loading : t.login.submit}
          </button>
        </form>
      </section>
    </div>
  );
}
