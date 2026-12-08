"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import {
  LayoutDashboard,
  Table2,
  Users,
  Timer,
  Clock,
  History,
  Wallet,
  HandCoins,
  Receipt,
  BarChart3,
  ShoppingBag,
  Settings,
  LogOut,
  Shield,
  ScrollText,
  Trash2,
  Menu,
  X,
  IdCard,
  QrCode,
  LineChart,
  FileBarChart,
} from "lucide-react";
import { useTheme } from "@/components/theme";
import { useI18n } from "@/i18n/provider";
import { useMe } from "@/hooks/use-me";
import { cn } from "@/lib/format";
import { SelectField } from "@/components/select-field";
import { ToastProvider } from "@/components/toast";
import { ClubLogo } from "@/components/club-logo";
import { OfflineBanner } from "@/components/offline-banner";
import { cacheOfflineUser } from "@/lib/offline/session-cache";

/** Staff (manager/cashier): floor ops + payments. Owner/Admin: full access. */
const links = [
  { href: "/", key: "dashboard", icon: LayoutDashboard, admin: false },
  { href: "/tables", key: "tables", icon: Table2, admin: false },
  { href: "/sessions", key: "activeSessions", icon: Timer, admin: false },
  { href: "/payments", key: "payments", icon: Wallet, admin: false },
  { href: "/pending", key: "pending", icon: Clock, admin: false },
  { href: "/qarza", key: "qarza", icon: HandCoins, admin: false },
  { href: "/customers", key: "customers", icon: Users, admin: false },
  { href: "/memberships", key: "memberships", icon: IdCard, admin: false },
  { href: "/memberships/scan", key: "scanMembership", icon: QrCode, admin: false, indent: true },
  { href: "/memberships/analytics", key: "memberAnalytics", icon: LineChart, admin: true, indent: true },
  { href: "/memberships/report", key: "memberReport", icon: FileBarChart, admin: true, indent: true },
  { href: "/products", key: "products", icon: ShoppingBag, admin: false },
  { href: "/history", key: "sessionHistory", icon: History, admin: true },
  { href: "/expenses", key: "expenses", icon: Receipt, admin: true },
  { href: "/reports", key: "reports", icon: BarChart3, admin: true },
  { href: "/reports?preset=today", key: "daily", icon: BarChart3, admin: true, indent: true },
  { href: "/reports?preset=week", key: "weekly", icon: BarChart3, admin: true, indent: true },
  { href: "/reports?preset=month", key: "monthly", icon: BarChart3, admin: true, indent: true },
  { href: "/staff", key: "staff", icon: Shield, admin: true },
  { href: "/activity", key: "activity", icon: ScrollText, admin: true },
  { href: "/deleted-history", key: "deletedHistory", icon: Trash2, admin: true },
  { href: "/settings", key: "settings", icon: Settings, admin: true },
] as const;

