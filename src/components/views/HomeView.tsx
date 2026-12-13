"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Search, X, Plus, Trash2, RefreshCw } from "lucide-react";
import { useApp } from "@/components/AppShell";
import { IconBadge } from "@/components/IconBadge";
import { fetchWithCache, getCached, setCached } from "@/lib/client-cache";
import { useHorizontalSwipe } from "@/lib/use-horizontal-swipe";
import {
  formatDateGroup,
  formatMoney,
  formatTimeShort,
  getCurrentMonth,
  getCycleKeyForDate,
  getCycleRange,
} from "@/lib/format";

interface TxRow {
  id: string;
  type: "expense" | "income" | "transfer";
  amount: number;
  categoryId: string | null;
  categoryName: string;
  categoryIcon: string;
  categoryColor: string;
  accountId: string;
  accountName: string;
  toAccountId: string | null;
  toAccountName: string | null;
  createdByName?: string | null;
  note: string;
  occurredAt: string;
}

interface BudgetSummary {
  total: {
    limit: number;
    spent: number;
    remaining: number;
    percent: number;
    dailyAvailable: number;
    remainingDays: number;
    status: "unset" | "safe" | "warning" | "exceeded";
  };
}

function shiftMonth(monthStr: string, delta: number): string {
  const [y, m] = monthStr.split("-").map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return getCurrentMonth(d);
}

