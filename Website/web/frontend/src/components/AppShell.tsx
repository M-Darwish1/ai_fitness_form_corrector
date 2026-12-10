import React, { useState } from "react";
import { NavLink, Link, useLocation } from "react-router-dom";
import {
  Activity,
  BarChart3,
  BookOpen,
  Calendar,
  Cpu,
  Dumbbell,
  HeartPulse,
  Home,
  Languages,
  ListChecks,
  Menu,
  MessageSquare,
  Moon,
  Radio,
  Settings,
  Sun,
  X,
} from "lucide-react";
import { usePreferences } from "../context/PreferencesContext";
import { useBluetoothHr } from "../context/BluetoothHrContext";

export function AppShell({ children }: { children: React.ReactNode }) {
  const { lang, setLang, resolvedTheme, setTheme, t } = usePreferences();
  const hr = useBluetoothHr();
  const [mobileOpen, setMobileOpen] = useState(false);
  const location = useLocation();

  const navItems = [
    { to: "/", label: t.nav.home, icon: Home, end: true },
    { to: "/dashboard", label: t.nav.dashboard, icon: BarChart3 },
    { to: "/coach", label: t.nav.coach, icon: Activity },
    { to: "/programs", label: t.nav.programs, icon: ListChecks },
    { to: "/chat", label: t.nav.chat, icon: MessageSquare },
    { to: "/library", label: t.nav.library, icon: Dumbbell },
    { to: "/learn", label: t.nav.learn, icon: BookOpen },
    { to: "/model", label: t.nav.model, icon: Cpu },
    { to: "/devices", label: t.nav.devices, icon: Radio },
    { to: "/calendar", label: t.nav.calendar, icon: Calendar },
    { to: "/settings", label: t.nav.settings, icon: Settings },
  ];

  // Landing page uses a sleek top bar rather than persistent sidebar
  const isLanding = location.pathname === "/";

  const navList = (onClick?: () => void) => (
    <nav className="flex flex-col gap-1" aria-label="Main navigation">
      {navItems.map((item) => {
        const Icon = item.icon;
        return (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.end}
            onClick={onClick}
            className={({ isActive }) =>
              `flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-colors ${
                isActive
                  ? "glass-raised text-[var(--text-primary)] border border-[var(--glass-border-strong)]"
                  : "text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-white/5"
              }`
            }
          >
            <Icon className="w-4 h-4 shrink-0" strokeWidth={1.75} />
            <span className="truncate">{item.label}</span>
          </NavLink>
        );
      })}
    </nav>
  );

  return (
    <div className="min-h-screen flex flex-col relative">
      <div className="ambient-canvas" aria-hidden="true">
        <div className="ambient-blob blob-teal" />
        <div className="ambient-blob blob-green" />
        <div className="ambient-blob blob-blue" />
        <div className="ambient-blob blob-amber" />
      </div>

      {/* Top slim bar */}
      <header className="sticky top-0 z-30 px-4 py-2.5 border-b border-[var(--glass-border)] glass-base">
        <div className="max-w-[1440px] mx-auto flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            {!isLanding && (
              <button
                type="button"
                onClick={() => setMobileOpen((v) => !v)}
                className="lg:hidden glass-btn p-2"
                aria-label="Toggle navigation"
              >
                {mobileOpen ? (
                  <X className="w-4 h-4" strokeWidth={1.75} />
                ) : (
                  <Menu className="w-4 h-4" strokeWidth={1.75} />
                )}
              </button>
            )}
            <Link
              to="/"
              className="flex items-center gap-2.5 text-[var(--text-primary)] font-semibold tracking-tight"
            >
              <img src="/icon.svg" alt="" className="w-7 h-7 rounded-lg" />
              <span>{t.appName}</span>
            </Link>
          </div>

          {isLanding && (
            <nav
              className="hidden md:flex items-center gap-1 text-sm"
              aria-label="Landing quick links"
            >
              <Link
                to="/dashboard"
                className="px-3 py-1.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              >
                {t.nav.dashboard}
              </Link>
              <Link
                to="/coach"
                className="px-3 py-1.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              >
                {t.nav.coach}
              </Link>
              <Link
                to="/model"
                className="px-3 py-1.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              >
                {t.nav.model}
              </Link>
              <Link
                to="/learn"
                className="px-3 py-1.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              >
                {t.nav.learn}
              </Link>
            </nav>
          )}

          <div className="flex items-center gap-2">
            {hr.connected && hr.bpm !== null && (
              <Link
                to="/devices"
                className="glass-btn px-2.5 py-1.5 text-xs font-mono-num flex items-center gap-1.5 text-[var(--accent-red)]"
                title="Heart-rate strap connected"
              >
                <HeartPulse className="w-3.5 h-3.5" strokeWidth={1.75} />
                <span>{hr.bpm} bpm</span>
              </Link>
            )}
            <button
              type="button"
              onClick={() => setLang(lang === "en" ? "ar" : "en")}
              className="glass-btn px-2.5 py-1.5 text-xs font-medium flex items-center gap-1.5"
              aria-label="Toggle language"
            >
              <Languages className="w-3.5 h-3.5" strokeWidth={1.75} />
              <span>{lang === "en" ? "AR" : "EN"}</span>
            </button>
            <button
              type="button"
              onClick={() =>
                setTheme(resolvedTheme === "dark" ? "light" : "dark")
              }
              className="glass-btn p-2"
              aria-label="Toggle color theme"
            >
              {resolvedTheme === "dark" ? (
                <Sun className="w-4 h-4" strokeWidth={1.75} />
              ) : (
                <Moon className="w-4 h-4" strokeWidth={1.75} />
              )}
            </button>
            <Link
              to="/coach"
              className="cta-primary px-3.5 py-1.5 rounded-xl text-xs sm:text-sm font-semibold"
            >
              {t.common.startSet}
            </Link>
          </div>
        </div>
      </header>

      {isLanding ? (
        <main className="flex-1">{children}</main>
      ) : (
        <div className="flex-1 max-w-[1440px] w-full mx-auto flex gap-5 px-4 py-5">
          {/* Desktop Glass Sidebar */}
          <aside className="hidden lg:block w-48 shrink-0">
            <div className="sticky top-16 glass-base rounded-[22px] p-3">
              {navList()}
            </div>
          </aside>

          {/* Mobile Drawer */}
          {mobileOpen && (
            <div className="fixed inset-0 z-40 lg:hidden flex">
              <div
                className="fixed inset-0 bg-black/50 drawer-backdrop"
                onClick={() => setMobileOpen(false)}
              />
              <aside className="drawer-panel relative w-56 max-w-[78vw] h-full glass-overlay p-4 overflow-y-auto z-10">
                <div className="flex items-center justify-between mb-4">
                  <span className="font-semibold">{t.appName}</span>
                  <button
                    type="button"
                    onClick={() => setMobileOpen(false)}
                    className="glass-btn p-1.5"
                    aria-label={t.common.close}
                  >
                    <X className="w-4 h-4" strokeWidth={1.75} />
                  </button>
                </div>
                {navList(() => setMobileOpen(false))}
              </aside>
            </div>
          )}

          <main className="flex-1 min-w-0">{children}</main>
        </div>
      )}
    </div>
  );
}
