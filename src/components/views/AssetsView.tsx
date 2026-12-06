"use client";

import { useCallback, useEffect, useState } from "react";
import { ArrowLeftRight, Plus, Trash2 } from "lucide-react";
import { useApp } from "@/components/AppShell";
import { IconBadge } from "@/components/IconBadge";
import { fetchWithCache, getCached } from "@/lib/client-cache";
import { formatMoney, yuanToCents } from "@/lib/format";

interface AccountItem {
  id: string;
  name: string;
  type: "wechat" | "alipay" | "bank" | "cash" | "credit" | "other";
  balance: number;
  icon: string;
  color: string;
  isDefault: boolean;
}

const ACCOUNT_TYPES = [
  { key: "wechat", label: "微信", icon: "message-circle", color: "#15803D" },
  { key: "alipay", label: "支付宝", icon: "smartphone", color: "#1D4ED8" },
  { key: "bank", label: "银行卡", icon: "landmark", color: "#141413" },
  { key: "cash", label: "现金", icon: "banknote", color: "#141413" },
  { key: "credit", label: "信用卡", icon: "credit-card", color: "#C81E1E" },
  { key: "other", label: "其他", icon: "wallet", color: "#141413" },
] as const;

export default function AssetsPage() {
  const { refreshVersion, openQuickAdd, showToast, triggerRefresh } = useApp();
  const [accounts, setAccounts] = useState<AccountItem[]>(() => {
    const cached = getCached<{ accounts?: AccountItem[] }>("/api/accounts");
    return cached?.accounts ?? [];
  });
  const [summary, setSummary] = useState(() => {
    const cached = getCached<{
      summary?: { totalAssets: number; totalLiabilities: number; netWorth: number };
    }>("/api/accounts");
    return cached?.summary ?? { totalAssets: 0, totalLiabilities: 0, netWorth: 0 };
  });

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<AccountItem | null>(null);
  const [name, setName] = useState("");
  const [type, setType] = useState<AccountItem["type"]>("bank");
  const [balanceInput, setBalanceInput] = useState("0");

  const loadData = useCallback(async () => {
    const cached = getCached<{
      accounts?: AccountItem[];
      summary?: { totalAssets: number; totalLiabilities: number; netWorth: number };
    }>("/api/accounts");
    if (cached) {
      setAccounts(cached.accounts ?? []);
      setSummary(cached.summary ?? { totalAssets: 0, totalLiabilities: 0, netWorth: 0 });
    }
    try {
      const res = await fetchWithCache<{
        accounts?: AccountItem[];
        summary?: { totalAssets: number; totalLiabilities: number; netWorth: number };
      }>("/api/accounts", { force: true });
      setAccounts(res.accounts ?? []);
      setSummary(res.summary ?? { totalAssets: 0, totalLiabilities: 0, netWorth: 0 });
    } catch {
      if (!cached) showToast("加载资产失败", "warning");
    }
  }, [showToast]);

  useEffect(() => {
    loadData();
  }, [loadData, refreshVersion]);

  const openCreate = () => {
    setEditing(null);
    setName("");
    setType("bank");
    setBalanceInput("0");
    setModalOpen(true);
  };

  const openEdit = (acc: AccountItem) => {
    setEditing(acc);
    setName(acc.name);
    setType(acc.type);
    setBalanceInput(String((acc.balance / 100).toFixed(2)));
    setModalOpen(true);
  };

  const handleSave = async () => {
    if (!name.trim()) {
      showToast("请输入账户名称", "warning");
      return;
    }
    const meta = ACCOUNT_TYPES.find((t) => t.key === type) ?? ACCOUNT_TYPES[5];
    const balance = yuanToCents(balanceInput);

    const url = editing ? `/api/accounts/${editing.id}` : "/api/accounts";
    const method = editing ? "PUT" : "POST";

    const res = await fetch(url, {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: name.trim(),
        type,
        balance,
        icon: meta.icon,
        color: meta.color,
      }),
    });
    if (!res.ok) {
      showToast("保存账户失败", "warning");
      return;
    }
    setModalOpen(false);
    showToast(editing ? "账户已更新" : "账户已添加");
    triggerRefresh();
  };

  const handleDelete = async () => {
    if (!editing) return;
    const res = await fetch(`/api/accounts/${editing.id}`, { method: "DELETE" });
    const data = await res.json();
    if (!res.ok) {
      showToast(data.error || "删除失败", "warning");
      return;
    }
    setModalOpen(false);
    showToast("账户已删除");
    triggerRefresh();
  };

  return (
    <div className="min-h-full bg-paper pt-safe px-4 pb-8">
      {/* Header */}
      <header className="flex items-center justify-between pt-4 pb-4">
        <h1 className="text-xl font-semibold text-ink tracking-tight">资产总览</h1>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => openQuickAdd({ defaultType: "transfer" })}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md bg-stone-panel text-ink text-xs font-medium active:bg-stone-deep"
          >
            <ArrowLeftRight size={13} strokeWidth={1.75} /> 转账
          </button>
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md bg-ink text-paper text-xs font-medium active:opacity-85"
          >
            <Plus size={13} strokeWidth={2} /> 添加
          </button>
        </div>
      </header>

      {/* Open-Canvas Net Worth Hero */}
      <section className="pb-5">
        <div className="flex items-baseline justify-between mb-1">
          <p className="text-xs font-medium text-ink-muted">净资产 (元)</p>
          <span className="text-[11px] text-ink-subtle">总资产 − 总负债</span>
        </div>
        <div
          className={`text-[32px] leading-[38px] font-semibold tabular-nums tracking-[-0.03em] ${
            summary.netWorth < 0 ? "text-vermilion" : "text-ink"
          }`}
        >
          ¥{formatMoney(summary.netWorth)}
        </div>

        <div className="mt-4 pt-4 border-t border-hairline grid grid-cols-2 gap-4">
          <div>
            <p className="text-[11px] font-medium text-ink-muted mb-0.5">总资产</p>
            <p
              className={`text-[17px] font-semibold tabular-nums ${
                summary.totalAssets < 0 ? "text-vermilion" : "text-pine"
              }`}
            >
              ¥{formatMoney(summary.totalAssets)}
            </p>
            <p className="text-[10px] text-ink-subtle mt-0.5">资金与储蓄账户合计</p>
          </div>
          <div>
            <p className="text-[11px] font-medium text-ink-muted mb-0.5">总负债</p>
            <p className="text-[17px] font-semibold text-vermilion tabular-nums">
              ¥{formatMoney(summary.totalLiabilities)}
            </p>
            <p className="text-[10px] text-ink-subtle mt-0.5">仅信用/负债账户欠款</p>
          </div>
        </div>
      </section>

      {/* Account List grouped by Fund Accounts vs Credit/Liability Accounts */}
      {(() => {
        const fundAccounts = accounts.filter((a) => a.type !== "credit");
        const creditAccounts = accounts.filter((a) => a.type === "credit");
        const renderRow = (acc: AccountItem) => {
          const needsCalibration = acc.type !== "credit" && acc.balance < 0;
          return (
            <button
              key={acc.id}
              type="button"
              onClick={() => openEdit(acc)}
              className="w-full flex items-center justify-between gap-3 py-3.5 text-left active:bg-stone-panel/70 transition-colors"
            >
              <div className="flex items-center gap-3 min-w-0">
                <IconBadge icon={acc.icon} size="md" />
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-[15px] font-medium text-ink">{acc.name}</span>
                    {acc.isDefault && (
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-cobalt-soft text-cobalt font-medium">
                        默认
                      </span>
                    )}
                    {needsCalibration && (
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-stone-panel text-ink-muted font-medium">
                        待校准
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-ink-muted mt-0.5">
                    {ACCOUNT_TYPES.find((t) => t.key === acc.type)?.label ?? "其他"}
                    {needsCalibration ? " · 点击校准初始余额" : ""}
                  </p>
                </div>
              </div>
              <div
                className={`text-[15px] font-medium tabular-nums shrink-0 ${
                  acc.balance < 0 ? "text-vermilion" : "text-ink"
                }`}
              >
                ¥{formatMoney(acc.balance)}
              </div>
            </button>
          );
        };

        return (
          <div className="space-y-6 pt-2">
            <section>
              <div className="flex items-center justify-between pb-2 border-b border-hairline text-xs text-ink-muted">
                <span className="font-medium">资金账户 ({fundAccounts.length})</span>
                <span>点击可校准余额</span>
              </div>
              <div className="divide-y divide-hairline">{fundAccounts.map(renderRow)}</div>
            </section>

            {creditAccounts.length > 0 && (
              <section>
                <div className="flex items-center justify-between pb-2 border-b border-hairline text-xs text-ink-muted">
                  <span className="font-medium">信用 / 负债账户 ({creditAccounts.length})</span>
                  <span>负数记为待还欠款</span>
                </div>
                <div className="divide-y divide-hairline">{creditAccounts.map(renderRow)}</div>
              </section>
            )}
          </div>
        );
      })()}

      {/* Account Editor Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 px-5">
          <div className="w-full max-w-sm bg-paper border border-hairline rounded-lg p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-ink">
                {editing ? "编辑账户" : "新建账户"}
              </h3>
              {editing && (
                <button
                  type="button"
                  onClick={handleDelete}
                  className="text-vermilion p-1.5 rounded-md bg-stone-panel"
                  aria-label="删除账户"
                >
                  <Trash2 size={15} strokeWidth={1.75} />
                </button>
              )}
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-xs text-ink-muted mb-1">账户名称</label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="例如：招行储蓄卡"
                  className="w-full bg-stone-panel rounded-md px-3 py-2.5 text-sm text-ink outline-none border border-transparent focus:border-cobalt"
                />
              </div>

              <div>
                <label className="block text-xs text-ink-muted mb-1">账户类型</label>
                <div className="grid grid-cols-3 gap-1.5">
                  {ACCOUNT_TYPES.map((t) => (
                    <button
                      key={t.key}
                      type="button"
                      onClick={() => setType(t.key)}
                      className={`py-2 rounded-md text-xs font-medium border transition-colors ${
                        type === t.key
                          ? "bg-ink text-paper border-ink"
                          : "bg-stone-panel text-ink-muted border-transparent"
                      }`}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs text-ink-muted mb-1">
                  当前余额（元，信用卡欠款可填负数）
                </label>
                <input
                  type="number"
                  step="0.01"
                  value={balanceInput}
                  onChange={(e) => setBalanceInput(e.target.value)}
                  className="w-full bg-stone-panel rounded-md px-3 py-2.5 text-base font-semibold text-ink outline-none tabular-nums border border-transparent focus:border-cobalt"
                />
              </div>
            </div>

            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="flex-1 py-2.5 rounded-md bg-stone-panel text-ink text-xs font-medium"
              >
                取消
              </button>
              <button
                type="button"
                onClick={handleSave}
                className="flex-1 py-2.5 rounded-md bg-cobalt text-paper text-xs font-medium"
              >
                保存
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
