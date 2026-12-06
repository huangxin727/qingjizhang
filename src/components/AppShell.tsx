"use client";

import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import {
  ReceiptText,
  BarChart3,
  Wallet,
  User,
  Plus,
  AlertTriangle,
  Check,
  RefreshCw,
} from "lucide-react";
import { QuickAddSheet, type EditableTransaction } from "./QuickAddSheet";
import { fetchWithCache, invalidateAllCache, prefetchUrls } from "@/lib/client-cache";
import { getCycleKeyForDate } from "@/lib/format";
import HomeView from "./views/HomeView";
import StatsView from "./views/StatsView";
import AssetsView from "./views/AssetsView";
import SettingsView from "./views/SettingsView";

export type TabKey = "home" | "stats" | "assets" | "settings";

const TAB_TO_PATH: Record<TabKey, string> = {
  home: "/",
  stats: "/stats",
  assets: "/assets",
  settings: "/settings",
};

function pathToTab(pathname: string): TabKey {
  if (pathname.startsWith("/stats")) return "stats";
  if (pathname.startsWith("/assets")) return "assets";
  if (pathname.startsWith("/settings")) return "settings";
  return "home";
}

interface ToastMessage {
  id: number;
  text: string;
  tone: "success" | "warning";
}

export interface LedgerSummary {
  id: string;
  name: string;
  isShared: boolean;
  inviteCode: string;
  billingCycleStartDay: number;
  role: string;
  memberCount: number;
  members: Array<{ userId: string; role: string; displayName: string }>;
}

export interface CurrentUserInfo {
  id: string;
  username: string;
  displayName: string;
  shortcutToken: string;
}

interface AppContextValue {
  activeTab: TabKey;
  currentUser: CurrentUserInfo | null;
  activeLedger: LedgerSummary | null;
  ledgers: LedgerSummary[];
  switchLedger: (ledgerId: string) => Promise<void>;
  refreshLedgers: () => Promise<void>;
  billingCycleStartDay: number;
  setBillingCycleStartDay: (day: number) => void;
  hasNewVersion: boolean;
  reloadApp: () => void;
  refreshVersion: number;
  triggerRefresh: () => void;
  setPreferredAddType: (type: "expense" | "income" | "transfer") => void;
  openQuickAdd: (options?: {
    tx?: EditableTransaction | null;
    defaultType?: "expense" | "income" | "transfer";
  }) => void;
  showToast: (text: string, tone?: "success" | "warning") => void;
}

const AppContext = createContext<AppContextValue>({
  activeTab: "home",
  currentUser: null,
  activeLedger: null,
  ledgers: [],
  switchLedger: async () => {},
  refreshLedgers: async () => {},
  billingCycleStartDay: 10,
  setBillingCycleStartDay: () => {},
  hasNewVersion: false,
  reloadApp: () => {},
  refreshVersion: 0,
  triggerRefresh: () => {},
  setPreferredAddType: () => {},
  openQuickAdd: () => {},
  showToast: () => {},
});

