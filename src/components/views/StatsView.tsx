"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  BarChart,
  Bar,
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from "recharts";
import {
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Plus,
  SlidersHorizontal,
} from "lucide-react";
import { useApp } from "@/components/AppShell";
import { IconBadge } from "@/components/IconBadge";
import { fetchWithCache, getCached } from "@/lib/client-cache";
import { useHorizontalSwipe } from "@/lib/use-horizontal-swipe";
import {
  formatDateGroup,
  formatMoney,
  formatTimeShort,
  getCurrentDay,
  getCurrentMonth,
  getCycleKeyForDate,
  getCycleRange,
  getDayRange,
} from "@/lib/format";

const SWISS_CHART_PALETTE = [
  "#141413",
  "#1D4ED8",
  "#15803D",
  "#D97706",
  "#7C3AED",
  "#DC2626",
  "#0284C7",
  "#0F766E",
];

interface DonutSliceInput {
  id: string;
  name: string;
  value: number;
  percent: number;
  color: string;
}

function LabeledDonutChart({
  data,
  centerLabel,
  centerValue,
  centerSub,
}: {
  data: DonutSliceInput[];
  centerLabel: string;
  centerValue: string;
  centerSub?: string;
}) {
  // Track placed Y positions per side within a single render pass to prevent label overlap
  const placedLeftYs: number[] = [];
  const placedRightYs: number[] = [];
  const RADIAN = Math.PI / 180;

  const renderCalloutLabel = (props: {
    cx?: number;
    cy?: number;
    midAngle?: number;
    outerRadius?: number;
    index?: number;
  }) => {
    const { cx = 0, cy = 0, midAngle = 0, outerRadius = 58, index = 0 } = props;
    const item = data[index];
    if (!item) return null;
    // Show callout lines for up to top 6 slices (including small ones like 3.9%)
    if (data.length > 1 && index >= 6) return null;

    // Single 100% slice: place clean bottom-right callout just like standard financial charts
    const effectiveAngle = data.length === 1 ? -90 : midAngle;
    const cos = Math.cos(-effectiveAngle * RADIAN);
    const sin = Math.sin(-effectiveAngle * RADIAN);

    const sx = cx + outerRadius * cos;
    const sy = cy + outerRadius * sin;
    let mx = cx + (outerRadius + 13) * cos;
    let my = cy + (outerRadius + 13) * sin;

    // Balance labels near 12 o'clock: if left side already has 2+ labels and slice is near top-center, route to open right side
    let isRight = data.length === 1 ? true : cos >= 0;
    if (!isRight && cos > -0.35 && sin < -0.8 && placedLeftYs.length >= 2) {
      isRight = true;
      mx = cx + Math.max(10, Math.abs(mx - cx) + 12);
    }
    const sideYs = isRight ? placedRightYs : placedLeftYs;

    // De-conflict vertically if adjacent small slices land close together
    for (let attempt = 0; attempt < 6; attempt++) {
      const clash = sideYs.some((py) => Math.abs(py - my) < 16);
      if (!clash) break;
      my += my < cy ? -16 : 16;
    }
    // Keep within vertical SVG bounds
    my = Math.max(14, Math.min(cy * 2 - 12, my));
    sideYs.push(my);

    const ex = mx + (isRight ? 12 : -12);
    const textX = ex + (isRight ? 4 : -4);
    const shortName = item.name.length > 6 ? `${item.name.slice(0, 5)}…` : item.name;
    const labelText = `${shortName} ${item.percent}%`;

    return (
      <g>
        <path
          d={`M ${sx},${sy} L ${mx},${my} L ${ex},${my}`}
          stroke={item.color}
          strokeWidth={1.25}
          fill="none"
        />
        <text
          x={textX}
          y={my}
          textAnchor={isRight ? "start" : "end"}
          dominantBaseline="central"
          fill="#4A4A46"
          fontSize={11}
          fontWeight={500}
        >
          {labelText}
        </text>
      </g>
    );
  };

  return (
    <div className="space-y-2">
      <div className="relative h-52 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={data}
              dataKey="value"
              nameKey="name"
              cx="50%"
              cy="50%"
              startAngle={90}
              endAngle={-270}
              innerRadius={42}
              outerRadius={58}
              minAngle={4}
              paddingAngle={0}
              stroke="none"
              labelLine={false}
              label={renderCalloutLabel}
              isAnimationActive={false}
            >
              {data.map((entry) => (
                <Cell key={entry.id} fill={entry.color} />
              ))}
            </Pie>
            <Tooltip
              formatter={(val: number) => `¥${formatMoney(Number(val))}`}
              contentStyle={{
                borderRadius: 6,
                border: "1px solid #E6E6E2",
                backgroundColor: "#FAFAFA",
                boxShadow: "none",
                fontSize: 12,
              }}
            />
          </PieChart>
        </ResponsiveContainer>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-[10px] text-ink-muted">{centerLabel}</span>
          <span className="text-sm font-semibold text-ink tabular-nums mt-0.5">{centerValue}</span>
          {centerSub && <span className="text-[10px] text-ink-subtle mt-0.5">{centerSub}</span>}
        </div>
      </div>

      {/* Crisp Color Legend Strip */}
      <div className="flex flex-wrap items-center justify-center gap-x-3.5 gap-y-1.5 px-2">
        {data.map((item) => (
          <div key={item.id} className="inline-flex items-center gap-1.5 text-[11px] text-ink-muted">
            <span
              className="w-2 h-2 rounded-full shrink-0"
              style={{ backgroundColor: item.color }}
            />
            <span className="text-ink font-medium">{item.name}</span>
            <span className="tabular-nums text-ink-subtle">{item.percent}%</span>
          </div>
        ))}
      </div>
    </div>
  );
}

type ReportTab = "overview" | "category" | "account";

interface DrilldownItem {
  id: string;
  amount: number;
  note: string;
  accountName: string;
  occurredAt: string;
}

interface CategorySlice {
  categoryId: string;
  name: string;
  icon: string;
  color: string;
  amount: number;
  count: number;
  percent: number;
  items: DrilldownItem[];
}

interface AccountFlowItem {
  accountId: string;
  name: string;
  type: string;
  icon: string;
  balance: number;
  inflow: number;
  outflow: number;
  net: number;
  count: number;
}

