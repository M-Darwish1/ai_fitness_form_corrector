import React from "react";
import { Link, Route, Routes, useLocation } from "react-router-dom";
import { AppShell } from "./components/AppShell";
import { ErrorPanel } from "./components/ui";
import { usePreferences } from "./context/PreferencesContext";

const Landing = React.lazy(() => import("./pages/Landing"));
const Dashboard = React.lazy(() => import("./pages/Dashboard"));
const ExerciseDetailPage = React.lazy(() => import("./pages/ExerciseDetail"));
const CoachPage = React.lazy(() => import("./pages/Coach"));
const ProgramsPage = React.lazy(() => import("./pages/Programs"));
const ChatPage = React.lazy(() => import("./pages/Chat"));
const LibraryPage = React.lazy(() => import("./pages/Library"));
const LearnPage = React.lazy(() => import("./pages/Learn"));
const ModelPage = React.lazy(() => import("./pages/Model"));
const DevicesPage = React.lazy(() => import("./pages/Devices"));
const CalendarPage = React.lazy(() => import("./pages/CalendarPage"));
const SettingsPage = React.lazy(() => import("./pages/Settings"));

class ErrorBoundary extends React.Component<{ children: React.ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidCatch(error: Error) {
    // Keep the UI readable; the console still has the full detail for debugging.
    console.error("Page error:", error);
  }

  render() {
    if (this.state.error) {
      return (
        <div className="p-6 max-w-xl mx-auto mt-16">
          <ErrorPanel
            message="This page hit an unexpected problem. Reloading usually clears it. If it keeps happening, check the browser console for the exact error."
            onRetry={() => {
              this.setState({ error: null });
              window.location.reload();
            }}
          />
          <Link to="/" className="glass-btn inline-block mt-4 px-3 py-1.5 text-xs">
            Back home
          </Link>
        </div>
      );
    }
    return this.props.children;
  }
}

function ScrollToTop() {
  const { pathname } = useLocation();
  React.useEffect(() => {
    window.scrollTo({ top: 0, behavior: "instant" as ScrollBehavior });
  }, [pathname]);
  return null;
}

function PageTransition({ children }: { children: React.ReactNode }) {
  const { pathname } = useLocation();
  // Keyed by pathname only: query-string changes (e.g. picking an exercise on /coach) must not remount the page.
  return (
    <div key={pathname} className="page-enter">
      {children}
    </div>
  );
}

function NotFound() {
  const { t } = usePreferences();
  return (
    <div className="flex flex-col items-center justify-center py-24 text-center">
      <div className="font-mono-num text-5xl font-semibold text-[var(--text-dim)]">404</div>
      <p className="text-sm text-[var(--text-muted)] mt-2">That page doesn't exist.</p>
      <Link to="/" className="glass-btn mt-4 px-3 py-1.5 text-xs">
        {t.nav.home}
      </Link>
    </div>
  );
}

export default function App() {
  return (
    <AppShell>
      <ScrollToTop />
      <ErrorBoundary>
        <React.Suspense
          fallback={
            <div className="flex items-center justify-center py-24 text-sm text-[var(--text-muted)]">
              Loading…
            </div>
          }
        >
          <PageTransition>
            <Routes>
              <Route path="/" element={<Landing />} />
              <Route path="/dashboard" element={<Dashboard />} />
              <Route path="/exercises/:exercise" element={<ExerciseDetailPage />} />
              <Route path="/coach" element={<CoachPage />} />
              <Route path="/programs" element={<ProgramsPage />} />
              <Route path="/chat" element={<ChatPage />} />
              <Route path="/library" element={<LibraryPage />} />
              <Route path="/learn" element={<LearnPage />} />
              <Route path="/model" element={<ModelPage />} />
              <Route path="/devices" element={<DevicesPage />} />
              <Route path="/calendar" element={<CalendarPage />} />
              <Route path="/settings" element={<SettingsPage />} />
              <Route path="*" element={<NotFound />} />
            </Routes>
          </PageTransition>
        </React.Suspense>
      </ErrorBoundary>
    </AppShell>
  );
}