export function useApp() {
  return useContext(AppContext);
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const isLoginPage = pathname === "/login";

  const [activeTab, setActiveTab] = useState<TabKey>(() => pathToTab(pathname));
  const [mountedTabs, setMountedTabs] = useState<Record<TabKey, boolean>>(() => {
    const initial = pathToTab(pathname);
    return {
      home: initial === "home",
      stats: initial === "stats",
      assets: initial === "assets",
      settings: initial === "settings",
    };
  });

  const [currentUser, setCurrentUser] = useState<CurrentUserInfo | null>(null);
  const [ledgers, setLedgers] = useState<LedgerSummary[]>([]);
  const [activeLedgerId, setActiveLedgerId] = useState<string>("");
  const [billingCycleStartDay, setBillingCycleStartDay] = useState<number>(10);
  const [hasNewVersion, setHasNewVersion] = useState(false);
  const [reloading, setReloading] = useState(false);
  const [refreshVersion, setRefreshVersion] = useState(0);
  const activeLedger = ledgers.find((l) => l.id === activeLedgerId) ?? ledgers[0] ?? null;
  const [sheetOpen, setSheetOpen] = useState(false);
  const [editingTx, setEditingTx] = useState<EditableTransaction | null>(null);
  const [defaultType, setDefaultType] = useState<"expense" | "income" | "transfer">("expense");
  const [preferredAddType, setPreferredAddType] = useState<"expense" | "income" | "transfer">(
    "expense"
  );
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const lastSyncVersionRef = useRef<string>("");
  const initialBuildIdRef = useRef<string>("");

  const triggerRefresh = useCallback(
    (broadcast = true) => {
      setRefreshVersion((v) => v + 1);
      if (!broadcast) {
        fetchWithCache<{ billingCycleStartDay?: number }>("/api/settings", { force: true })
          .then((res) => {
            if (typeof res.billingCycleStartDay === "number") {
              setBillingCycleStartDay(res.billingCycleStartDay);
            }
          })
          .catch(() => {});
      }
      const cycleKey = getCycleKeyForDate(new Date(), billingCycleStartDay);
      void Promise.allSettled([
        fetchWithCache(`/api/accounts`, { force: true }),
        fetchWithCache(`/api/budgets?month=${cycleKey}&startDay=${billingCycleStartDay}`, {
          force: true,
        }),
        fetchWithCache(
          `/api/stats?period=month&value=${cycleKey}&type=expense&startDay=${billingCycleStartDay}`,
          { force: true }
        ),
      ]);
      if (broadcast && typeof BroadcastChannel !== "undefined") {
        try {
          const ch = new BroadcastChannel("qingjizhang-sync");
          ch.postMessage({ type: "refresh", ts: Date.now() });
          ch.close();
        } catch {
          // ignore
        }
      }
    },
    [billingCycleStartDay]
  );

  const refreshLedgers = useCallback(async () => {
    try {
      const res = await fetch("/api/ledgers", { cache: "no-store" });
      if (res.status === 401) {
        window.location.href = "/login";
        return;
      }
      if (!res.ok) return;
      const data = (await res.json()) as {
        user?: CurrentUserInfo;
        activeLedgerId?: string;
        ledgers?: LedgerSummary[];
      };
      if (data.user) setCurrentUser(data.user);
      const list = data.ledgers ?? [];
      setLedgers(list);
      const nextId = data.activeLedgerId || list[0]?.id || "";
      setActiveLedgerId(nextId);
      const matched = list.find((l) => l.id === nextId) ?? list[0];
      if (matched?.billingCycleStartDay) {
        setBillingCycleStartDay(matched.billingCycleStartDay);
      }
    } catch {
      // ignore transient network errors
    }
  }, []);

  const switchLedger = useCallback(
    async (ledgerId: string) => {
      const res = await fetch("/api/ledgers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "switch", ledgerId }),
      });
      if (!res.ok) return;
      invalidateAllCache();
      lastSyncVersionRef.current = "";
      await refreshLedgers();
      setRefreshVersion((v) => v + 1);
    },
    [refreshLedgers]
  );

  useEffect(() => {
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => {});
    }
    if (!isLoginPage) {
      void refreshLedgers();
      fetchWithCache<{ billingCycleStartDay?: number }>("/api/settings")
        .then((res) => {
          const day = res.billingCycleStartDay ?? 10;
          setBillingCycleStartDay(day);
          const cycleKey = getCycleKeyForDate(new Date(), day);
          prefetchUrls([
            `/api/transactions?month=${cycleKey}&startDay=${day}`,
            `/api/budgets?month=${cycleKey}&startDay=${day}`,
            `/api/accounts`,
            `/api/categories`,
            `/api/stats?period=month&value=${cycleKey}&type=expense&startDay=${day}`,
            `/api/health`,
          ]);
        })
        .catch(() => {});

      const timer = setTimeout(() => {
        setMountedTabs((prev) => ({ ...prev, home: true, assets: true, settings: true }));
      }, 180);
      return () => clearTimeout(timer);
    }
  }, [isLoginPage, refreshLedgers]);

  // Multi-device live sync: 2s lightweight fingerprint polling while visible + 0ms BroadcastChannel
  useEffect(() => {
    if (isLoginPage) return;

    let stopped = false;
    let checking = false;

    const checkRemoteSync = async (forceTriggerOnChange = true) => {
      if (stopped || checking || document.visibilityState !== "visible") return;
      checking = true;
      try {
        const res = await fetch("/api/sync-version", { cache: "no-store" });
        if (!res.ok) return;
        const data = (await res.json()) as { version?: string; buildId?: string };
        const serverBuildId = data.buildId ?? "";
        if (serverBuildId) {
          if (!initialBuildIdRef.current) {
            initialBuildIdRef.current = serverBuildId;
          } else if (initialBuildIdRef.current !== serverBuildId) {
            setHasNewVersion(true);
          }
        }
        const nextVersion = data.version ?? "";
        if (!nextVersion) return;

        if (lastSyncVersionRef.current && lastSyncVersionRef.current !== nextVersion) {
          lastSyncVersionRef.current = nextVersion;
          if (forceTriggerOnChange) {
            triggerRefresh(false);
          }
        } else if (!lastSyncVersionRef.current) {
          lastSyncVersionRef.current = nextVersion;
        }
      } catch {
        // ignore transient network errors
      } finally {
        checking = false;
      }
    };

    void checkRemoteSync(false);

    const handleVisible = () => {
      if (document.visibilityState === "visible") {
        void checkRemoteSync(true);
      }
    };
    const handleFocus = () => {
      void checkRemoteSync(true);
    };

    let channel: BroadcastChannel | null = null;
    if (typeof BroadcastChannel !== "undefined") {
      try {
        channel = new BroadcastChannel("qingjizhang-sync");
        channel.onmessage = () => {
          triggerRefresh(false);
        };
      } catch {
        // ignore
      }
    }

    document.addEventListener("visibilitychange", handleVisible);
    window.addEventListener("focus", handleFocus);

    const interval = setInterval(() => {
      void checkRemoteSync(true);
    }, 2000);

    return () => {
      stopped = true;
      document.removeEventListener("visibilitychange", handleVisible);
      window.removeEventListener("focus", handleFocus);
      clearInterval(interval);
      if (channel) channel.close();
    };
  }, [isLoginPage, triggerRefresh]);

  const switchTab = useCallback((tab: TabKey) => {
    setActiveTab(tab);
    setMountedTabs((prev) => (prev[tab] ? prev : { ...prev, [tab]: true }));
    if (tab === "assets" || tab === "settings") {
      setPreferredAddType("expense");
    }
    if (typeof window !== "undefined") {
      const targetPath = TAB_TO_PATH[tab];
      if (window.location.pathname !== targetPath) {
        window.history.replaceState(null, "", targetPath);
      }
      window.scrollTo({ top: 0, behavior: "instant" as ScrollBehavior });
    }
  }, []);

  const reloadApp = useCallback(async () => {
    setReloading(true);
    try {
      if ("caches" in window) {
        const keys = await caches.keys();
        await Promise.all(keys.map((k) => caches.delete(k)));
      }
      if ("serviceWorker" in navigator) {
        const regs = await navigator.serviceWorker.getRegistrations();
        await Promise.all(regs.map((r) => r.update().catch(() => {})));
      }
    } catch {
      // ignore
    }
    window.location.reload();
  }, []);

  const showToast = useCallback((text: string, tone: "success" | "warning" = "success") => {
    const id = Date.now();
    setToast({ id, text, tone });
    setTimeout(() => {
      setToast((prev) => (prev?.id === id ? null : prev));
    }, 3200);
  }, []);

  const openQuickAdd = useCallback(
    (options?: {
      tx?: EditableTransaction | null;
      defaultType?: "expense" | "income" | "transfer";
    }) => {
      setEditingTx(options?.tx ?? null);
      setDefaultType(options?.defaultType ?? preferredAddType);
      setSheetOpen(true);
    },
    [preferredAddType]
  );

  return (
    <AppContext.Provider
      value={{
        activeTab,
        currentUser,
        activeLedger,
        ledgers,
        switchLedger,
        refreshLedgers,
        billingCycleStartDay,
        setBillingCycleStartDay,
        hasNewVersion,
        reloadApp,
        refreshVersion,
        triggerRefresh,
        setPreferredAddType,
        openQuickAdd,
        showToast,
      }}
    >
      <div className="min-h-[100dvh] max-w-md mx-auto bg-paper relative flex flex-col border-x border-hairline/60">
        {/* Minimalist Top Toast */}
        {toast && (
          <div className="fixed top-4 left-1/2 -translate-x-1/2 z-[60] max-w-[90vw] w-max">
            <div
              className={`flex items-center gap-2 px-3.5 py-2 rounded-md text-xs font-medium text-paper border ${
                toast.tone === "warning" ? "bg-vermilion border-vermilion" : "bg-ink border-ink"
              }`}
            >
              {toast.tone === "warning" ? (
                <AlertTriangle size={14} strokeWidth={1.75} className="shrink-0" />
              ) : (
                <Check size={14} strokeWidth={2} className="shrink-0" />
              )}
              <span>{toast.text}</span>
            </div>
          </div>
        )}

        {isLoginPage ? (
          <main className="flex-1">{children}</main>
        ) : (
          <main className="flex-1 pb-24">
            {mountedTabs.home && (
              <div className={activeTab === "home" ? "block" : "hidden"}>
                <HomeView />
              </div>
            )}
            {mountedTabs.stats && (
              <div className={activeTab === "stats" ? "block" : "hidden"}>
                <StatsView />
              </div>
            )}
            {mountedTabs.assets && (
              <div className={activeTab === "assets" ? "block" : "hidden"}>
                <AssetsView />
              </div>
            )}
            {mountedTabs.settings && (
              <div className={activeTab === "settings" ? "block" : "hidden"}>
                <SettingsView />
              </div>
            )}
          </main>
        )}

        {!isLoginPage && hasNewVersion && (
          <div
            className="fixed left-1/2 -translate-x-1/2 z-50"
            style={{ bottom: "calc(env(safe-area-inset-bottom, 0px) + 72px)" }}
          >
            <button
              type="button"
              onClick={reloadApp}
              disabled={reloading}
              className="flex items-center gap-2 px-4 py-2 rounded-full bg-ink text-paper text-xs font-medium border border-ink active:opacity-85 transition-opacity"
            >
              <RefreshCw
                size={13}
                strokeWidth={2}
                className={reloading ? "animate-spin" : ""}
              />
              <span>{reloading ? "正在更新..." : "发现新版本 · 点击更新"}</span>
            </button>
          </div>
        )}

        {!isLoginPage && (
          <nav className="fixed bottom-0 left-1/2 -translate-x-1/2 w-full max-w-md z-40 bg-paper border-t border-hairline pb-safe">
            <div className="flex justify-around items-center px-3 pt-2">
              <NavButton
                label="明细"
                icon={ReceiptText}
                active={activeTab === "home"}
                onClick={() => switchTab("home")}
              />
              <NavButton
                label="统计"
                icon={BarChart3}
                active={activeTab === "stats"}
                onClick={() => switchTab("stats")}
              />

              <button
                type="button"
                onClick={() => openQuickAdd()}
                aria-label="记一笔"
                className="w-11 h-11 rounded-full bg-ink text-paper flex items-center justify-center active:scale-95 transition-transform"
              >
                <Plus size={20} strokeWidth={2} />
              </button>

              <NavButton
                label="资产"
                icon={Wallet}
                active={activeTab === "assets"}
                onClick={() => switchTab("assets")}
              />
              <NavButton
                label="我的"
                icon={User}
                active={activeTab === "settings"}
                onClick={() => switchTab("settings")}
              />
            </div>
          </nav>
        )}

        <QuickAddSheet
          open={sheetOpen}
          initialTx={editingTx}
          defaultType={defaultType}
          billingCycleStartDay={billingCycleStartDay}
          onClose={() => setSheetOpen(false)}
          onSaved={(msg, alertText) => {
            triggerRefresh();
            if (alertText) {
              showToast(alertText, "warning");
            } else {
              showToast(msg, "success");
            }
          }}
        />
      </div>
    </AppContext.Provider>
  );
}

function NavButton({
  label,
  icon: Icon,
  active,
  onClick,
}: {
  label: string;
  icon: React.ComponentType<{ size?: number; strokeWidth?: number }>;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex flex-col items-center justify-center rounded-lg px-3 py-1.5 transition-colors ${
        active ? "bg-cobalt-soft/75 text-cobalt" : "text-ink-muted hover:text-ink"
      }`}
    >
      <Icon size={19} strokeWidth={active ? 2 : 1.6} />
      <span className="text-[11px] font-medium mt-0.5">{label}</span>
    </button>
  );
}
