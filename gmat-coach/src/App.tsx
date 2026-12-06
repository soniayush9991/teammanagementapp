import { useCallback, useEffect, useState } from "react";
import type { Entry, Mock, Settings } from "../shared/types";
import { api, type Health } from "./api";
import { Dashboard } from "./pages/Dashboard";
import { InsightsPage } from "./pages/Insights";
import { LogPage } from "./pages/LogPage";
import { MocksPage } from "./pages/Mocks";
import { SettingsPage } from "./pages/SettingsPage";
import { ToastContext, type ToastFn } from "./toast";

const PAGES = [
  { id: "dashboard", label: "Dashboard" },
  { id: "log", label: "Error log" },
  { id: "insights", label: "Insights" },
  { id: "mocks", label: "Mocks" },
  { id: "settings", label: "Settings" },
] as const;
export type PageId = (typeof PAGES)[number]["id"];

function pageFromHash(): PageId {
  const h = window.location.hash.replace("#", "");
  return (PAGES.find((p) => p.id === h)?.id ?? "dashboard") as PageId;
}

export interface AppData {
  entries: Entry[];
  mocks: Mock[];
  settings: Settings;
  health: Health;
  reload: () => Promise<void>;
  go: (p: PageId) => void;
}

export function App() {
  const [page, setPage] = useState<PageId>(pageFromHash);
  const [data, setData] = useState<Omit<AppData, "reload" | "go"> | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [toast, setToast] = useState<{ msg: string; error: boolean } | null>(null);

  const reload = useCallback(async () => {
    try {
      const [entries, mocks, settings, health] = await Promise.all([api.entries(), api.mocks(), api.settings(), api.health()]);
      setData({ entries, mocks, settings, health });
      setLoadError(null);
    } catch (err) {
      setLoadError((err as Error).message);
    }
  }, []);

  useEffect(() => {
    void reload();
    const onHash = () => setPage(pageFromHash());
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, [reload]);

  // Theme: "system" follows the OS; light/dark force it.
  const theme = data?.settings.theme ?? "system";
  useEffect(() => {
    if (theme === "system") document.documentElement.removeAttribute("data-theme");
    else document.documentElement.setAttribute("data-theme", theme);
  }, [theme]);

  const showToast: ToastFn = useCallback((msg, error = false) => {
    setToast({ msg, error });
    window.setTimeout(() => setToast((t) => (t?.msg === msg ? null : t)), error ? 6000 : 2200);
  }, []);

  const go = (p: PageId) => {
    window.location.hash = p;
    setPage(p);
  };

  return (
    <ToastContext.Provider value={showToast}>
      <div className="app">
        <header className="topbar">
          <div className="brand">
            GMAT Coach <span>· study aid</span>
          </div>
          <nav className="nav" aria-label="Main">
            {PAGES.map((p) => (
              <button key={p.id} aria-current={page === p.id ? "page" : undefined} onClick={() => go(p.id)}>
                {p.label}
              </button>
            ))}
          </nav>
          <div className="spacer" />
          {data && !data.health.aiConfigured && (
            <small title="Add ANTHROPIC_API_KEY to gmat-coach/.env and restart">Claude: not set up</small>
          )}
        </header>
        <main>
          {loadError && (
            <div className="banner error">
              <strong>Couldn't load your data.</strong> {loadError}
            </div>
          )}
          {!data && !loadError && <p className="muted">Loading…</p>}
          {data && (
            <>
              {page === "dashboard" && <Dashboard {...data} reload={reload} go={go} />}
              {page === "log" && <LogPage {...data} reload={reload} go={go} />}
              {page === "insights" && <InsightsPage {...data} reload={reload} go={go} />}
              {page === "mocks" && <MocksPage {...data} reload={reload} go={go} />}
              {page === "settings" && <SettingsPage {...data} reload={reload} go={go} />}
            </>
          )}
        </main>
        {toast && (
          <div className={`toast${toast.error ? " error" : ""}`} role="status">
            {toast.msg}
          </div>
        )}
      </div>
    </ToastContext.Provider>
  );
}
