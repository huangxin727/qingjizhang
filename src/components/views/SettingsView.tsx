"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  Download,
  Upload,
  Cloud,
  HardDrive,
  Smartphone,
  Zap,
  Plus,
  Trash2,
  LogOut,
  Copy,
  FileSpreadsheet,
  CalendarClock,
  RefreshCw,
  ChevronDown,
  Users,
  BookOpen,
  UserCheck,
  SlidersHorizontal,
  Check,
} from "lucide-react";
import { useApp } from "@/components/AppShell";
import { IconBadge, AVAILABLE_ICONS } from "@/components/IconBadge";
import { fetchWithCache, getCached } from "@/lib/client-cache";
import { getCycleKeyForDate, getCycleRange } from "@/lib/format";

interface CategoryItem {
  id: string;
  name: string;
  type: "expense" | "income";
  icon: string;
  color: string;
  isSystem: boolean;
}

export default function SettingsPage() {
  const {
    currentUser,
    activeLedger,
    ledgers,
    switchLedger,
    refreshLedgers,
    billingCycleStartDay,
    setBillingCycleStartDay,
    hasNewVersion,
    reloadApp,
    showToast,
    triggerRefresh,
    refreshVersion,
  } = useApp();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [savingCycle, setSavingCycle] = useState(false);
  const [showAdvancedInfo, setShowAdvancedInfo] = useState(false);
  const [ledgerModal, setLedgerModal] = useState<"create" | "join" | null>(null);
  const [newLedgerName, setNewLedgerName] = useState("");
  const [joinCode, setJoinCode] = useState("");
  const [ledgerSubmitting, setLedgerSubmitting] = useState(false);

  const handleCreateLedger = async () => {
    if (!newLedgerName.trim()) {
      showToast("请输入账本名称", "warning");
      return;
    }
    setLedgerSubmitting(true);
    try {
      const res = await fetch("/api/ledgers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "create", name: newLedgerName.trim(), isShared: true }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || "创建失败", "warning");
        return;
      }
      setLedgerModal(null);
      setNewLedgerName("");
      await refreshLedgers();
      triggerRefresh();
      showToast("共享账本已创建并切换");
    } finally {
      setLedgerSubmitting(false);
    }
  };

  const handleJoinLedger = async () => {
    if (!joinCode.trim()) {
      showToast("请输入 6 位邀请码", "warning");
      return;
    }
    setLedgerSubmitting(true);
    try {
      const res = await fetch("/api/ledgers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "join", inviteCode: joinCode.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || "加入失败", "warning");
        return;
      }
      setLedgerModal(null);
      setJoinCode("");
      await refreshLedgers();
      triggerRefresh();
      showToast(`已加入「${data.ledger?.name ?? "共享账本"}」`);
    } finally {
      setLedgerSubmitting(false);
    }
  };

  const handleLeaveLedger = async (ledgerId: string, name: string) => {
    const res = await fetch("/api/ledgers", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "leave", ledgerId }),
    });
    const data = await res.json();
    if (!res.ok) {
      showToast(data.error || "退出失败", "warning");
      return;
    }
    await refreshLedgers();
    triggerRefresh();
    showToast(`已退出「${name}」`);
  };

  const handleResetShortcutToken = async () => {
    const res = await fetch("/api/ledgers", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "reset_shortcut_token" }),
    });
    if (res.ok) {
      await refreshLedgers();
      showToast("专属快捷指令 Token 已重置");
    }
  };

  const handleChangeCycleDay = async (day: number) => {
    setBillingCycleStartDay(day);
    setSavingCycle(true);
    try {
      const res = await fetch("/api/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ billingCycleStartDay: day }),
      });
      if (!res.ok) {
        showToast("保存发薪日失败", "warning");
        return;
      }
      showToast(day === 1 ? "已切换为自然月统计" : `发薪周期已设为每月 ${day} 日`);
      triggerRefresh();
    } catch {
      showToast("网络异常", "warning");
    } finally {
      setSavingCycle(false);
    }
  };

  const [health, setHealth] = useState<{
    dbMode: string;
    authEnabled: boolean;
    shortcutTokenConfigured: boolean;
  } | null>(() =>
    getCached<{ dbMode: string; authEnabled: boolean; shortcutTokenConfigured: boolean }>(
      "/api/health"
    )
  );
  const [categories, setCategories] = useState<CategoryItem[]>(() => {
    const cached = getCached<{ categories?: CategoryItem[] }>("/api/categories");
    return cached?.categories ?? [];
  });
  const [catTab, setCatTab] = useState<"expense" | "income">("expense");
  const [catModalOpen, setCatModalOpen] = useState(false);
  const [newCatName, setNewCatName] = useState("");
  const [newCatIcon, setNewCatIcon] = useState("coffee");
  const [origin, setOrigin] = useState("");
  const [importing, setImporting] = useState(false);
  const [dailyBudgetCategoryIds, setDailyBudgetCategoryIds] = useState<string[] | null>(() => {
    const cached = getCached<{ dailyBudgetCategoryIds?: string[] | null }>("/api/settings");
    return cached?.dailyBudgetCategoryIds ?? null;
  });
  const [savingDailyBudgetCats, setSavingDailyBudgetCats] = useState(false);

  const loadData = useCallback(async () => {
    try {
      const [h, c, s] = await Promise.all([
        fetchWithCache<{ dbMode: string; authEnabled: boolean; shortcutTokenConfigured: boolean }>(
          "/api/health",
          { force: true }
        ),
        fetchWithCache<{ categories?: CategoryItem[] }>("/api/categories", { force: true }),
        fetchWithCache<{ dailyBudgetCategoryIds?: string[] | null }>("/api/settings", {
          force: true,
        }),
      ]);
      setHealth(h);
      setCategories(c.categories ?? []);
      setDailyBudgetCategoryIds(s.dailyBudgetCategoryIds ?? null);
    } catch {
      // ignore
    }
  }, []);

  const expenseCategories = categories.filter((c) => c.type === "expense");

  const isDailyBudgetCatSelected = (id: string) => {
    if (dailyBudgetCategoryIds === null) {
      return id !== "__external_transfer__";
    }
    return dailyBudgetCategoryIds.includes(id);
  };

  const saveDailyBudgetCategories = async (next: string[] | null, toastMsg: string) => {
    setDailyBudgetCategoryIds(next);
    setSavingDailyBudgetCats(true);
    try {
      const res = await fetch("/api/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ dailyBudgetCategoryIds: next }),
      });
      if (!res.ok) {
        showToast("保存统计范围失败", "warning");
        return;
      }
      showToast(toastMsg);
      triggerRefresh();
    } catch {
      showToast("网络异常", "warning");
    } finally {
      setSavingDailyBudgetCats(false);
    }
  };

  const handleToggleDailyBudgetCat = (id: string) => {
    const base =
      dailyBudgetCategoryIds === null
        ? expenseCategories.map((c) => c.id)
        : [...dailyBudgetCategoryIds];
    const exists = base.includes(id);
    const next = exists ? base.filter((x) => x !== id) : [...base, id];
    if (next.length === 0) {
      showToast("至少保留 1 个统计类型", "warning");
      return;
    }
    void saveDailyBudgetCategories(next, `已更新日常预算范围（${next.length} 项）`);
  };

  useEffect(() => {
    setOrigin(window.location.origin);
    loadData();
  }, [loadData, refreshVersion]);

  const handleAddCategory = async () => {
    if (!newCatName.trim()) {
      showToast("请输入分类名称", "warning");
      return;
    }
    const res = await fetch("/api/categories", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: newCatName.trim(),
        type: catTab,
        icon: newCatIcon,
        color: catTab === "income" ? "#15803D" : "#141413",
      }),
    });
    if (!res.ok) {
      showToast("添加分类失败", "warning");
      return;
    }
    setCatModalOpen(false);
    setNewCatName("");
    showToast("分类已添加");
    triggerRefresh();
  };

  const handleDeleteCategory = async (id: string) => {
    await fetch(`/api/categories/${id}`, { method: "DELETE" });
    showToast("分类已删除");
    triggerRefresh();
  };

  const handleDownloadTemplate = () => {
    const csv =
      "\uFEFF日期时间,类型,金额(元),分类,账户,转入账户,备注\r\n" +
      "2026-12-05 12:30,支出,35.50,餐饮,微信零钱,,牛肉面\r\n" +
      "2026-12-05 18:00,收入,5000.00,工资,银行卡,,月薪\r\n";
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "jizhang-import-template.csv";
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImporting(true);
    try {
      const content = await file.text();
      const format = file.name.toLowerCase().endsWith(".json") ? "json" : "csv";
      const res = await fetch("/api/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ format, content }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || "导入失败", "warning");
      } else {
        showToast(`成功导入 ${data.imported} 条记录`);
        triggerRefresh();
      }
    } catch {
      showToast("读取文件失败", "warning");
    } finally {
      setImporting(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const handleCopy = async (text: string) => {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
        showToast("已复制到剪贴板");
        return;
      }
      const textarea = document.createElement("textarea");
      textarea.value = text;
      textarea.setAttribute("readonly", "");
      textarea.style.position = "fixed";
      textarea.style.top = "-9999px";
      textarea.style.left = "-9999px";
      document.body.appendChild(textarea);
      textarea.focus();
      textarea.select();
      const ok = document.execCommand("copy");
      document.body.removeChild(textarea);
      if (ok) {
        showToast("已复制到剪贴板");
      } else {
        showToast("复制失败，请手动复制", "warning");
      }
    } catch {
      showToast("复制失败，请手动复制", "warning");
    }
  };

  const handleLogout = async () => {
    await fetch("/api/auth", { method: "DELETE" });
    window.location.href = "/login";
  };

  const filteredCats = categories.filter((c) => c.type === catTab);
  const shortcutEndpoint = `${origin || "https://你的域名"}/api/shortcuts/transaction`;

  return (
    <div className="min-h-full bg-paper pt-safe px-4 pb-10 space-y-6">
      <header className="flex items-center justify-between pt-4">
        <h1 className="text-xl font-semibold text-ink tracking-tight">我的与设置</h1>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={reloadApp}
            className={`inline-flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-md font-medium transition-colors ${
              hasNewVersion
                ? "bg-cobalt text-paper"
                : "text-ink-muted bg-stone-panel active:bg-stone-deep"
            }`}
          >
            <RefreshCw size={13} strokeWidth={1.75} />
            {hasNewVersion ? "更新版本" : "刷新应用"}
          </button>
          <button
            type="button"
            onClick={handleLogout}
            className="inline-flex items-center gap-1.5 text-xs text-ink-muted bg-stone-panel px-3 py-1.5 rounded-md active:bg-stone-deep"
          >
            <LogOut size={13} strokeWidth={1.75} /> 退出登录
          </button>
        </div>
      </header>

      {/* Account & Shared Ledgers Section */}
      <section className="space-y-3 pt-2 border-t border-hairline">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 min-w-0">
            <UserCheck size={15} strokeWidth={1.75} className="text-ink shrink-0" />
            <div className="min-w-0">
              <h2 className="text-sm font-semibold text-ink truncate">
                {currentUser?.displayName || "当前账号"}
                {currentUser?.username && (
                  <span className="text-xs font-normal text-ink-muted ml-1.5">
                    @{currentUser.username}
                  </span>
                )}
              </h2>
            </div>
          </div>
          <span className="text-[11px] text-ink-subtle shrink-0">
            {ledgers.length} 个账本
          </span>
        </div>

        <div className="space-y-2">
          {ledgers.map((l) => {
            const isCurrent = l.id === activeLedger?.id;
            return (
              <div
                key={l.id}
                className={`rounded-lg p-3 border transition-colors ${
                  isCurrent
                    ? "bg-stone-panel border-ink/25"
                    : "bg-paper border-hairline"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      if (!isCurrent) void switchLedger(l.id);
                    }}
                    className="flex items-center gap-2 min-w-0 text-left flex-1"
                  >
                    {l.isShared ? (
                      <Users size={15} strokeWidth={1.75} className="text-cobalt shrink-0" />
                    ) : (
                      <BookOpen size={15} strokeWidth={1.75} className="text-ink shrink-0" />
                    )}
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs font-semibold text-ink truncate">{l.name}</span>
                        {isCurrent && (
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-ink text-paper font-medium">
                            使用中
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-ink-muted mt-0.5 truncate">
                        {l.memberCount > 1
                          ? `${l.memberCount}人共享 · ${l.members.map((m) => m.displayName).join("、")}`
                          : "个人账本 · 可分享邀请码给好友共同记账"}
                      </p>
                    </div>
                  </button>

                  {!isCurrent && (
                    <button
                      type="button"
                      onClick={() => void switchLedger(l.id)}
                      className="text-[11px] font-medium px-2.5 py-1 rounded bg-stone-panel text-ink shrink-0"
                    >
                      切换
                    </button>
                  )}
                </div>

                <div className="mt-2 pt-2 border-t border-hairline/70 flex items-center justify-between gap-2 text-[11px]">
                  <span className="text-ink-muted font-mono">
                    邀请码：<span className="text-ink font-semibold">{l.inviteCode}</span>
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleCopy(l.inviteCode)}
                      className="inline-flex items-center gap-1 text-cobalt font-medium"
                    >
                      <Copy size={11} /> 复制邀请码
                    </button>
                    {ledgers.length > 1 && l.role !== "owner" && (
                      <button
                        type="button"
                        onClick={() => handleLeaveLedger(l.id, l.name)}
                        className="text-vermilion font-medium"
                      >
                        退出
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => {
              setNewLedgerName("");
              setLedgerModal("create");
            }}
            className="flex items-center justify-center gap-1.5 py-2 rounded-md bg-ink text-paper text-xs font-medium active:opacity-85"
          >
            <Plus size={13} strokeWidth={2} /> 新建共享账本
          </button>
          <button
            type="button"
            onClick={() => {
              setJoinCode("");
              setLedgerModal("join");
            }}
            className="flex items-center justify-center gap-1.5 py-2 rounded-md bg-stone-panel text-ink text-xs font-medium active:bg-stone-deep"
          >
            <Users size={13} strokeWidth={1.75} /> 邀请码加入账本
          </button>
        </div>
      </section>

      {/* Billing Cycle / Payday Setting */}
      <section className="space-y-3 pt-2 border-t border-hairline">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <CalendarClock size={15} strokeWidth={1.75} className="text-ink" />
            <h2 className="text-sm font-semibold text-ink">发薪日与账单周期</h2>
          </div>
          <span className="text-[11px] text-ink-muted tabular-nums">
            {billingCycleStartDay === 1 ? "自然月" : `每月 ${billingCycleStartDay} 日起`}
          </span>
        </div>

        <div className="flex items-center gap-1.5 flex-wrap">
          {[1, 5, 10, 15, 25].map((d) => (
            <button
              key={d}
              type="button"
              disabled={savingCycle}
              onClick={() => handleChangeCycleDay(d)}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
                billingCycleStartDay === d
                  ? "bg-ink text-paper"
                  : "bg-stone-panel text-ink-muted hover:text-ink"
              }`}
            >
              {d === 1 ? "1日 (自然月)" : `${d}日`}
            </button>
          ))}
          <select
            value={billingCycleStartDay}
            disabled={savingCycle}
            onChange={(e) => handleChangeCycleDay(Number(e.target.value))}
            aria-label="自定义发薪日"
            className="bg-stone-panel text-ink text-xs font-medium rounded-md px-2.5 py-1.5 outline-none border border-transparent focus:border-cobalt"
          >
            {Array.from({ length: 28 }, (_, i) => i + 1).map((d) => (
              <option key={d} value={d}>
                自定义：{d} 日
              </option>
            ))}
          </select>
        </div>

        <p className="text-xs text-ink-muted tabular-nums">
          当前统计周期：
          {
            getCycleRange(
              getCycleKeyForDate(new Date(), billingCycleStartDay),
              billingCycleStartDay
            ).label
          }
          {billingCycleStartDay > 1
            ? `（每月 ${billingCycleStartDay} 日至次月 ${billingCycleStartDay - 1} 日）`
            : "（自然月 1 日至月末）"}
        </p>
      </section>

      {/* Daily Budget Scope Setting */}
      <section className="space-y-3 pt-2 border-t border-hairline">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <SlidersHorizontal size={15} strokeWidth={1.75} className="text-ink" />
            <h2 className="text-sm font-semibold text-ink">日常预算统计类型</h2>
          </div>
          <span className="text-[11px] text-ink-muted tabular-nums">
            {dailyBudgetCategoryIds === null
              ? "默认（全部日常消费）"
              : `已选 ${dailyBudgetCategoryIds.length} 项`}
          </span>
        </div>

        <p className="text-xs text-ink-muted">
          勾选计入「日常预算」报表与月度总预算的支出类型，未勾选的分类仅计入总支出。
        </p>

        <div className="flex flex-wrap gap-1.5">
          {expenseCategories.map((cat) => {
            const selected = isDailyBudgetCatSelected(cat.id);
            return (
              <button
                key={cat.id}
                type="button"
                disabled={savingDailyBudgetCats}
                onClick={() => handleToggleDailyBudgetCat(cat.id)}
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
            const selected = isDailyBudgetCatSelected("__external_transfer__");
            return (
              <button
                type="button"
                disabled={savingDailyBudgetCats}
                onClick={() => handleToggleDailyBudgetCat("__external_transfer__")}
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

        {dailyBudgetCategoryIds !== null && (
          <div className="flex items-center justify-end">
            <button
              type="button"
              disabled={savingDailyBudgetCats}
              onClick={() =>
                void saveDailyBudgetCategories(null, "已恢复默认（全部日常消费，不含转给他人）")
              }
              className="text-xs text-cobalt font-medium"
            >
              恢复默认（全部日常消费）
            </button>
          </div>
        )}
      </section>

      {/* Custom Category Management */}
      <section className="space-y-3 pt-4 border-t border-hairline">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-ink">自定义分类</h2>
          <div className="flex items-center gap-2">
            <div className="flex bg-stone-panel p-0.5 rounded-md">
              {(["expense", "income"] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setCatTab(t)}
                  className={`px-2.5 py-1 text-xs font-medium rounded ${
                    catTab === t
                      ? "bg-paper text-ink border border-hairline"
                      : "text-ink-muted border border-transparent"
                  }`}
                >
                  {t === "expense" ? "支出" : "收入"}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setCatModalOpen(true)}
              className="w-7 h-7 rounded-md bg-ink text-paper flex items-center justify-center active:opacity-85"
              aria-label="新增分类"
            >
              <Plus size={14} strokeWidth={2} />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2">
          {filteredCats.map((cat) => (
            <div
              key={cat.id}
              className="flex items-center justify-between bg-stone-panel/70 border border-hairline/70 rounded-md px-2.5 py-2"
            >
              <div className="flex items-center gap-2 min-w-0">
                <IconBadge
                  icon={cat.icon}
                  tone={catTab === "income" ? "income" : "neutral"}
                  size="sm"
                />
                <span className="text-xs font-medium text-ink truncate">{cat.name}</span>
              </div>
              {!cat.isSystem && (
                <button
                  type="button"
                  onClick={() => handleDeleteCategory(cat.id)}
                  className="text-ink-muted hover:text-vermilion p-1"
                  aria-label="删除分类"
                >
                  <Trash2 size={13} strokeWidth={1.75} />
                </button>
              )}
            </div>
          ))}
        </div>
      </section>

      {/* Data Import & Export (placed at bottom) */}
      <section className="space-y-3 pt-4 border-t border-hairline">
        <h2 className="text-sm font-semibold text-ink">数据导入与导出</h2>
        <div className="grid grid-cols-2 gap-2">
          <a
            href="/api/export?format=csv"
            className="flex items-center justify-center gap-1.5 py-2.5 rounded-md bg-stone-panel text-ink text-xs font-medium active:bg-stone-deep transition-colors"
          >
            <FileSpreadsheet size={14} strokeWidth={1.75} /> 导出 Excel (CSV)
          </a>
          <a
            href="/api/export?format=json"
            className="flex items-center justify-center gap-1.5 py-2.5 rounded-md bg-stone-panel text-ink text-xs font-medium active:bg-stone-deep transition-colors"
          >
            <Download size={14} strokeWidth={1.75} /> JSON 全量备份
          </a>
        </div>

        <div className="flex items-center gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept=".csv,.json"
            onChange={handleImportFile}
            className="hidden"
          />
          <button
            type="button"
            disabled={importing}
            onClick={() => fileInputRef.current?.click()}
            className="flex-1 flex items-center justify-center gap-1.5 py-2.5 rounded-md bg-ink text-paper text-xs font-medium active:opacity-85 disabled:opacity-50"
          >
            <Upload size={14} strokeWidth={1.75} /> {importing ? "导入中..." : "导入 CSV 或 JSON 账单"}
          </button>
          <button
            type="button"
            onClick={handleDownloadTemplate}
            className="px-3.5 py-2.5 rounded-md border border-hairline bg-paper text-ink text-xs font-medium active:bg-stone-panel"
          >
            下载模板
          </button>
        </div>
      </section>

      {/* Collapsible Advanced / System Info (hidden by default) */}
      <section className="pt-2 border-t border-hairline">
        <button
          type="button"
          onClick={() => setShowAdvancedInfo((v) => !v)}
          className="w-full flex items-center justify-between py-2 text-xs text-ink-subtle hover:text-ink-muted transition-colors"
        >
          <span>系统与快捷指令说明</span>
          <ChevronDown
            size={14}
            strokeWidth={1.75}
            className={`transition-transform ${showAdvancedInfo ? "rotate-180" : ""}`}
          />
        </button>

        {showAdvancedInfo && (
          <div className="pt-3 space-y-5">
            {/* Sync Status */}
            <div className="bg-stone-panel rounded-lg p-3.5 flex items-center gap-3">
              <div className="w-9 h-9 rounded-md bg-paper border border-hairline flex items-center justify-center text-ink shrink-0">
                {health?.dbMode === "postgres" || health?.dbMode === "cloudbase" ? (
                  <Cloud size={18} strokeWidth={1.65} className="text-pine" />
                ) : (
                  <HardDrive size={18} strokeWidth={1.65} className="text-cobalt" />
                )}
              </div>
              <div className="min-w-0">
                <div className="text-sm font-semibold text-ink">
                  {health?.dbMode === "cloudbase"
                    ? "腾讯云上海 PostgreSQL 已连接"
                    : health?.dbMode === "postgres"
                    ? "云端 PostgreSQL 已连接"
                    : "本地 PGlite 模式"}
                </div>
                <div className="text-xs text-ink-muted mt-0.5">
                  {health?.dbMode === "cloudbase"
                    ? "上海同机房低延迟同步，手机电脑通用"
                    : health?.dbMode === "postgres"
                    ? "数据实时云端同步，手机电脑通用"
                    : "部署并配置云端数据库后自动切换云端同步"}
                </div>
              </div>
            </div>

            {/* iPhone PWA Guide */}
            <div className="space-y-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-ink">
                <Smartphone size={14} strokeWidth={1.75} />
                添加到 iPhone 主屏幕
              </div>
              <ol className="text-xs text-ink-muted space-y-1 list-decimal list-inside leading-relaxed">
                <li>在 iPhone 上用 Safari 浏览器打开本站网址</li>
                <li>点击底部工具栏中间的「分享」图标</li>
                <li>向下滑动选择「添加到主屏幕」，点击右上角「添加」即可</li>
              </ol>
            </div>

            {/* iOS Shortcuts API Guide */}
            <div className="space-y-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-ink">
                <Zap size={14} strokeWidth={1.75} />
                iPhone 快捷指令接口
              </div>
              <p className="text-xs text-ink-muted leading-relaxed">
                在 iPhone「快捷指令」中添加「获取 URL 内容」动作，选择 POST JSON 即可一键记账：
              </p>
              <div className="bg-ink text-paper rounded-md p-3 text-[11px] font-mono space-y-1.5 overflow-x-auto">
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate text-cobalt-soft">POST {shortcutEndpoint}</span>
                  <button
                    type="button"
                    onClick={() => handleCopy(shortcutEndpoint)}
                    className="text-paper/70 hover:text-paper shrink-0"
                    aria-label="复制接口地址"
                  >
                    <Copy size={13} />
                  </button>
                </div>
                <div className="flex items-center justify-between gap-2 text-paper/80">
                  <span className="truncate">
                    Header: Authorization: Bearer {currentUser?.shortcutToken || "加载中"}
                  </span>
                  {currentUser?.shortcutToken && (
                    <button
                      type="button"
                      onClick={() => handleCopy(`Bearer ${currentUser.shortcutToken}`)}
                      className="text-paper/70 hover:text-paper shrink-0"
                      aria-label="复制专属 Token"
                    >
                      <Copy size={13} />
                    </button>
                  )}
                </div>
                <div className="text-paper/90">
                  {`{"amount": 28.5, "type": "expense", "category": "餐饮", "account": "微信", "note": "午饭"}`}
                </div>
              </div>
              <button
                type="button"
                onClick={handleResetShortcutToken}
                className="text-[11px] text-ink-muted underline"
              >
                重置我的专属快捷指令 Token
              </button>
            </div>
          </div>
        )}
      </section>

      {/* Create / Join Shared Ledger Modal */}
      {ledgerModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 px-5">
          <div className="w-full max-w-sm bg-paper border border-hairline rounded-lg p-5 space-y-4">
            <h3 className="text-base font-semibold text-ink">
              {ledgerModal === "create" ? "新建共享账本" : "通过邀请码加入账本"}
            </h3>
            {ledgerModal === "create" ? (
              <div className="space-y-2">
                <p className="text-xs text-ink-muted">
                  创建后将自动生成 6 位邀请码，发给朋友或家人即可一起记账、查看统计。
                </p>
                <input
                  type="text"
                  value={newLedgerName}
                  onChange={(e) => setNewLedgerName(e.target.value)}
                  placeholder="例如：情侣账本、周末出游、合租开销"
                  autoFocus
                  className="w-full bg-stone-panel rounded-md px-3 py-2.5 text-sm text-ink outline-none border border-transparent focus:border-cobalt"
                />
              </div>
            ) : (
              <div className="space-y-2">
                <p className="text-xs text-ink-muted">
                  输入好友账本的 6 位邀请码即可加入共同记账，随时可切回个人账本。
                </p>
                <input
                  type="text"
                  value={joinCode}
                  onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                  placeholder="例如：K8M2P9"
                  maxLength={12}
                  autoFocus
                  className="w-full bg-stone-panel rounded-md px-3 py-2.5 text-sm font-mono uppercase tracking-widest text-ink outline-none border border-transparent focus:border-cobalt"
                />
              </div>
            )}
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setLedgerModal(null)}
                className="flex-1 py-2.5 rounded-md bg-stone-panel text-ink text-xs font-medium"
              >
                取消
              </button>
              <button
                type="button"
                disabled={ledgerSubmitting}
                onClick={ledgerModal === "create" ? handleCreateLedger : handleJoinLedger}
                className="flex-1 py-2.5 rounded-md bg-cobalt text-paper text-xs font-medium disabled:opacity-50"
              >
                {ledgerSubmitting ? "处理中..." : ledgerModal === "create" ? "创建账本" : "立即加入"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Add Category Modal */}
      {catModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 px-5">
          <div className="w-full max-w-sm bg-paper border border-hairline rounded-lg p-5 space-y-4">
            <h3 className="text-base font-semibold text-ink">
              新增{catTab === "expense" ? "支出" : "收入"}分类
            </h3>
            <div className="space-y-3">
              <input
                type="text"
                value={newCatName}
                onChange={(e) => setNewCatName(e.target.value)}
                placeholder="分类名称（如：咖啡、宠物）"
                className="w-full bg-stone-panel rounded-md px-3 py-2.5 text-sm text-ink outline-none border border-transparent focus:border-cobalt"
              />

              <div>
                <div className="text-xs text-ink-muted mb-1.5">选择图标</div>
                <div className="grid grid-cols-6 gap-2 max-h-36 overflow-y-auto p-1">
                  {AVAILABLE_ICONS.slice(0, 18).map((ic) => (
                    <button
                      key={ic}
                      type="button"
                      onClick={() => setNewCatIcon(ic)}
                      className="flex justify-center"
                    >
                      <IconBadge
                        icon={ic}
                        tone={catTab === "income" ? "income" : "neutral"}
                        size="sm"
                        active={newCatIcon === ic}
                      />
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setCatModalOpen(false)}
                className="flex-1 py-2.5 rounded-md bg-stone-panel text-ink text-xs font-medium"
              >
                取消
              </button>
              <button
                type="button"
                onClick={handleAddCategory}
                className="flex-1 py-2.5 rounded-md bg-cobalt text-paper text-xs font-medium"
              >
                添加分类
              </button>
            </div>
          </div>
        </div>
      )}

      <footer className="pt-2 pb-2 text-center">
        <a
          href="https://beian.miit.gov.cn/"
          target="_blank"
          rel="noopener noreferrer"
          className="text-[11px] text-ink-subtle hover:text-ink-muted transition-colors"
        >
          粤ICP备2026210173号-1
        </a>
      </footer>
    </div>
  );
}