interface AssetSlice {
  accountId: string;
  name: string;
  type: string;
  icon: string;
  balance: number;
  percent: number;
}

interface LiabilitySlice {
  accountId: string;
  name: string;
  type: string;
  icon: string;
  debt: number;
  percent: number;
}

interface StatsResponse {
  period: "day" | "month" | "year";
  value: string;
  dailyBudgetCategoryIds?: string[] | null;
  summary: {
    totalExpense: number;
    totalDailyExpense?: number;
    totalIncome: number;
    balance: number;
    dailyAverageExpense: number;
    dailyAverageDailyExpense?: number;
    savingsRate: number | null;
    txCount: number;
    expenseCount: number;
    dailyExpenseCount?: number;
    incomeCount: number;
    maxExpense: {
      amount: number;
      categoryName: string;
      note: string;
      occurredAt: string;
    } | null;
  };
  categoryBreakdown: CategorySlice[];
  expenseBreakdown: CategorySlice[];
  dailyExpenseBreakdown?: CategorySlice[];
  incomeBreakdown: CategorySlice[];
  accountBreakdown: AccountFlowItem[];
  assetSummary: {
    totalAssets: number;
    totalLiabilities: number;
    netWorth: number;
  };
  assetBreakdown: AssetSlice[];
  liabilityBreakdown: LiabilitySlice[];
  trend: Array<{
    label: string;
    expense: number;
    dailyExpense?: number;
    income: number;
    balance: number;
  }>;
}

interface BudgetResponse {
  total: {
    limit: number;
    spent: number;
    remaining: number;
    percent: number;
    status: string;
  };
  categories: Array<{
    id: string;
    categoryId: string;
    categoryName: string;
    categoryIcon: string;
    categoryColor: string;
    limit: number;
    spent: number;
    remaining: number;
    percent: number;
    status: string;
  }>;
}

interface CategoryItem {
  id: string;
  name: string;
  type: "expense" | "income";
  icon: string;
  color: string;
}

function shiftDay(dayStr: string, delta: number): string {
  const [y, m, d] = dayStr.split("-").map(Number);
  const dt = new Date(y, m - 1, d + delta);
  return getCurrentDay(dt);
}

function shiftMonth(monthStr: string, delta: number): string {
  const [y, m] = monthStr.split("-").map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return getCurrentMonth(d);
}