export function AppShell({ children }: { children: React.ReactNode }) {
  const { t, locale, setLocale } = useI18n();
  const { theme, setTheme } = useTheme();
  const pathname = usePathname();
  const router = useRouter();
  const { me, isAdmin } = useMe();
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    setMenuOpen(false);
  }, [pathname]);

  useEffect(() => {
    document.body.style.overflow = menuOpen ? "hidden" : "";
    return () => {
      document.body.style.overflow = "";
    };
  }, [menuOpen]);

  async function logout() {
    cacheOfflineUser(null);
    try {
      await fetch("/api/auth/logout", { method: "POST" });
    } catch {
      /* still leave the app if offline */
    }
    router.push("/login");
    router.refresh();
  }

  return (
    <ToastProvider>
    <div className="min-h-screen lg:grid lg:grid-cols-[260px_1fr]">
      {menuOpen ? (
        <button
          type="button"
          className="fixed inset-0 z-30 bg-black/50 lg:hidden"
          aria-label={t.common.close}
          onClick={() => setMenuOpen(false)}
        />
      ) : null}
      <aside
        className={cn(
          "no-print felt-panel text-[#f6f1e6] p-5 overflow-auto",
          "fixed inset-y-0 start-0 z-40 w-[min(280px,88vw)] transition-transform duration-200",
          "lg:sticky lg:top-0 lg:z-auto lg:h-screen lg:w-auto lg:translate-x-0",
          menuOpen ? "translate-x-0" : "-translate-x-full max-lg:rtl:translate-x-full",
        )}
      >
        <div className="flex items-center justify-between gap-3 mb-8">
          <div className="flex items-center gap-3 min-w-0">
            <ClubLogo size="md" priority />
            <div className="min-w-0">
              <div className="font-[family-name:var(--font-display)] text-lg leading-tight tracking-wide truncate">
                {t.appName}
              </div>
              <div className="text-xs text-[#f0d77a]">PSL · {me?.role === "ADMIN" ? t.staff.admin : t.staff.cashier}</div>
            </div>
          </div>
          <button
            type="button"
            className="btn btn-ghost lg:hidden !min-h-10 !px-2 text-[#f6f1e6] border-white/20"
            aria-label={t.common.close}
            onClick={() => setMenuOpen(false)}
          >
            <X size={18} />
          </button>
        </div>
        <nav className="grid gap-1">
          {links
            .filter((l) => (l.admin ? isAdmin : true))
            .map((l) => {
              const Icon = l.icon;
              const isActive =
                l.href === "/"
                  ? pathname === "/"
                  : l.href.startsWith("/reports")
                    ? pathname === "/reports" && l.href === "/reports"
                    : pathname === l.href || pathname.startsWith(l.href + "/");
              const indented = "indent" in l && l.indent;
              return (
                <Link
                  key={l.href}
                  href={l.href}
                  onClick={() => setMenuOpen(false)}
                  className={cn(
                    "flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition",
                    indented && "ms-4 text-xs",
                    isActive ? "bg-[#d4af37] text-[#1a1408]" : "hover:bg-white/10",
                  )}
                >
                  <Icon size={16} />
                  {t.nav[l.key]}
                </Link>
              );
            })}
        </nav>
        <button
          onClick={logout}
          className="mt-6 flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm hover:bg-white/10"
        >
          <LogOut size={16} /> {t.nav.logout}
        </button>
      </aside>
      <div className="min-w-0">
        <OfflineBanner />
        <header
          className="no-print sticky top-0 z-20 flex items-center justify-between gap-2 border-b px-3 py-3 sm:px-4 backdrop-blur"
          style={{ borderColor: "var(--line)", background: "color-mix(in oklab, var(--bg) 82%, transparent)" }}
        >
          <div className="flex min-w-0 items-center gap-2 sm:gap-3">
            <button
              type="button"
              className="btn btn-ghost lg:hidden !px-2"
              aria-label={t.common.menu}
              onClick={() => setMenuOpen(true)}
            >
              <Menu size={18} />
            </button>
            <ClubLogo size="sm" className="!rounded-lg" />
            <div className="min-w-0">
              <div className="truncate font-[family-name:var(--font-display)] text-sm sm:text-base leading-tight tracking-wide">
                {t.appName}
              </div>
              <div className="text-[10px] sm:text-xs tracking-[0.18em] text-[#6fbf4a]">PSL</div>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2 sm:gap-3">
            <div className="min-w-0 text-end">
              <div className="truncate text-sm font-medium max-w-[7.5rem] sm:max-w-[14rem]">
                {me?.name}
              </div>
              <div className="truncate text-xs max-w-[7.5rem] sm:max-w-[14rem]" style={{ color: "var(--muted)" }}>
                {me?.email}
              </div>
            </div>
            <SelectField
              autoWidth
              className="!w-auto !min-h-10 !py-2"
              value={locale}
              onChange={(e) => setLocale(e.target.value as "en" | "ur")}
              aria-label={t.common.language}
            >
              <option value="en">{t.common.english}</option>
              <option value="ur">{t.common.urdu}</option>
            </SelectField>
            <button
              className="btn btn-ghost !min-h-10"
              onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
            >
              {theme === "dark" ? t.common.light : t.common.dark}
            </button>
          </div>
        </header>
        <main className="p-3 sm:p-4 lg:p-6">{children}</main>
      </div>
    </div>
    </ToastProvider>
  );
}
