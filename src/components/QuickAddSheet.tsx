"use client";

import { useEffect, useState } from "react";
import { X, Calendar, ArrowRight, Trash2 } from "lucide-react";
import { IconBadge } from "./IconBadge";
import { AmountKeypad } from "./AmountKeypad";
import { evaluateAmountExpression, centsToYuan, getCycleKeyForDate } from "@/lib/format";
import { fetchWithCache, getCached, setCached } from "@/lib/client-cache";

export interface AccountItem {
  id: string;
  name: string;
  type: string;
  balance: number;
  icon: string;
  color: string;
  isDefault: boolean;
}

export interface CategoryItem {
  id: string;
  name: string;
  type: "expense" | "income";
  icon: string;
  color: string;
}

export interface EditableTransaction {
  id?: string;
  type: "expense" | "income" | "transfer";
  amount: number;
  categoryId: string | null;
  accountId: string;
  toAccountId: string | null;
  note: string;
  occurredAt: string;
}

interface QuickAddSheetProps {
  open: boolean;
  initialTx?: EditableTransaction | null;
  defaultType?: "expense" | "income" | "transfer";
  billingCycleStartDay?: number;
  onClose: () => void;
  onSaved: (message: string, alertText?: string) => void;
}

function toLocalDateTimeInput(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function QuickAddSheet({
  open,
  initialTx,
  defaultType = "expense",
  billingCycleStartDay = 10,
  onClose,
  onSaved,
}: QuickAddSheetProps) {
  const [txType, setTxType] = useState<"expense" | "income" | "transfer">(defaultType);
  const [transferMode, setTransferMode] = useState<"other" | "self">("other");
  const [recipient, setRecipient] = useState("");
  const [expr, setExpr] = useState("");
  const [categoryId, setCategoryId] = useState<string>("");
  const [accountId, setAccountId] = useState<string>("");
  const [toAccountId, setToAccountId] = useState<string>("");
  const [note, setNote] = useState("");
  const [occurredAt, setOccurredAt] = useState(toLocalDateTimeInput(new Date()));
  const [accounts, setAccounts] = useState<AccountItem[]>([]);
  const [categories, setCategories] = useState<CategoryItem[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!open) return;
    setError("");
    setConfirmDelete(false);

    const applyLists = (accList: AccountItem[], catList: CategoryItem[]) => {
      setAccounts(accList);
      setCategories(catList);

      if (initialTx) {
        setTxType(initialTx.type);
        setTransferMode(initialTx.type === "transfer" && initialTx.toAccountId ? "self" : "other");
        setRecipient("");
        setExpr(initialTx.amount > 0 ? String(Number(centsToYuan(initialTx.amount))) : "");
        setCategoryId(initialTx.categoryId ?? "");
        setAccountId(initialTx.accountId || accList[0]?.id || "");
        setToAccountId(initialTx.toAccountId ?? accList.find((a) => a.id !== initialTx.accountId)?.id ?? "");
        setNote(initialTx.note ?? "");
        setOccurredAt(toLocalDateTimeInput(new Date(initialTx.occurredAt)));
      } else {
        const nextType = defaultType;
        setTxType(nextType);
        setTransferMode("other");
        setRecipient("");
        setExpr("");
        const defAcc = accList.find((a) => a.isDefault) ?? accList[0];
        const secondAcc = accList.find((a) => a.id !== defAcc?.id) ?? accList[0];
        setAccountId(defAcc?.id ?? "");
        setToAccountId(secondAcc?.id ?? "");
        const firstCat = catList.find((c) => c.type === (nextType === "income" ? "income" : "expense"));
        setCategoryId(firstCat?.id ?? "");
        setNote("");
        setOccurredAt(toLocalDateTimeInput(new Date()));
      }
    };

    const cachedAcc = getCached<{ accounts?: AccountItem[] }>("/api/accounts");
    const cachedCat = getCached<{ categories?: CategoryItem[] }>("/api/categories");
    if (cachedAcc?.accounts && cachedCat?.categories) {
      applyLists(cachedAcc.accounts, cachedCat.categories);
      // Quiet background revalidation
      Promise.all([
        fetchWithCache<{ accounts?: AccountItem[] }>("/api/accounts"),
        fetchWithCache<{ categories?: CategoryItem[] }>("/api/categories"),
      ])
        .then(([a, c]) => {
          setAccounts(a.accounts ?? []);
          setCategories(c.categories ?? []);
        })
        .catch(() => {});
      return;
    }

    Promise.all([
      fetchWithCache<{ accounts?: AccountItem[] }>("/api/accounts"),
      fetchWithCache<{ categories?: CategoryItem[] }>("/api/categories"),
    ])
      .then(([accRes, catRes]) => {
        applyLists(accRes.accounts ?? [], catRes.categories ?? []);
      })
      .catch(() => setError("加载账户和分类失败"));
  }, [open, initialTx, defaultType]);

  const filteredCategories = categories.filter((c) => c.type === txType);

  useEffect(() => {
    if (txType === "transfer") return;
    if (filteredCategories.length > 0 && !filteredCategories.some((c) => c.id === categoryId)) {
      setCategoryId(filteredCategories[0].id);
    }
  }, [txType, filteredCategories, categoryId]);

  if (!open) return null;

  const computedAmount = evaluateAmountExpression(expr);

  const handleSubmit = async () => {
    const amountCents = Math.round(computedAmount * 100);
    if (amountCents <= 0) {
      setError("请输入大于 0 的金额");
      return;
    }
    if (!accountId) {
      setError("请选择账户");
      return;
    }
    if (txType === "transfer" && transferMode === "self" && (!toAccountId || toAccountId === accountId)) {
      setError("请选择不同的转出与转入账户");
      return;
    }

    const finalNote =
      txType === "transfer" && transferMode === "other" && recipient.trim()
        ? note.trim()
          ? `转给 ${recipient.trim()}（${note.trim()}）`
          : `转给 ${recipient.trim()}`
        : note;

    setSubmitting(true);
    setError("");
    try {
      const payload = {
        type: txType,
        amount: amountCents,
        categoryId: txType === "transfer" ? null : categoryId || null,
        accountId,
        toAccountId: txType === "transfer" && transferMode === "self" ? toAccountId : null,
        note: finalNote,
        occurredAt: new Date(occurredAt).toISOString(),
      };

      const isEdit = Boolean(initialTx?.id);
      const url = isEdit ? `/api/transactions/${initialTx!.id}` : "/api/transactions";
      const method = isEdit ? "PUT" : "POST";

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "保存失败");
        return;
      }

      // Update local month cache in-place so the list reflects the change immediately without reload
      const savedTx = data.transaction;
      if (savedTx) {
        const txCycle = getCycleKeyForDate(new Date(savedTx.occurredAt), billingCycleStartDay);
        const cacheKey = `/api/transactions?month=${txCycle}&startDay=${billingCycleStartDay}`;
        const existingCache = getCached<{
          transactions: Array<Record<string, unknown>>;
          summary: {
            totalExpense: number;
            totalIncome: number;
            balance: number;
            netWorth?: number;
            count: number;
          };
        }>(cacheKey);
        if (existingCache) {
          const matchedCat = categories.find((c) => c.id === savedTx.categoryId);
          const matchedAcc = accounts.find((a) => a.id === savedTx.accountId);
          const matchedToAcc = accounts.find((a) => a.id === savedTx.toAccountId);
          const enrichedRow = {
            ...savedTx,
            categoryName:
              matchedCat?.name ??
              (savedTx.type === "transfer"
                ? savedTx.toAccountId
                  ? "账户互转"
                  : "转账给他人"
                : "未分类"),
            categoryIcon:
              matchedCat?.icon ?? (savedTx.type === "transfer" ? "arrow-left-right" : "tag"),
            categoryColor: matchedCat?.color ?? "#141413",
            accountName: matchedAcc?.name ?? "未知账户",
            accountColor: matchedAcc?.color ?? "#141413",
            toAccountName: matchedToAcc?.name ?? null,
          };
          const nextRows = isEdit
            ? existingCache.transactions.map((r) => (r.id === savedTx.id ? enrichedRow : r))
            : [enrichedRow, ...existingCache.transactions];
          let totalExpense = 0;
          let totalIncome = 0;
          for (const r of nextRows) {
            if (r.type === "expense" || (r.type === "transfer" && !r.toAccountId)) {
              totalExpense += Number(r.amount) || 0;
            }
            if (r.type === "income") totalIncome += Number(r.amount) || 0;
          }
          const prevNetWorth = existingCache.summary.netWorth ?? 0;
          const prevBalance = existingCache.summary.balance ?? 0;
          const nextBalance = totalIncome - totalExpense;
          setCached(cacheKey, {
            transactions: nextRows,
            summary: {
              totalExpense,
              totalIncome,
              balance: nextBalance,
              netWorth: prevNetWorth + (nextBalance - prevBalance),
              count: nextRows.length,
            },
          });
        }
      }

      let alertText: string | undefined;
      if (Array.isArray(data.alerts) && data.alerts.length > 0) {
        const a = data.alerts[0];
        const scopeLabel = a.scope === "total" ? "本月总预算" : `${a.categoryName}预算`;
        alertText =
          a.status === "exceeded"
            ? `${scopeLabel}已超支（已用 ${a.percent}%）`
            : `${scopeLabel}接近上限（已用 ${a.percent}%）`;
      }

      onSaved(isEdit ? "账单已更新" : "已记一笔", alertText);
      onClose();
    } catch {
      setError("网络异常，请重试");
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async () => {
    if (!initialTx?.id) return;
    setSubmitting(true);
    try {
      const res = await fetch(`/api/transactions/${initialTx.id}`, { method: "DELETE" });
      if (!res.ok) {
        setError("删除失败");
        return;
      }
      const txCycle = getCycleKeyForDate(new Date(initialTx.occurredAt), billingCycleStartDay);
      const cacheKey = `/api/transactions?month=${txCycle}&startDay=${billingCycleStartDay}`;
      const existingCache = getCached<{
        transactions: Array<Record<string, unknown>>;
        summary: { totalExpense: number; totalIncome: number; balance: number; count: number };
      }>(cacheKey);
      if (existingCache) {
        const nextRows = existingCache.transactions.filter((r) => r.id !== initialTx.id);
        let totalExpense = 0;
        let totalIncome = 0;
        for (const r of nextRows) {
          if (r.type === "expense") totalExpense += Number(r.amount) || 0;
          if (r.type === "income") totalIncome += Number(r.amount) || 0;
        }
        setCached(cacheKey, {
          transactions: nextRows,
          summary: {
            totalExpense,
            totalIncome,
            balance: totalIncome - totalExpense,
            count: nextRows.length,
          },
        });
      }
      onSaved("账单已删除");
      onClose();
    } catch {
      setError("网络异常");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-ink/40">
      <div className="w-full max-w-md bg-paper border-t border-hairline rounded-t-xl max-h-[94dvh] flex flex-col overflow-hidden">
        {/* Header Bar */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-hairline">
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-md bg-stone-panel flex items-center justify-center text-ink active:bg-stone-deep transition-colors"
            aria-label="关闭"
          >
            <X size={16} strokeWidth={1.75} />
          </button>

          <div className="flex bg-stone-panel p-0.5 rounded-md">
            {(
              [
                { key: "expense", label: "支出" },
                { key: "income", label: "收入" },
                { key: "transfer", label: "转账" },
              ] as const
            ).map((tab) => (
              <button
                key={tab.key}
                type="button"
                onClick={() => setTxType(tab.key)}
                className={`px-3.5 py-1 text-xs font-medium rounded transition-colors ${
                  txType === tab.key
                    ? "bg-paper text-ink border border-hairline"
                    : "text-ink-muted border border-transparent"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {initialTx?.id ? (
            <button
              type="button"
              onClick={() => {
                if (!confirmDelete) {
                  setConfirmDelete(true);
                  return;
                }
                handleDelete();
              }}
              disabled={submitting}
              className={`h-8 px-2.5 rounded-md flex items-center justify-center gap-1 text-xs font-medium transition-colors ${
                confirmDelete
                  ? "bg-vermilion text-paper"
                  : "bg-stone-panel text-vermilion active:bg-stone-deep"
              }`}
              aria-label="删除记录"
            >
              <Trash2 size={14} strokeWidth={1.75} />
              <span>{confirmDelete ? "确认删除" : "删除"}</span>
            </button>
          ) : (
            <div className="w-8" />
          )}
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto px-4 pt-3 pb-2 space-y-3">
          {/* Amount Display */}
          <div className="flex items-baseline justify-between pb-3 border-b border-hairline">
            <span className="text-xs font-medium text-ink-muted">
              {txType === "expense" ? "支出金额" : txType === "income" ? "收入金额" : "转账金额"}
            </span>
            <div className="text-right">
              <span
                className={`text-3xl font-semibold tabular-nums tracking-tight ${
                  txType === "income"
                    ? "text-pine"
                    : txType === "transfer"
                    ? "text-cobalt"
                    : "text-ink"
                }`}
              >
                ¥{expr || "0.00"}
              </span>
              {/[+\-]/.test(expr.slice(1)) && (
                <div className="text-xs text-ink-muted tabular-nums mt-0.5">
                  = ¥{computedAmount.toFixed(2)}
                </div>
              )}
            </div>
          </div>

          {/* Categories or Transfer Selector */}
          {txType !== "transfer" ? (
            <div className="grid grid-cols-5 gap-y-2.5 gap-x-1">
              {filteredCategories.map((cat) => {
                const selected = cat.id === categoryId;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setCategoryId(cat.id)}
                    className="flex flex-col items-center gap-1 py-1 active:opacity-75 transition-opacity"
                  >
                    <IconBadge
                      icon={cat.icon}
                      tone={txType === "income" ? "income" : "neutral"}
                      size="md"
                      active={selected}
                    />
                    <span
                      className={`text-[11px] truncate max-w-[56px] ${
                        selected ? "font-semibold text-ink" : "text-ink-muted"
                      }`}
                    >
                      {cat.name}
                    </span>
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="bg-stone-panel rounded-lg p-3 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-ink-muted">转账方式</span>
                <div className="flex bg-paper p-0.5 rounded-md border border-hairline">
                  <button
                    type="button"
                    onClick={() => setTransferMode("other")}
                    className={`px-2.5 py-1 text-xs font-medium rounded transition-colors ${
                      transferMode === "other"
                        ? "bg-ink text-paper"
                        : "text-ink-muted"
                    }`}
                  >
                    转给他人
                  </button>
                  <button
                    type="button"
                    onClick={() => setTransferMode("self")}
                    className={`px-2.5 py-1 text-xs font-medium rounded transition-colors ${
                      transferMode === "self"
                        ? "bg-ink text-paper"
                        : "text-ink-muted"
                    }`}
                  >
                    本人互转
                  </button>
                </div>
              </div>

              {transferMode === "other" ? (
                <div className="space-y-2">
                  <div>
                    <label className="block text-[11px] text-ink-muted mb-1">收款人（选填）</label>
                    <input
                      type="text"
                      value={recipient}
                      onChange={(e) => setRecipient(e.target.value)}
                      placeholder="例如：家人、朋友、房东"
                      className="w-full bg-paper border border-hairline rounded-md px-3 py-2 text-sm text-ink placeholder:text-ink-subtle outline-none focus:border-cobalt"
                    />
                  </div>
                </div>
              ) : (
                <div className="flex items-center gap-2">
                  <div className="flex-1">
                    <label className="block text-[11px] text-ink-muted mb-1">转出账户</label>
                    <select
                      value={accountId}
                      onChange={(e) => setAccountId(e.target.value)}
                      className="w-full bg-paper border border-hairline rounded-md px-2.5 py-2 text-sm font-medium text-ink outline-none focus:border-cobalt"
                    >
                      {accounts.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <ArrowRight size={16} strokeWidth={1.75} className="text-ink-muted mt-4 shrink-0" />
                  <div className="flex-1">
                    <label className="block text-[11px] text-ink-muted mb-1">转入账户</label>
                    <select
                      value={toAccountId}
                      onChange={(e) => setToAccountId(e.target.value)}
                      className="w-full bg-paper border border-hairline rounded-md px-2.5 py-2 text-sm font-medium text-ink outline-none focus:border-cobalt"
                    >
                      {accounts.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Account Pills + Date & Note */}
          <div className="space-y-2 pt-1">
            {(txType !== "transfer" || transferMode === "other") && (
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                {accounts.map((acc) => {
                  const selected = acc.id === accountId;
                  return (
                    <button
                      key={acc.id}
                      type="button"
                      onClick={() => setAccountId(acc.id)}
                      className={`shrink-0 px-3 py-1 rounded-full text-xs font-medium transition-colors ${
                        selected
                          ? "bg-ink text-paper"
                          : "bg-stone-panel text-ink-muted"
                      }`}
                    >
                      {acc.name}
                    </button>
                  );
                })}
              </div>
            )}

            <div className="flex items-center gap-2">
              <div className="flex items-center gap-1.5 bg-stone-panel rounded-md px-2.5 py-2 shrink-0">
                <Calendar size={14} strokeWidth={1.75} className="text-ink-muted" />
                <input
                  type="datetime-local"
                  value={occurredAt}
                  onChange={(e) => setOccurredAt(e.target.value)}
                  className="bg-transparent text-xs text-ink outline-none w-[132px]"
                />
              </div>
              <input
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="备注说明"
                className="flex-1 min-w-0 bg-stone-panel rounded-md px-3 py-2 text-sm text-ink placeholder:text-ink-subtle outline-none border border-transparent focus:border-cobalt"
              />
            </div>
          </div>

          {error && (
            <div className="text-xs text-vermilion bg-stone-panel border border-vermilion/25 px-3 py-2 rounded-md">
              {error}
            </div>
          )}
        </div>

        {/* Keypad */}
        <div className="px-3 pt-1 pb-safe bg-paper">
          <AmountKeypad
            value={expr}
            onChange={setExpr}
            onSubmit={handleSubmit}
            submitting={submitting}
            submitLabel={initialTx?.id ? "保存" : "完成"}
          />
        </div>
      </div>
    </div>
  );
}