export default function StatsPage() {
  const { billingCycleStartDay, refreshVersion, showToast, triggerRefresh } = useApp();
  const [reportTab, setReportTab] = useState<ReportTab>("overview");
  const [period, setPeriod] = useState<"day" | "month" | "year">("month");
  const [dayValue, setDayValue] = useState(() => getCurrentDay(new Date()));
  const [monthValue, setMonthValue] = useState(() =>
    getCycleKeyForDate(new Date(), billingCycleStartDay)
  );
  const [yearValue, setYearValue] = useState(() => String(new Date().getFullYear()));
  const [txType, setTxType] = useState<"daily" | "expense" | "income">("expense");
  const [trendMetric, setTrendMetric] = useState<"expense" | "daily">("expense");
  const [expandedCatId, setExpandedCatId] = useState<string | null>(null);

  const prevStartDayRef = useRef(billingCycleStartDay);
  useEffect(() => {
    if (prevStartDayRef.current !== billingCycleStartDay) {
      prevStartDayRef.current = billingCycleStartDay;
      setMonthValue(getCycleKeyForDate(new Date(), billingCycleStartDay));
    }
  }, [billingCycleStartDay]);

  const initialCycleKey = getCycleKeyForDate(new Date(), billingCycleStartDay);
  const initialStatsUrl = `/api/stats?period=month&value=${initialCycleKey}&type=expense&startDay=${billingCycleStartDay}`;
  const [stats, setStats] = useState<StatsResponse | null>(() =>
    getCached<StatsResponse>(initialStatsUrl)
  );
  const [budgets, setBudgets] = useState<BudgetResponse | null>(() =>
    getCached<BudgetResponse>(
      `/api/budgets?month=${initialCycleKey}&startDay=${billingCycleStartDay}`
    )
  );
  const [expenseCats, setExpenseCats] = useState<CategoryItem[]>(() => {
    const cached = getCached<{ categories?: CategoryItem[] }>("/api/categories");
    return (cached?.categories ?? []).filter((c) => c.type === "expense");
  });

  const [catBudgetModal, setCatBudgetModal] = useState(false);
  const [selectedCatId, setSelectedCatId] = useState("");
  const [budgetAmountInput, setBudgetAmountInput] = useState("");
  const [dailyScopeModal, setDailyScopeModal] = useState(false);
  const [draftDailyCats, setDraftDailyCats] = useState<string[] | null>(null);
  const [savingDailyScope, setSavingDailyScope] = useState(false);

  const activeValue =
    period === "day" ? dayValue : period === "month" ? monthValue : yearValue;

  const loadData = useCallback(async () => {
    const statsUrl = `/api/stats?period=${period}&value=${activeValue}&type=expense&startDay=${billingCycleStartDay}`;
    const bdgUrl = `/api/budgets?month=${monthValue}&startDay=${billingCycleStartDay}`;

    const cachedStats = getCached<StatsResponse>(statsUrl);
    if (cachedStats) setStats(cachedStats);
    if (period === "month") {
      const cachedBdg = getCached<BudgetResponse>(bdgUrl);
      if (cachedBdg) setBudgets(cachedBdg);
    }

    try {
      const [sRes, bRes, cRes] = await Promise.all([
        fetchWithCache<StatsResponse>(statsUrl, { force: true }),
        period === "month"
          ? fetchWithCache<BudgetResponse>(bdgUrl, { force: true })
          : Promise.resolve(null),
        fetchWithCache<{ categories?: CategoryItem[] }>("/api/categories"),
      ]);
      setStats(sRes);
      if (bRes) setBudgets(bRes);
      setExpenseCats((cRes.categories ?? []).filter((c) => c.type === "expense"));
    } catch {
      if (!cachedStats) showToast("加载统计失败", "warning");
    }
  }, [period, activeValue, monthValue, billingCycleStartDay, showToast]);

  useEffect(() => {
    loadData();
  }, [loadData, refreshVersion]);

  const handleShift = (delta: number) => {
    setExpandedCatId(null);
    if (period === "day") {
      setDayValue((d) => shiftDay(d, delta));
    } else if (period === "month") {
      setMonthValue((m) => shiftMonth(m, delta));
    } else {
      setYearValue((y) => String(Number(y) + delta));
    }
  };

  const handleSaveCategoryBudget = async () => {
    const val = Math.round(Number(budgetAmountInput) * 100);
    if (!Number.isFinite(val) || val < 0) return;
    await fetch("/api/budgets", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        month: "default",
        categoryId: selectedCatId || null,
        amount: val,
      }),
    });
    setCatBudgetModal(false);
    showToast(val === 0 ? "已取消该预算" : "预算已更新");
    triggerRefresh();
  };

  const cycleLabel =
    period === "day"
      ? getDayRange(dayValue).label
      : period === "month"
      ? getCycleRange(monthValue, billingCycleStartDay).label
      : `${yearValue}年`;

  const currentCycleKey = getCycleKeyForDate(new Date(), billingCycleStartDay);
  const activeBreakdown =
    txType === "daily"
      ? (stats?.dailyExpenseBreakdown ?? [])
      : txType === "income"
      ? (stats?.incomeBreakdown ?? [])
      : (stats?.expenseBreakdown ?? stats?.categoryBreakdown ?? []);
  const activeTotal =
    txType === "daily"
      ? (stats?.summary.totalDailyExpense ?? 0)
      : txType === "income"
      ? (stats?.summary.totalIncome ?? 0)
      : (stats?.summary.totalExpense ?? 0);

  const positiveAssetSlices = (stats?.assetBreakdown ?? []).filter((a) => a.balance > 0);
  const liabilitySlices = stats?.liabilityBreakdown ?? [];

  const openDailyScopeModal = () => {
    setDraftDailyCats(stats?.dailyBudgetCategoryIds ?? null);
    setDailyScopeModal(true);
  };

  const isDraftDailyCatSelected = (id: string) => {
    if (draftDailyCats === null) return id !== "__external_transfer__";
    return draftDailyCats.includes(id);
  };

  const toggleDraftDailyCat = (id: string) => {
    const base =
      draftDailyCats === null ? expenseCats.map((c) => c.id) : [...draftDailyCats];
    const next = base.includes(id) ? base.filter((x) => x !== id) : [...base, id];
    if (next.length === 0) {
      showToast("至少保留 1 个统计类型", "warning");
      return;
    }
    setDraftDailyCats(next);
  };

  const handleSaveDailyScope = async () => {
    setSavingDailyScope(true);
    try {
      const res = await fetch("/api/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ dailyBudgetCategoryIds: draftDailyCats }),
      });
      if (!res.ok) {
        showToast("保存统计范围失败", "warning");
        return;
      }
      setDailyScopeModal(false);
      showToast(
        draftDailyCats === null
          ? "已恢复默认（全部日常消费）"
          : `已更新日常预算范围（${draftDailyCats.length} 项）`
      );
      triggerRefresh();
    } catch {
      showToast("网络异常", "warning");
    } finally {
      setSavingDailyScope(false);
    }
  };

  const dailyScopeDesc =
    stats?.dailyBudgetCategoryIds && stats.dailyBudgetCategoryIds.length > 0
      ? `已自定义 ${stats.dailyBudgetCategoryIds.length} 个统计类型`
      : "不含转给他人";

  const REPORT_TABS: ReportTab[] = ["overview", "category", "account"];
  const swipeHandlers = useHorizontalSwipe({
    disabled: catBudgetModal || dailyScopeModal,
    onSwipeLeft: () => {
      setReportTab((cur) => {
        const idx = REPORT_TABS.indexOf(cur);
        return idx < REPORT_TABS.length - 1 ? REPORT_TABS[idx + 1] : cur;
      });
    },
    onSwipeRight: () => {
      setReportTab((cur) => {
        const idx = REPORT_TABS.indexOf(cur);
        return idx > 0 ? REPORT_TABS[idx - 1] : cur;
      });
    },
  });

  return (
    <div
      className="min-h-full bg-paper pt-safe px-4 pb-10 space-y-5"
      onTouchStart={swipeHandlers.onTouchStart}
      onTouchEnd={swipeHandlers.onTouchEnd}
    >
      {/* Header */}
      <header className="flex items-center justify-between pt-4">
        <h1 className="text-xl font-semibold text-ink tracking-tight">收支报表</h1>
        <div className="flex bg-stone-panel p-0.5 rounded-md">
          {(["day", "month", "year"] as const).map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => {
                setPeriod(p);
                setExpandedCatId(null);
              }}
              className={`px-2.5 py-1 text-xs font-medium rounded transition-colors ${
                period === p
                  ? "bg-paper text-ink border border-hairline"
                  : "text-ink-muted border border-transparent"
              }`}
            >
              {p === "day" ? "按日" : p === "month" ? "按月" : "按年"}
            </button>
          ))}
        </div>
      </header>

      {/* Sub-navigation Tabs (Swiss underline style) */}
      <div className="flex items-center gap-6 border-b border-hairline">
        {(
          [
            { key: "overview", label: "概览" },
            { key: "category", label: "分类" },
            { key: "account", label: "账户" },
          ] as const
        ).map((t) => {
          const active = reportTab === t.key;
          return (
            <button
              key={t.key}
              type="button"
              onClick={() => setReportTab(t.key)}
              className={`pb-2.5 text-sm font-medium border-b-2 -mb-px transition-colors ${
                active
                  ? "border-ink text-ink"
                  : "border-transparent text-ink-muted hover:text-ink"
              }`}
            >
              {t.label}
            </button>
          );
        })}
      </div>

      {/* Period Selector */}
      <div className="flex items-center justify-between bg-stone-panel rounded-md px-2 py-1.5">
        <button
          type="button"
          onClick={() => handleShift(-1)}
          className="p-1.5 rounded text-ink-muted hover:text-ink active:bg-stone-deep"
          aria-label="上一周期"
        >
          <ChevronLeft size={16} strokeWidth={1.75} />
        </button>
        <button
          type="button"
          onClick={() => {
            if (period === "day") setDayValue(getCurrentDay(new Date()));
            else if (period === "month") setMonthValue(currentCycleKey);
            else setYearValue(String(new Date().getFullYear()));
          }}
          className="text-sm font-semibold text-ink tabular-nums px-2 py-0.5 rounded active:bg-stone-deep"
          title="回到当前周期"
        >
          {cycleLabel}
        </button>
        <button
          type="button"
          onClick={() => handleShift(1)}
          className="p-1.5 rounded text-ink-muted hover:text-ink active:bg-stone-deep"
          aria-label="下一周期"
        >
          <ChevronRight size={16} strokeWidth={1.75} />
        </button>
      </div>

      {/* ==================== TAB 1: OVERVIEW ==================== */}
      {reportTab === "overview" && (
        <div className="space-y-6">
          {/* Ledger Summary Hero */}
          <section className="space-y-4 pb-5 border-b border-hairline">
            <div>
              <div className="flex items-baseline justify-between mb-1">
                <p className="text-xs font-medium text-ink-muted">
                  {period === "day" ? "当日结余" : period === "month" ? "本周期结余" : "本年结余"}
                </p>
                <span className="text-[11px] text-ink-subtle tabular-nums">
                  共 {stats?.summary.txCount ?? 0} 笔记录
                </span>
              </div>
              <p
                className={`text-[30px] leading-[36px] font-semibold tabular-nums tracking-[-0.03em] ${
                  (stats?.summary.balance ?? 0) < 0 ? "text-vermilion" : "text-ink"
                }`}
              >
                ¥{formatMoney(stats?.summary.balance ?? 0, true)}
              </p>
            </div>

            <div className="grid grid-cols-2 gap-4 pt-3 border-t border-hairline">
              <div>
                <p className="text-[11px] font-medium text-ink-muted">总支出</p>
                <p className="text-lg font-semibold text-ink tabular-nums mt-0.5">
                  ¥{formatMoney(stats?.summary.totalExpense ?? 0)}
                </p>
                <p className="text-[11px] text-ink-subtle mt-0.5 tabular-nums">
                  {period === "day" ? (
                    <>{stats?.summary.expenseCount ?? 0} 笔支出</>
                  ) : (
                    <>
                      日均 ¥{formatMoney(stats?.summary.dailyAverageExpense ?? 0)} ·{" "}
                      {stats?.summary.expenseCount ?? 0} 笔
                    </>
                  )}
                </p>
              </div>
              <div className="pl-4 border-l border-hairline">
                <p className="text-[11px] font-medium text-ink-muted">总收入</p>
                <p className="text-lg font-semibold text-pine tabular-nums mt-0.5">
                  ¥{formatMoney(stats?.summary.totalIncome ?? 0)}
                </p>
                <p className="text-[11px] text-ink-subtle mt-0.5 tabular-nums">
                  {stats?.summary.incomeCount ?? 0} 笔入账
                </p>
              </div>
            </div>

            {/* Key Insights Strip */}
            <div className="grid grid-cols-2 gap-2.5">
              <div className="bg-stone-panel rounded-md px-3 py-2.5">
                <p className="text-[11px] text-ink-muted">结余率 (储蓄率)</p>
                <p className="text-sm font-semibold text-ink tabular-nums mt-0.5">
                  {stats?.summary.savingsRate !== null && stats?.summary.savingsRate !== undefined
                    ? `${stats.summary.savingsRate}%`
                    : "—"}
                </p>
              </div>
              <div className="bg-stone-panel rounded-md px-3 py-2.5 min-w-0">
                <p className="text-[11px] text-ink-muted">单笔最高支出</p>
                {stats?.summary.maxExpense ? (
                  <p className="text-sm font-semibold text-ink tabular-nums mt-0.5 truncate">
                    ¥{formatMoney(stats.summary.maxExpense.amount)}{" "}
                    <span className="text-[11px] font-normal text-ink-muted">
                      {stats.summary.maxExpense.categoryName}
                    </span>
                  </p>
                ) : (
                  <p className="text-sm font-semibold text-ink-subtle mt-0.5">—</p>
                )}
              </div>
            </div>

            {/* Daily Budget Spending Card */}
            <button
              type="button"
              onClick={() => {
                setTxType("daily");
                setExpandedCatId(null);
                setReportTab("category");
              }}
              className="w-full flex items-center justify-between gap-3 bg-stone-panel rounded-md px-3.5 py-2.5 text-left active:bg-stone-deep transition-colors"
            >
              <div className="min-w-0">
                <p className="text-[11px] font-medium text-ink-muted">日常预算支出</p>
                <p className="text-[11px] text-ink-subtle mt-0.5 tabular-nums truncate">
                  {period === "day" ? (
                    <>
                      {dailyScopeDesc} · {stats?.summary.dailyExpenseCount ?? 0} 笔
                    </>
                  ) : (
                    <>
                      {dailyScopeDesc} · 日均 ¥
                      {formatMoney(stats?.summary.dailyAverageDailyExpense ?? 0)} ·{" "}
                      {stats?.summary.dailyExpenseCount ?? 0} 笔
                    </>
                  )}
                </p>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <span className="text-sm font-semibold text-ink tabular-nums">
                  ¥{formatMoney(stats?.summary.totalDailyExpense ?? 0)}
                </span>
                <ChevronRight size={14} strokeWidth={1.75} className="text-ink-subtle" />
              </div>
            </button>
          </section>

          {/* Trend Chart */}
          <section className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-ink">
                {period === "day"
                  ? trendMetric === "daily"
                    ? "分时日常预算趋势"
                    : "分时支出趋势"
                  : period === "month"
                  ? trendMetric === "daily"
                    ? "每日日常预算趋势"
                    : "每日支出趋势"
                  : "月度收支趋势"}
              </h2>
              <div className="flex items-center gap-2 text-[11px] text-ink-subtle">
                {period !== "year" && (
                  <div className="flex bg-stone-panel p-0.5 rounded-md">
                    {(["expense", "daily"] as const).map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => setTrendMetric(m)}
                        className={`px-2 py-0.5 text-[11px] font-medium rounded transition-colors ${
                          trendMetric === m
                            ? "bg-paper text-ink border border-hairline"
                            : "text-ink-muted border border-transparent"
                        }`}
                      >
                        {m === "expense" ? "总支出" : "日常预算"}
                      </button>
                    ))}
                  </div>
                )}
                {period === "year" && (
                  <>
                    <span className="inline-flex items-center gap-1">
                      <span className="w-2 h-2 rounded-full bg-pine" /> 收入
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <span className="w-2 h-2 rounded-full bg-cobalt" /> 支出
                    </span>
                  </>
                )}
                <span>单位 元</span>
              </div>
            </div>
            <div className="h-44 w-full bg-stone-panel/60 rounded-lg p-2.5 border border-hairline">
              <ResponsiveContainer width="100%" height="100%">
                {period !== "year" ? (
                  <BarChart
                    data={stats?.trend ?? []}
                    margin={{ top: 6, right: 6, left: -24, bottom: 0 }}
                  >
                    <CartesianGrid strokeDasharray="2 3" vertical={false} stroke="#E6E6E2" />
                    <XAxis
                      dataKey="label"
                      tick={{ fontSize: 10, fill: "#6B6B65" }}
                      axisLine={false}
                      tickLine={false}
                      interval={period === "day" ? 3 : 4}
                    />
                    <YAxis
                      tick={{ fontSize: 10, fill: "#6B6B65" }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <Tooltip
                      formatter={(val: number, name: string) => [
                        `¥${Number(val).toFixed(2)}`,
                        name === "dailyExpense"
                          ? "日常预算"
                          : name === "expense"
                          ? "总支出"
                          : "收入",
                      ]}
                      contentStyle={{
                        borderRadius: 6,
                        border: "1px solid #E6E6E2",
                        backgroundColor: "#FAFAFA",
                        boxShadow: "none",
                        fontSize: 12,
                      }}
                    />
                    <Bar
                      dataKey={trendMetric === "daily" ? "dailyExpense" : "expense"}
                      fill="#1D4ED8"
                      radius={[2, 2, 0, 0]}
                      maxBarSize={12}
                      isAnimationActive={false}
                    />
                  </BarChart>
                ) : (
                  <LineChart
                    data={stats?.trend ?? []}
                    margin={{ top: 8, right: 8, left: -20, bottom: 0 }}
                  >
                    <CartesianGrid strokeDasharray="2 3" vertical={false} stroke="#E6E6E2" />
                    <XAxis
                      dataKey="label"
                      tick={{ fontSize: 10, fill: "#6B6B65" }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <YAxis
                      tick={{ fontSize: 10, fill: "#6B6B65" }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <Tooltip
                      formatter={(val: number, name: string) => [
                        `¥${Number(val).toFixed(2)}`,
                        name === "income" ? "收入" : "支出",
                      ]}
                      contentStyle={{
                        borderRadius: 6,
                        border: "1px solid #E6E6E2",
                        backgroundColor: "#FAFAFA",
                        boxShadow: "none",
                        fontSize: 12,
                      }}
                    />
                    <Line
                      type="monotone"
                      dataKey="income"
                      stroke="#15803D"
                      strokeWidth={2}
                      dot={{ r: 2.5, fill: "#15803D" }}
                      isAnimationActive={false}
                    />
                    <Line
                      type="monotone"
                      dataKey="expense"
                      stroke="#1D4ED8"
                      strokeWidth={2}
                      dot={{ r: 2.5, fill: "#1D4ED8" }}
                      isAnimationActive={false}
                    />
                  </LineChart>
                )}
              </ResponsiveContainer>
            </div>
          </section>

          {/* Expense Distribution Top 5 */}
          <section className="space-y-2.5 pt-2 border-t border-hairline">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-ink">支出分布</h2>
              {(stats?.expenseBreakdown?.length ?? 0) > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setTxType("expense");
                    setReportTab("category");
                  }}
                  className="text-xs text-cobalt font-medium"
                >
                  查看明细
                </button>
              )}
            </div>
            {!stats || stats.expenseBreakdown.length === 0 ? (
              <div className="py-5 text-center text-xs text-ink-muted bg-stone-panel/50 rounded-md">
                本周期暂无支出记录
              </div>
            ) : (
              <div className="divide-y divide-hairline">
                {stats.expenseBreakdown.slice(0, 5).map((cat, idx) => (
                  <button
                    key={cat.categoryId}
                    type="button"
                    onClick={() => {
                      setTxType("expense");
                      setExpandedCatId(cat.categoryId);
                      setReportTab("category");
                    }}
                    className="w-full flex items-center gap-3 py-2.5 text-left active:bg-stone-panel/60 transition-colors"
                  >
                    <IconBadge icon={cat.icon} tone="neutral" size="sm" />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-baseline justify-between text-xs mb-1">
                        <span className="font-medium text-ink truncate">
                          {cat.name}
                          <span className="text-ink-subtle font-normal ml-1.5">
                            {cat.count}笔
                          </span>
                        </span>
                        <span className="font-medium text-ink tabular-nums shrink-0">
                          ¥{formatMoney(cat.amount)}{" "}
                          <span className="text-ink-subtle font-normal ml-1">{cat.percent}%</span>
                        </span>
                      </div>
                      <div className="w-full h-1 bg-stone-panel rounded-full overflow-hidden">
                        <div
                          className="h-full rounded-full"
                          style={{
                            width: `${Math.min(100, Math.max(2, cat.percent))}%`,
                            backgroundColor:
                              SWISS_CHART_PALETTE[idx % SWISS_CHART_PALETTE.length],
                          }}
                        />
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </section>

          {/* Income Sources Top 5 */}
          <section className="space-y-2.5 pt-2 border-t border-hairline">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-ink">收入来源</h2>
              {(stats?.incomeBreakdown?.length ?? 0) > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setTxType("income");
                    setReportTab("category");
                  }}
                  className="text-xs text-cobalt font-medium"
                >
                  查看明细
                </button>
              )}
            </div>
            {!stats || stats.incomeBreakdown.length === 0 ? (
              <div className="py-5 text-center text-xs text-ink-muted bg-stone-panel/50 rounded-md">
                本周期暂无收入记录
              </div>
            ) : (
              <div className="divide-y divide-hairline">
                {stats.incomeBreakdown.slice(0, 5).map((cat) => (
                  <button
                    key={cat.categoryId}
                    type="button"
                    onClick={() => {
                      setTxType("income");
                      setExpandedCatId(cat.categoryId);
                      setReportTab("category");
                    }}
                    className="w-full flex items-center gap-3 py-2.5 text-left active:bg-stone-panel/60 transition-colors"
                  >
                    <IconBadge icon={cat.icon} tone="income" size="sm" />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-baseline justify-between text-xs mb-1">
                        <span className="font-medium text-ink truncate">
                          {cat.name}
                          <span className="text-ink-subtle font-normal ml-1.5">
                            {cat.count}笔
                          </span>
                        </span>
                        <span className="font-medium text-pine tabular-nums shrink-0">
                          +¥{formatMoney(cat.amount)}{" "}
                          <span className="text-ink-subtle font-normal ml-1">{cat.percent}%</span>
                        </span>
                      </div>
                      <div className="w-full h-1 bg-stone-panel rounded-full overflow-hidden">
                        <div
                          className="h-full rounded-full bg-pine"
                          style={{ width: `${Math.min(100, Math.max(2, cat.percent))}%` }}
                        />
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </section>

          {/* Budget Management (month mode only) */}
          {period === "month" && (
            <section className="space-y-3 pt-4 border-t border-hairline">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-sm font-semibold text-ink">月度预算管理</h2>
                  <p className="text-[11px] text-ink-muted mt-0.5">
                    仅统计日常消费（不含转给他人），超支自动提醒
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedCatId("");
                    setBudgetAmountInput(
                      budgets?.total.limit ? String(budgets.total.limit / 100) : "3000"
                    );
                    setCatBudgetModal(true);
                  }}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md bg-stone-panel text-ink text-xs font-medium active:bg-stone-deep"
                >
                  <Plus size={13} strokeWidth={2} /> 设置预算
                </button>
              </div>

              {budgets && budgets.total.limit > 0 && (
                <div className="bg-stone-panel rounded-lg p-3.5">
                  <div className="flex justify-between text-xs mb-2">
                    <span className="font-medium text-ink">月度总预算</span>
                    <span className="text-ink-muted tabular-nums">
                      ¥{formatMoney(budgets.total.spent)} / ¥{formatMoney(budgets.total.limit)} (
                      {budgets.total.percent}%)
                    </span>
                  </div>
                  <div className="w-full h-1.5 bg-paper rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full ${
                        budgets.total.status === "exceeded"
                          ? "bg-vermilion"
                          : budgets.total.status === "warning"
                          ? "bg-amber-600"
                          : "bg-cobalt"
                      }`}
                      style={{ width: `${Math.min(100, budgets.total.percent)}%` }}
                    />
                  </div>
                </div>
              )}

              {budgets && budgets.categories.length > 0 ? (
                <div className="divide-y divide-hairline">
                  {budgets.categories.map((cb) => (
                    <button
                      key={cb.id}
                      type="button"
                      onClick={() => {
                        setSelectedCatId(cb.categoryId);
                        setBudgetAmountInput(String(cb.limit / 100));
                        setCatBudgetModal(true);
                      }}
                      className="w-full text-left py-3 active:bg-stone-panel/60 transition-colors"
                    >
                      <div className="flex items-center justify-between text-xs mb-1.5">
                        <span className="font-medium text-ink flex items-center gap-2">
                          <IconBadge icon={cb.categoryIcon} size="sm" />
                          {cb.categoryName}
                        </span>
                        <span
                          className={`tabular-nums font-medium ${
                            cb.status === "exceeded"
                              ? "text-vermilion"
                              : cb.status === "warning"
                              ? "text-amber-700"
                              : "text-ink-muted"
                          }`}
                        >
                          ¥{formatMoney(cb.spent)} / ¥{formatMoney(cb.limit)} ({cb.percent}%)
                        </span>
                      </div>
                      <div className="w-full h-1 bg-stone-panel rounded-full overflow-hidden">
                        <div
                          className={`h-full rounded-full ${
                            cb.status === "exceeded"
                              ? "bg-vermilion"
                              : cb.status === "warning"
                              ? "bg-amber-600"
                              : "bg-cobalt"
                          }`}
                          style={{ width: `${Math.min(100, cb.percent)}%` }}
                        />
                      </div>
                    </button>
                  ))}
                </div>
              ) : (
                <div className="text-xs text-ink-muted py-4 text-center bg-stone-panel/50 rounded-md">
                  可点击右上角「设置预算」为餐饮、购物等分类单独设置每月额度
                </div>
              )}
            </section>
          )}
        </div>
      )}

      {/* ==================== TAB 2: CATEGORY DRILL-DOWN ==================== */}
      {reportTab === "category" && (
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-ink">
              {txType === "daily"
                ? "日常预算分类排行"
                : txType === "expense"
                ? "总支出分类排行"
                : "收入分类排行"}
            </h2>
            <div className="flex bg-stone-panel p-0.5 rounded-md shrink-0">
              {(["daily", "expense", "income"] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => {
                    setTxType(t);
                    setExpandedCatId(null);
                  }}
                  className={`px-2 py-1 text-xs font-medium rounded transition-colors ${
                    txType === t
                      ? "bg-paper text-ink border border-hairline"
                      : "text-ink-muted border border-transparent"
                  }`}
                >
                  {t === "daily" ? "日常预算" : t === "expense" ? "总支出" : "收入"}
                </button>
              ))}
            </div>
          </div>

          {txType === "daily" && (
            <div className="flex items-center justify-between gap-2 -mt-2">
              <p className="text-[11px] text-ink-muted truncate">
                {stats?.dailyBudgetCategoryIds && stats.dailyBudgetCategoryIds.length > 0
                  ? `当前统计已选 ${stats.dailyBudgetCategoryIds.length} 个类型 · 与月度总预算同步`
                  : "默认统计全部日常消费（不含转给他人）"}
              </p>
              <button
                type="button"
                onClick={openDailyScopeModal}
                className="inline-flex items-center gap-1 text-[11px] font-medium text-cobalt shrink-0"
              >
                <SlidersHorizontal size={12} strokeWidth={1.75} />
                设置类型
              </button>
            </div>
          )}

          {activeBreakdown.length === 0 ? (
            <div className="py-10 text-center text-xs text-ink-muted bg-stone-panel/50 rounded-md">
              暂无该周期分类数据
            </div>
          ) : (
            <>
              {/* Donut Chart with Radial Callouts & Legend */}
              <LabeledDonutChart
                data={activeBreakdown.map((entry, idx) => ({
                  id: entry.categoryId,
                  name: entry.name,
                  value: entry.amount,
                  percent: entry.percent,
                  color:
                    txType === "income"
                      ? idx === 0
                        ? "#15803D"
                        : SWISS_CHART_PALETTE[(idx + 1) % SWISS_CHART_PALETTE.length]
                      : SWISS_CHART_PALETTE[idx % SWISS_CHART_PALETTE.length],
                }))}
                centerLabel={
                  txType === "daily"
                    ? "日常消费"
                    : txType === "income"
                    ? "总收入"
                    : "总支出"
                }
                centerValue={`¥${formatMoney(activeTotal)}`}
                centerSub={`${activeBreakdown.length} 个分类`}
              />

              <p className="text-[11px] text-ink-subtle">点击任意分类可展开明细记录</p>

              {/* Expandable Category Breakdown List */}
              <div className="divide-y divide-hairline border-t border-hairline">
                {activeBreakdown.map((cat, idx) => {
                  const barTint =
                    txType === "income" && idx === 0
                      ? "#15803D"
                      : SWISS_CHART_PALETTE[idx % SWISS_CHART_PALETTE.length];
                  const isOpen = expandedCatId === cat.categoryId;

                  return (
                    <div key={cat.categoryId}>
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedCatId(isOpen ? null : cat.categoryId)
                        }
                        className="w-full flex items-center gap-3 py-3 text-left active:bg-stone-panel/60 transition-colors"
                      >
                        <IconBadge
                          icon={cat.icon}
                          tone={txType === "income" ? "income" : "neutral"}
                          size="sm"
                        />
                        <div className="flex-1 min-w-0">
                          <div className="flex items-baseline justify-between text-xs mb-1.5">
                            <span className="font-medium text-ink truncate">
                              {cat.name}
                              <span className="text-ink-subtle font-normal ml-1.5">
                                {cat.count}笔
                              </span>
                            </span>
                            <span className="font-medium text-ink tabular-nums shrink-0 flex items-center gap-1">
                              <span>¥{formatMoney(cat.amount)}</span>
                              <span className="text-ink-subtle font-normal">{cat.percent}%</span>
                              <ChevronDown
                                size={13}
                                strokeWidth={1.75}
                                className={`text-ink-subtle transition-transform ${
                                  isOpen ? "rotate-180" : ""
                                }`}
                              />
                            </span>
                          </div>
                          <div className="w-full h-1 bg-stone-panel rounded-full overflow-hidden">
                            <div
                              className="h-full rounded-full"
                              style={{
                                width: `${Math.min(100, Math.max(2, cat.percent))}%`,
                                backgroundColor: barTint,
                              }}
                            />
                          </div>
                        </div>
                      </button>

                      {isOpen && cat.items && cat.items.length > 0 && (
                        <div className="bg-stone-panel/60 rounded-md px-3 py-1.5 mb-3 divide-y divide-hairline/70">
                          {cat.items.map((item) => (
                            <div
                              key={item.id}
                              className="flex items-center justify-between gap-2 py-2 text-xs"
                            >
                              <div className="min-w-0">
                                <p className="text-ink font-medium truncate">{item.note}</p>
                                <p className="text-[11px] text-ink-muted mt-0.5 tabular-nums">
                                  {formatDateGroup(item.occurredAt)} {formatTimeShort(item.occurredAt)}{" "}
                                  · {item.accountName}
                                </p>
                              </div>
                              <span
                                className={`font-medium tabular-nums shrink-0 ${
                                  txType === "income" ? "text-pine" : "text-ink"
                                }`}
                              >
                                {txType === "income" ? "+" : "-"}¥{formatMoney(item.amount)}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>
      )}

      {/* ==================== TAB 3: ACCOUNTS & ASSETS ==================== */}
      {reportTab === "account" && (
        <div className="space-y-6">
          {/* Asset Distribution */}
          <section className="space-y-3">
            <div className="flex items-baseline justify-between">
              <h2 className="text-sm font-semibold text-ink">资产类账户分布</h2>
              <span className="text-xs font-semibold text-pine tabular-nums">
                总资产 ¥{formatMoney(stats?.assetSummary.totalAssets ?? 0)}
              </span>
            </div>

            {positiveAssetSlices.length === 0 ? (
              <div className="py-6 text-center text-xs text-ink-muted bg-stone-panel/50 rounded-md">
                暂无正余额资产账户
              </div>
            ) : (
              <>
                <LabeledDonutChart
                  data={positiveAssetSlices.map((entry, idx) => ({
                    id: entry.accountId,
                    name: entry.name,
                    value: entry.balance,
                    percent: entry.percent,
                    color: SWISS_CHART_PALETTE[idx % SWISS_CHART_PALETTE.length],
                  }))}
                  centerLabel="净资产"
                  centerValue={`¥${formatMoney(stats?.assetSummary.netWorth ?? 0)}`}
                />

                <div className="divide-y divide-hairline">
                  {positiveAssetSlices.map((acc, idx) => (
                    <div key={acc.accountId} className="flex items-center gap-3 py-2.5">
                      <IconBadge icon={acc.icon} size="sm" />
                      <div className="flex-1 min-w-0">
                        <div className="flex items-baseline justify-between text-xs mb-1">
                          <span className="font-medium text-ink truncate">{acc.name}</span>
                          <span className="font-medium text-ink tabular-nums shrink-0">
                            ¥{formatMoney(acc.balance)}{" "}
                            <span className="text-ink-subtle font-normal ml-1">{acc.percent}%</span>
                          </span>
                        </div>
                        <div className="w-full h-1 bg-stone-panel rounded-full overflow-hidden">
                          <div
                            className="h-full rounded-full"
                            style={{
                              width: `${Math.min(100, Math.max(2, acc.percent))}%`,
                              backgroundColor:
                                SWISS_CHART_PALETTE[idx % SWISS_CHART_PALETTE.length],
                            }}
                          />
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </>
            )}
          </section>

          {/* Liability Distribution */}
          <section className="space-y-3 pt-4 border-t border-hairline">
            <div className="flex items-baseline justify-between">
              <h2 className="text-sm font-semibold text-ink">负债类账户统计</h2>
              <span className="text-xs font-semibold text-vermilion tabular-nums">
                总负债 ¥{formatMoney(stats?.assetSummary.totalLiabilities ?? 0)}
              </span>
            </div>

            {liabilitySlices.length === 0 ? (
              <div className="py-5 text-center text-xs text-ink-muted bg-stone-panel/50 rounded-md">
                当前无信用 / 负债账户欠款
              </div>
            ) : (
              <div className="divide-y divide-hairline">
                {liabilitySlices.map((acc) => (
                  <div key={acc.accountId} className="flex items-center gap-3 py-2.5">
                    <IconBadge icon={acc.icon} size="sm" />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-baseline justify-between text-xs mb-1">
                        <span className="font-medium text-ink truncate">{acc.name}</span>
                        <span className="font-medium text-vermilion tabular-nums shrink-0">
                          ¥{formatMoney(acc.debt)}{" "}
                          <span className="text-ink-subtle font-normal ml-1">{acc.percent}%</span>
                        </span>
                      </div>
                      <div className="w-full h-1 bg-stone-panel rounded-full overflow-hidden">
                        <div
                          className="h-full rounded-full bg-vermilion"
                          style={{ width: `${Math.min(100, Math.max(2, acc.percent))}%` }}
                        />
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Period Account Flow */}
          <section className="space-y-3 pt-4 border-t border-hairline">
            <div className="flex items-baseline justify-between">
              <h2 className="text-sm font-semibold text-ink">
                {period === "day"
                  ? "当日各账户流向"
                  : period === "month"
                  ? "本周期各账户流向"
                  : "本年各账户流向"}
              </h2>
              <span className="text-[11px] text-ink-subtle">含互转与外部收支</span>
            </div>

            <div className="divide-y divide-hairline">
              {(stats?.accountBreakdown ?? []).map((acc) => (
                <div key={acc.accountId} className="py-3 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <IconBadge icon={acc.icon} size="sm" />
                    <div className="min-w-0">
                      <p className="text-xs font-medium text-ink truncate">
                        {acc.name}
                        <span className="text-ink-subtle font-normal ml-1.5">
                          {acc.count}笔
                        </span>
                      </p>
                      <p className="text-[11px] text-ink-muted tabular-nums mt-0.5">
                        流入 ¥{formatMoney(acc.inflow)} · 流出 ¥{formatMoney(acc.outflow)}
                      </p>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <p
                      className={`text-xs font-semibold tabular-nums ${
                        acc.net > 0
                          ? "text-pine"
                          : acc.net < 0
                          ? "text-ink"
                          : "text-ink-subtle"
                      }`}
                    >
                      {acc.net === 0 ? "¥0.00" : `¥${formatMoney(acc.net, true)}`}
                    </p>
                    <p className="text-[10px] text-ink-subtle tabular-nums mt-0.5">净变动</p>
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}

      {/* Budget Edit Modal */}
      {catBudgetModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 px-5">
          <div className="w-full max-w-sm bg-paper border border-hairline rounded-lg p-5 space-y-4">
            <h3 className="text-base font-semibold text-ink">设置月度预算</h3>
            <div className="space-y-3">
              <div>
                <label className="block text-xs text-ink-muted mb-1">预算范围</label>
                <select
                  value={selectedCatId}
                  onChange={(e) => setSelectedCatId(e.target.value)}
                  className="w-full bg-stone-panel rounded-md px-3 py-2.5 text-sm text-ink outline-none"
                >
                  <option value="">全月总预算</option>
                  {expenseCats.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs text-ink-muted mb-1">
                  每月上限（元，填 0 取消）
                </label>
                <input
                  type="number"
                  inputMode="decimal"
                  value={budgetAmountInput}
                  onChange={(e) => setBudgetAmountInput(e.target.value)}
                  placeholder="例如：1500"
                  className="w-full bg-stone-panel rounded-md px-3 py-2.5 text-base font-semibold text-ink outline-none tabular-nums border border-transparent focus:border-cobalt"
                />
              </div>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setCatBudgetModal(false)}
                className="flex-1 py-2.5 rounded-md bg-stone-panel text-ink text-xs font-medium"
              >
                取消
              </button>
              <button
                type="button"
                onClick={handleSaveCategoryBudget}
                className="flex-1 py-2.5 rounded-md bg-cobalt text-paper text-xs font-medium"
              >
                保存预算
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Daily Budget Scope Modal */}
      {dailyScopeModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 px-5">
          <div className="w-full max-w-sm bg-paper border border-hairline rounded-lg p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-ink">设置日常预算统计类型</h3>
              {draftDailyCats !== null && (
                <button
                  type="button"
                  onClick={() => setDraftDailyCats(null)}
                  className="text-xs text-cobalt font-medium"
                >
                  恢复默认
                </button>
              )}
            </div>
            <p className="text-xs text-ink-muted">
              勾选计入「日常预算」与月度总预算的消费分类，未勾选的分类仍保留在「总支出」中。
            </p>
            <div className="flex flex-wrap gap-1.5 max-h-56 overflow-y-auto py-1">
              {expenseCats.map((cat) => {
                const selected = isDraftDailyCatSelected(cat.id);
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => toggleDraftDailyCat(cat.id)}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors ${
                      selected
                        ? "bg-ink text-paper"
                        : "bg-stone-panel text-ink-muted hover:text-ink"
                    }`}
                  >
                    {selected && <Check size={12} strokeWidth={2.25} />}
                    <span>{cat.name}</span>
                  </button>
                );
              })}
              {(() => {
                const selected = isDraftDailyCatSelected("__external_transfer__");
                return (
                  <button
                    type="button"
                    onClick={() => toggleDraftDailyCat("__external_transfer__")}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors ${
                      selected
                        ? "bg-ink text-paper"
                        : "bg-stone-panel text-ink-muted hover:text-ink"
                    }`}
                  >
                    {selected && <Check size={12} strokeWidth={2.25} />}
                    <span>转账给他人</span>
                  </button>
                );
              })()}
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setDailyScopeModal(false)}
                className="flex-1 py-2.5 rounded-md bg-stone-panel text-ink text-xs font-medium"
              >
                取消
              </button>
              <button
                type="button"
                disabled={savingDailyScope}
                onClick={handleSaveDailyScope}
                className="flex-1 py-2.5 rounded-md bg-cobalt text-paper text-xs font-medium disabled:opacity-50"
              >
                {savingDailyScope ? "保存中..." : "保存设置"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