export default function HomeView() {
  const {
    activeTab,
    activeLedger,
    ledgers,
    switchLedger,
    billingCycleStartDay,
    hasNewVersion,
    reloadApp,
    refreshVersion,
    openQuickAdd,
    setPreferredAddType,
    showToast,
    triggerRefresh,
  } = useApp();
  const [month, setMonth] = useState(() => getCycleKeyForDate(new Date(), billingCycleStartDay));
  const [filterType, setFilterType] = useState<string>("all");
  const [searchText, setSearchText] = useState("");
  const [showSearch, setShowSearch] = useState(false);

  // When user changes payday setting, jump cleanly to the active cycle for that startDay
  const prevStartDayRef = useRef(billingCycleStartDay);
  useEffect(() => {
    if (prevStartDayRef.current !== billingCycleStartDay) {
      prevStartDayRef.current = billingCycleStartDay;
      setMonth(getCycleKeyForDate(new Date(), billingCycleStartDay));
    }
  }, [billingCycleStartDay]);

  const activeAddType: "expense" | "income" | "transfer" =
    filterType === "income" ? "income" : filterType === "transfer" ? "transfer" : "expense";

  useEffect(() => {
    if (activeTab === "home") {
      setPreferredAddType(activeAddType);
    }
  }, [activeTab, activeAddType, setPreferredAddType]);

  const initialTxUrl = `/api/transactions?month=${getCycleKeyForDate(new Date(), billingCycleStartDay)}&startDay=${billingCycleStartDay}`;
  const initialBdgUrl = `/api/budgets?month=${getCycleKeyForDate(new Date(), billingCycleStartDay)}&startDay=${billingCycleStartDay}`;

  const [transactions, setTransactions] = useState<TxRow[]>(() => {
    const cached = getCached<{ transactions?: TxRow[] }>(initialTxUrl);
    return cached?.transactions ?? [];
  });
  const [summary, setSummary] = useState(() => {
    const cached = getCached<{
      summary?: {
        totalExpense: number;
        totalIncome: number;
        balance: number;
        netWorth?: number;
        count: number;
      };
    }>(initialTxUrl);
    return (
      cached?.summary ?? {
        totalExpense: 0,
        totalIncome: 0,
        balance: 0,
        netWorth: 0,
        count: 0,
      }
    );
  });
  const [budget, setBudget] = useState<BudgetSummary | null>(() =>
    getCached<BudgetSummary>(initialBdgUrl)
  );
  const [loading, setLoading] = useState(() => !getCached(initialTxUrl));
  const loadedMonthRef = useRef<string | null>(
    getCached(initialTxUrl) ? `${month}:${billingCycleStartDay}` : null
  );
  const fetchSeqRef = useRef(0);
  const pendingDeleteIdsRef = useRef<Set<string>>(new Set());
  const deletedIdsRef = useRef<Set<string>>(new Set());
  const deleteRefreshTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const [budgetModalOpen, setBudgetModalOpen] = useState(false);
  const [budgetInput, setBudgetInput] = useState("");

  const loadData = useCallback(async () => {
    const seq = ++fetchSeqRef.current;
    const txUrl = `/api/transactions?month=${month}&startDay=${billingCycleStartDay}`;
    const bdgUrl = `/api/budgets?month=${month}&startDay=${billingCycleStartDay}`;
    const loadKey = `${month}:${billingCycleStartDay}`;

    const cachedTx = getCached<{
      transactions?: TxRow[];
      summary?: {
        totalExpense: number;
        totalIncome: number;
        balance: number;
        netWorth?: number;
        count: number;
      };
    }>(txUrl);
    const cachedBdg = getCached<BudgetSummary>(bdgUrl);

    if (cachedTx) {
      const cleanCached = (cachedTx.transactions ?? []).filter(
        (item) =>
          !pendingDeleteIdsRef.current.has(item.id) && !deletedIdsRef.current.has(item.id)
      );
      setTransactions(cleanCached);
      setSummary(
        cachedTx.summary ?? {
          totalExpense: 0,
          totalIncome: 0,
          balance: 0,
          netWorth: 0,
          count: 0,
        }
      );
      if (cachedBdg) setBudget(cachedBdg);
      loadedMonthRef.current = loadKey;
      setLoading(false);
    } else if (loadedMonthRef.current !== loadKey) {
      setLoading(true);
    }

    try {
      const [txRes, bdgRes] = await Promise.all([
        fetchWithCache<{
          transactions?: TxRow[];
          summary?: {
            totalExpense: number;
            totalIncome: number;
            balance: number;
            netWorth?: number;
            count: number;
          };
        }>(txUrl, { force: true }),
        fetchWithCache<BudgetSummary>(bdgUrl, { force: true }),
      ]);
      if (seq !== fetchSeqRef.current) return;

      const filteredRows = (txRes.transactions ?? []).filter(
        (item) =>
          !pendingDeleteIdsRef.current.has(item.id) && !deletedIdsRef.current.has(item.id)
      );
      setTransactions(filteredRows);
      setCached(txUrl, {
        transactions: filteredRows,
        summary: txRes.summary,
      });
      setSummary(
        txRes.summary ?? {
          totalExpense: 0,
          totalIncome: 0,
          balance: 0,
          netWorth: 0,
          count: 0,
        }
      );
      setBudget(bdgRes ?? null);
      loadedMonthRef.current = loadKey;
    } catch {
      if (seq === fetchSeqRef.current && !cachedTx) showToast("加载账单失败", "warning");
    } finally {
      if (seq === fetchSeqRef.current) setLoading(false);
    }
  }, [month, billingCycleStartDay, showToast]);

  useEffect(() => {
    loadData();
  }, [loadData, refreshVersion]);

  const handleQuickDelete = async (tx: TxRow) => {
    if (confirmDeleteId !== tx.id) {
      setConfirmDeleteId(tx.id);
      return;
    }
    // Bump seq to invalidate any in-flight GET that started before this delete
    fetchSeqRef.current++;
    pendingDeleteIdsRef.current.add(tx.id);
    deletedIdsRef.current.add(tx.id);
    setDeletingId(tx.id);

    if (deleteRefreshTimerRef.current) {
      clearTimeout(deleteRefreshTimerRef.current);
      deleteRefreshTimerRef.current = null;
    }

    const isOutflow = tx.type === "expense" || (tx.type === "transfer" && !tx.toAccountId);
    const txCacheKey = `/api/transactions?month=${month}&startDay=${billingCycleStartDay}`;

    // Functional optimistic update so rapid consecutive deletes never read stale state closures
    setTransactions((prev) => {
      const nextList = prev.filter((item) => !deletedIdsRef.current.has(item.id));
      const existingCached = getCached<{
        transactions?: TxRow[];
        summary?: typeof summary;
      }>(txCacheKey);
      const baseSummary = existingCached?.summary ?? summary;
      const nextExpense = isOutflow
        ? Math.max(0, baseSummary.totalExpense - tx.amount)
        : baseSummary.totalExpense;
      const nextIncome =
        tx.type === "income"
          ? Math.max(0, baseSummary.totalIncome - tx.amount)
          : baseSummary.totalIncome;
      const nextNetWorth = isOutflow
        ? (baseSummary.netWorth ?? 0) + tx.amount
        : tx.type === "income"
        ? (baseSummary.netWorth ?? 0) - tx.amount
        : (baseSummary.netWorth ?? 0);
      const nextSummary = {
        ...baseSummary,
        totalExpense: nextExpense,
        totalIncome: nextIncome,
        balance: nextIncome - nextExpense,
        netWorth: nextNetWorth,
        count: Math.max(0, nextList.length),
      };
      setSummary(nextSummary);
      setCached(txCacheKey, {
        transactions: nextList,
        summary: nextSummary,
      });
      return nextList;
    });
    setConfirmDeleteId(null);

    try {
      const res = await fetch(`/api/transactions/${tx.id}`, {
        method: "DELETE",
        cache: "no-store",
      });
      if (!res.ok) {
        pendingDeleteIdsRef.current.delete(tx.id);
        deletedIdsRef.current.delete(tx.id);
        showToast("删除失败，请重试", "warning");
        triggerRefresh();
        return;
      }
      pendingDeleteIdsRef.current.delete(tx.id);
      showToast("记录已删除");
      // Debounce server re-sync until all rapid deletes have settled
      if (pendingDeleteIdsRef.current.size === 0) {
        deleteRefreshTimerRef.current = setTimeout(() => {
          deleteRefreshTimerRef.current = null;
          if (pendingDeleteIdsRef.current.size === 0) {
            triggerRefresh();
          }
        }, 350);
      }
    } catch {
      pendingDeleteIdsRef.current.delete(tx.id);
      deletedIdsRef.current.delete(tx.id);
      showToast("网络异常，请重试", "warning");
      triggerRefresh();
    } finally {
      setDeletingId(null);
    }
  };

  const filteredTransactions = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    return transactions.filter((tx) => {
      if (filterType !== "all" && tx.type !== filterType) return false;
      if (q) {
        const hay = `${tx.categoryName} ${tx.note} ${tx.accountName}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [transactions, filterType, searchText]);

  const grouped = useMemo(() => {
    const map = new Map<
      string,
      { label: string; dayExpense: number; dayIncome: number; items: TxRow[] }
    >();
    for (const tx of filteredTransactions) {
      const dt = new Date(tx.occurredAt);
      const dayKey = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(
        dt.getDate()
      ).padStart(2, "0")}`;
      let entry = map.get(dayKey);
      if (!entry) {
        entry = {
          label: formatDateGroup(tx.occurredAt),
          dayExpense: 0,
          dayIncome: 0,
          items: [],
        };
        map.set(dayKey, entry);
      }
      if (tx.type === "expense" || (tx.type === "transfer" && !tx.toAccountId)) {
        entry.dayExpense += tx.amount;
      }
      if (tx.type === "income") entry.dayIncome += tx.amount;
      entry.items.push(tx);
    }
    return Array.from(map.entries());
  }, [filteredTransactions]);

  const handleSaveTotalBudget = async () => {
    const val = Math.round(Number(budgetInput) * 100);
    if (!Number.isFinite(val) || val < 0) return;
    await fetch("/api/budgets", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ month: "default", categoryId: null, amount: val }),
    });
    setBudgetModalOpen(false);
    showToast(val === 0 ? "已关闭月度预算" : "月度预算已保存");
    triggerRefresh();
  };

  const cycleInfo = getCycleRange(month, billingCycleStartDay);
  const currentCycleKey = getCycleKeyForDate(new Date(), billingCycleStartDay);
  const isCustomCycle = billingCycleStartDay !== 1;
  const bdg = budget?.total;
  const barColor =
    bdg?.status === "exceeded"
      ? "bg-vermilion"
      : bdg?.status === "warning"
      ? "bg-amber-600"
      : "bg-cobalt";

  const FILTER_TABS = ["all", "expense", "income", "transfer"] as const;
  const swipeHandlers = useHorizontalSwipe({
    disabled: budgetModalOpen,
    onSwipeLeft: () => {
      setConfirmDeleteId(null);
      setFilterType((cur) => {
        const idx = FILTER_TABS.indexOf(cur as (typeof FILTER_TABS)[number]);
        return idx >= 0 && idx < FILTER_TABS.length - 1 ? FILTER_TABS[idx + 1] : cur;
      });
    },
    onSwipeRight: () => {
      setConfirmDeleteId(null);
      setFilterType((cur) => {
        const idx = FILTER_TABS.indexOf(cur as (typeof FILTER_TABS)[number]);
        return idx > 0 ? FILTER_TABS[idx - 1] : cur;
      });
    },
  });

  return (
    <div
      className="min-h-full bg-paper"
      onTouchStart={swipeHandlers.onTouchStart}
      onTouchEnd={swipeHandlers.onTouchEnd}
    >
      {/* Minimal Top App Bar (solid opaque surface to avoid iOS Dynamic Island backdrop-blur artifacts) */}
      <header className="sticky top-0 z-30 bg-paper pt-safe px-4">
        <div className="flex items-center justify-between h-12">
          <div className="flex items-center gap-0.5 -ml-1.5">
            <button
              type="button"
              onClick={() => setMonth((m) => shiftMonth(m, -1))}
              className="p-1.5 rounded-md text-ink-muted hover:bg-stone-panel active:bg-stone-deep transition-colors"
              aria-label="上一周期"
            >
              <ChevronLeft size={18} strokeWidth={1.75} />
            </button>
            <button
              type="button"
              onClick={() => setMonth(currentCycleKey)}
              className="px-1.5 py-1 rounded-md text-[16px] font-semibold text-ink tracking-tight tabular-nums active:bg-stone-panel transition-colors"
              title="回到当前周期"
            >
              {cycleInfo.label}
            </button>
            <button
              type="button"
              onClick={() => setMonth((m) => shiftMonth(m, 1))}
              className="p-1.5 rounded-md text-ink-muted hover:bg-stone-panel active:bg-stone-deep transition-colors"
              aria-label="下一周期"
            >
              <ChevronRight size={18} strokeWidth={1.75} />
            </button>
          </div>

          <div className="flex items-center gap-0.5 -mr-2">
            <button
              type="button"
              onClick={reloadApp}
              className="relative p-2 rounded-md text-ink-muted hover:text-ink hover:bg-stone-panel active:bg-stone-deep transition-colors"
              aria-label="刷新应用"
              title="刷新应用"
            >
              <RefreshCw size={16} strokeWidth={1.75} />
              {hasNewVersion && (
                <span className="absolute top-1.5 right-1.5 w-1.5 h-1.5 rounded-full bg-cobalt" />
              )}
            </button>
            <button
              type="button"
              onClick={() => setShowSearch((s) => !s)}
              className="p-2 rounded-md text-ink hover:bg-stone-panel active:bg-stone-deep transition-colors"
              aria-label="搜索账单"
            >
              {showSearch ? (
                <X size={18} strokeWidth={1.75} />
              ) : (
                <Search size={18} strokeWidth={1.75} />
              )}
            </button>
          </div>
        </div>
      </header>

      <div className="px-4 pb-6">
        {/* Ledger Switcher Strip (shown when user has multiple ledgers or is in a shared ledger) */}
        {(ledgers.length > 1 || activeLedger?.isShared) && (
          <div
            data-no-swipe="true"
            className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pt-1 pb-2"
          >
            {ledgers.map((l) => {
              const isCurrent = l.id === activeLedger?.id;
              return (
                <button
                  key={l.id}
                  type="button"
                  onClick={() => {
                    if (!isCurrent) void switchLedger(l.id);
                  }}
                  className={`px-2.5 py-1 rounded-full text-[11px] font-medium whitespace-nowrap transition-colors ${
                    isCurrent
                      ? "bg-ink text-paper"
                      : "bg-stone-panel text-ink-muted hover:text-ink"
                  }`}
                >
                  {l.name}
                  {l.memberCount > 1 ? ` · ${l.memberCount}人` : ""}
                </button>
              );
            })}
          </div>
        )}

        {/* Open-Canvas Typographic Hero */}
        <section className="pt-3 pb-5">
          <div className="flex items-center justify-between mb-1">
            <p className="text-xs font-medium text-ink-muted">
              {isCustomCycle ? "本周期支出" : "本月支出"}
            </p>
            {isCustomCycle && (
              <span className="text-[11px] text-ink-subtle tabular-nums">
                每月 {billingCycleStartDay} 日结算
              </span>
            )}
          </div>
          <div className="text-[32px] leading-[38px] font-semibold text-ink tabular-nums tracking-[-0.03em]">
            ¥{formatMoney(summary.totalExpense)}
          </div>

          <div className="mt-4 pt-4 border-t border-hairline grid grid-cols-3 gap-2">
            <div>
              <p className="text-[11px] font-medium text-ink-muted mb-0.5">
                {isCustomCycle ? "本周期收入" : "本月收入"}
              </p>
              <p className="text-[15px] font-semibold text-pine tabular-nums tracking-tight">
                ¥{formatMoney(summary.totalIncome)}
              </p>
            </div>
            <div>
              <p className="text-[11px] font-medium text-ink-muted mb-0.5">
                {isCustomCycle ? "本周期结余" : "本月结余"}
              </p>
              <p className="text-[15px] font-semibold text-ink tabular-nums tracking-tight">
                ¥{formatMoney(summary.balance, true)}
              </p>
            </div>
            <div>
              <p className="text-[11px] font-medium text-ink-muted mb-0.5">剩余净资产</p>
              <p
                className={`text-[15px] font-semibold tabular-nums tracking-tight ${
                  (summary.netWorth ?? 0) < 0 ? "text-vermilion" : "text-ink"
                }`}
              >
                ¥{formatMoney(summary.netWorth ?? 0)}
              </p>
            </div>
          </div>
        </section>

        {/* Compact Recessed Stone Monthly Budget Bar */}
        <section className="mb-5">
          <button
            type="button"
            onClick={() => {
              setBudgetInput(bdg && bdg.limit > 0 ? String(bdg.limit / 100) : "3000");
              setBudgetModalOpen(true);
            }}
            className="w-full text-left bg-stone-panel rounded-lg p-3.5 active:bg-stone-deep transition-colors"
          >
            {bdg && bdg.limit > 0 ? (
              <div>
                <div className="flex items-baseline justify-between mb-2">
                  <div className="flex items-baseline gap-2">
                    <span className="text-xs font-medium text-ink-muted">
                      {bdg.status === "exceeded" ? "日常预算超支" : "日常预算剩余"}
                    </span>
                    <span
                      className={`text-[15px] font-semibold tabular-nums ${
                        bdg.status === "exceeded" ? "text-vermilion" : "text-ink"
                      }`}
                    >
                      ¥{formatMoney(Math.abs(bdg.remaining))}
                    </span>
                  </div>
                  <div className="flex items-baseline gap-1.5">
                    <span className="text-[11px] text-ink-muted">
                      余{bdg.remainingDays}天 日均
                    </span>
                    <span className="text-xs font-medium text-ink tabular-nums">
                      ¥{formatMoney(bdg.dailyAvailable)}
                    </span>
                  </div>
                </div>
                <div className="w-full h-1 bg-stone-deep rounded-full overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${barColor}`}
                    style={{ width: `${Math.min(100, bdg.percent)}%` }}
                  />
                </div>
              </div>
            ) : (
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-ink">设置月度预算</span>
                <span className="text-cobalt font-medium">开启超支提醒</span>
              </div>
            )}
          </button>
        </section>

        {/* Search Input */}
        {showSearch && (
          <div className="relative mb-4">
            <Search
              size={15}
              strokeWidth={1.75}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-muted"
            />
            <input
              type="text"
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              placeholder="按备注关键词搜索"
              className="w-full bg-stone-panel rounded-md pl-9 pr-9 py-2.5 text-sm text-ink placeholder:text-ink-subtle outline-none border border-transparent focus:border-cobalt"
            />
            {searchText && (
              <button
                type="button"
                onClick={() => setSearchText("")}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-ink-muted"
              >
                <X size={15} />
              </button>
            )}
          </div>
        )}

        {/* Minimalist Pill Filter Row */}
        <section className="flex items-center gap-2 mb-5 overflow-x-auto no-scrollbar">
          {[
            { key: "all", label: "全部" },
            { key: "expense", label: "支出" },
            { key: "income", label: "收入" },
            { key: "transfer", label: "转账" },
          ].map((f) => (
            <button
              key={f.key}
              type="button"
              onClick={() => setFilterType(f.key)}
              className={`px-3.5 py-1.5 rounded-full text-xs font-medium transition-colors shrink-0 ${
                filterType === f.key
                  ? "bg-ink text-paper"
                  : "bg-stone-panel text-ink-muted hover:text-ink"
              }`}
            >
              {f.label}
            </button>
          ))}
        </section>

        {/* Hairline-Divided Daily Transaction List */}
        <section className="space-y-6">
          {loading ? (
            <div className="space-y-3">
              {[1, 2, 3].map((i) => (
                <div key={i} className="h-14 bg-stone-panel rounded-md animate-pulse" />
              ))}
            </div>
          ) : grouped.length === 0 ? (
            <div className="py-14 border-t border-hairline text-center">
              <p className="text-sm font-medium text-ink mb-1">本月暂无账单记录</p>
              <p className="text-xs text-ink-muted mb-5">记录日常支出与收入，随时掌握现金流向</p>
              <button
                type="button"
                onClick={() => openQuickAdd({ defaultType: activeAddType })}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md bg-ink text-paper text-xs font-medium active:opacity-85 transition-opacity"
              >
                <Plus size={14} strokeWidth={2} /> 记一笔
              </button>
            </div>
          ) : (
            grouped.map(([dayKey, group]) => (
              <div key={dayKey}>
                <div className="flex items-center justify-between pb-2 border-b border-hairline text-xs text-ink-muted">
                  <span className="font-medium">{group.label}</span>
                  <div className="flex items-center gap-3 tabular-nums">
                    {group.dayIncome > 0 && <span>收入 ¥{formatMoney(group.dayIncome)}</span>}
                    {group.dayExpense > 0 && <span>支出 ¥{formatMoney(group.dayExpense)}</span>}
                  </div>
                </div>

                <div className="divide-y divide-hairline">
                  {group.items.map((tx) => {
                    const isConfirming = confirmDeleteId === tx.id;
                    return (
                      <div
                        key={tx.id}
                        className="flex items-center justify-between gap-2 py-3.5"
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setConfirmDeleteId(null);
                            openQuickAdd({
                              tx: {
                                id: tx.id,
                                type: tx.type,
                                amount: tx.amount,
                                categoryId: tx.categoryId,
                                accountId: tx.accountId,
                                toAccountId: tx.toAccountId,
                                note: tx.note,
                                occurredAt: tx.occurredAt,
                              },
                            });
                          }}
                          className="flex-1 flex items-center justify-between gap-3 min-w-0 text-left active:opacity-70 transition-opacity"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <IconBadge
                              icon={tx.categoryIcon}
                              tone={
                                tx.type === "income"
                                  ? "income"
                                  : tx.type === "transfer"
                                  ? "transfer"
                                  : "neutral"
                              }
                              size="md"
                            />
                            <div className="min-w-0">
                              <p className="text-[15px] font-medium text-ink truncate">
                                {tx.categoryName}
                              </p>
                              <p className="text-xs text-ink-muted truncate mt-0.5">
                                {tx.note ||
                                  (tx.type === "transfer" && tx.toAccountName
                                    ? `${tx.accountName} 至 ${tx.toAccountName}`
                                    : tx.accountName)}
                              </p>
                            </div>
                          </div>

                          <div className="text-right shrink-0">
                            <p
                              className={`text-[15px] font-medium tabular-nums ${
                                tx.type === "income"
                                  ? "text-pine"
                                  : tx.type === "transfer" && tx.toAccountId
                                  ? "text-cobalt"
                                  : "text-ink"
                              }`}
                            >
                              {tx.type === "income"
                                ? "+"
                                : tx.type === "expense" || (tx.type === "transfer" && !tx.toAccountId)
                                ? "-"
                                : ""}
                              {formatMoney(tx.amount)}
                            </p>
                            <p className="text-[11px] text-ink-subtle tabular-nums mt-0.5">
                              {activeLedger?.isShared && tx.createdByName
                                ? `${tx.createdByName} · `
                                : ""}
                              {tx.accountName} {formatTimeShort(tx.occurredAt)}
                            </p>
                          </div>
                        </button>

                        <button
                          type="button"
                          disabled={deletingId === tx.id}
                          onClick={() => handleQuickDelete(tx)}
                          aria-label={isConfirming ? "确认删除" : "删除记录"}
                          className={`shrink-0 h-8 rounded-md flex items-center justify-center transition-colors ${
                            isConfirming
                              ? "px-2 bg-vermilion text-paper text-[11px] font-medium"
                              : "w-8 text-ink-subtle hover:text-vermilion hover:bg-stone-panel"
                          }`}
                        >
                          {isConfirming ? "确认删除" : <Trash2 size={14} strokeWidth={1.65} />}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))
          )}
        </section>
      </div>

      {/* Budget Setting Modal */}
      {budgetModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 px-5">
          <div className="w-full max-w-sm bg-paper border border-hairline rounded-lg p-5 space-y-4">
            <div>
              <h3 className="text-base font-semibold text-ink">设置月度总预算</h3>
              <p className="text-xs text-ink-muted mt-1">
                支出达到 80% 时预警，超过 100% 时记账自动提醒。输入 0 可关闭预算。
              </p>
            </div>
            <div className="flex items-center bg-stone-panel rounded-md px-3.5 py-2.5 border border-transparent focus-within:border-cobalt">
              <span className="text-base font-medium text-ink-muted mr-2">¥</span>
              <input
                type="number"
                inputMode="decimal"
                value={budgetInput}
                onChange={(e) => setBudgetInput(e.target.value)}
                className="w-full bg-transparent text-xl font-semibold text-ink outline-none tabular-nums"
                placeholder="3000"
              />
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setBudgetModalOpen(false)}
                className="flex-1 py-2.5 rounded-md bg-stone-panel text-ink text-xs font-medium"
              >
                取消
              </button>
              <button
                type="button"
                onClick={handleSaveTotalBudget}
                className="flex-1 py-2.5 rounded-md bg-cobalt text-paper text-xs font-medium"
              >
                保存预算
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
