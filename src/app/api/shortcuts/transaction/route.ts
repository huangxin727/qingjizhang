import { NextRequest, NextResponse } from "next/server";
import { and, asc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import {
  accounts,
  categories,
  DEFAULT_LEDGER_ID,
  ledgerMembers,
  users,
} from "@/db/schema";
import { extractBearerToken } from "@/lib/auth";
import { formatMoney, yuanToCents } from "@/lib/format";
import { createTransactionWithBalance } from "@/lib/ledger-service";
import {
  parseAllPaymentOcrCards,
  parsePaymentOcrText,
  type ParsedPaymentCard,
} from "@/lib/payment-ocr-parser";

/**
 * iOS 快捷指令（操作按钮截屏 OCR / Apple Pay 自动化）专用极速记账接口
 * POST /api/shortcuts/transaction
 * Header: Authorization: Bearer <个人专属 shortcutToken>
 *
 * 支持模式：
 * 1) 默认模式（兼容旧版快捷指令）：直接记账最底部 1 笔
 * 2) 智能多笔模式（{ ocrText, mode: "smart" }）：
 *    - 仅识别到 1 笔：直接入账，返回 { saved: true, count: 1, message }
 *    - 识别到多笔：不入账，返回 { saved: false, count: N, labels: [...], items: [...] } 供快捷指令「从列表中选取（多选）」
 * 3) 多选批量入账（{ ocrText, selectedLabels: [...] }）：
 *    - 根据用户在 iOS 列表中勾选的 1 笔或多笔（或全部）一次性入账并返回汇总提示
 */
export async function POST(request: NextRequest) {
  try {
    const db = await getDb();
    const bearer = extractBearerToken(request.headers.get("authorization"));
    const legacyToken = process.env.SHORTCUT_API_TOKEN?.trim() || "";

    let targetLedgerId = DEFAULT_LEDGER_ID;
    let targetUserId: string | null = null;

    if (bearer) {
      const matched = await db
        .select({
          userId: users.id,
          ledgerId: ledgerMembers.ledgerId,
        })
        .from(users)
        .leftJoin(ledgerMembers, eq(ledgerMembers.userId, users.id))
        .where(eq(users.shortcutToken, bearer))
        .orderBy(asc(ledgerMembers.joinedAt))
        .limit(1);

      if (matched[0]) {
        targetUserId = matched[0].userId;
        if (matched[0].ledgerId) {
          targetLedgerId = matched[0].ledgerId;
        }
      } else if (legacyToken && bearer === legacyToken) {
        targetLedgerId = DEFAULT_LEDGER_ID;
      } else {
        return NextResponse.json(
          { error: "Token 无效或已重置，请从设置页重新复制", message: "Token 无效或已重置" },
          { status: 401 }
        );
      }
    } else if (legacyToken) {
      return NextResponse.json(
        { error: "请在请求头传入 Authorization: Bearer <Token>", message: "缺少 Token" },
        { status: 401 }
      );
    } else {
      targetLedgerId = DEFAULT_LEDGER_ID;
    }

    const body = await request.json();

    if (body?.ledgerId && targetUserId) {
      const [mem] = await db
        .select()
        .from(ledgerMembers)
        .where(
          and(
            eq(ledgerMembers.ledgerId, String(body.ledgerId)),
            eq(ledgerMembers.userId, targetUserId)
          )
        )
        .limit(1);
      if (mem) {
        targetLedgerId = mem.ledgerId;
      }
    }

    const ocrText = String(body?.ocrText ?? body?.text ?? "").trim();
    const mode = String(body?.mode ?? "").trim().toLowerCase();
    const hasSelectedLabels =
      body?.selectedLabels !== undefined && body?.selectedLabels !== null;

    // Helper to save a single parsed or explicit transaction
    const saveEntries = async (
      entries: Array<{
        type: "expense" | "income";
        amountCents: number;
        categoryName: string;
        accountName: string;
        note: string;
        occurredAt?: Date;
      }>
    ) => {
      const [allAccounts, allCategories] = await Promise.all([
        db.select().from(accounts).where(eq(accounts.ledgerId, targetLedgerId)),
        db.select().from(categories).where(eq(categories.ledgerId, targetLedgerId)),
      ]);

      const defaultAccount = allAccounts.find((a) => a.isDefault) ?? allAccounts[0];
      if (!defaultAccount) {
        return NextResponse.json(
          { error: "目标账本暂无账户", message: "目标账本暂无账户" },
          { status: 400 }
        );
      }

      const savedTransactions = [];
      const allAlerts = [];
      let totalExpenseCents = 0;
      let totalIncomeCents = 0;
      let singleSummary = "";

      for (const entry of entries) {
        const matchedAccount =
          allAccounts.find(
            (a) =>
              entry.accountName &&
              (a.name === entry.accountName || a.name.includes(entry.accountName))
          ) ?? defaultAccount;

        const matchedCategory =
          allCategories.find(
            (c) =>
              c.type === entry.type &&
              entry.categoryName &&
              (c.name === entry.categoryName || c.name.includes(entry.categoryName))
          ) ??
          allCategories.find((c) => c.type === entry.type && c.name.includes("其他")) ??
          allCategories.find((c) => c.type === entry.type);

        const { transaction, alerts } = await createTransactionWithBalance(
          {
            ledgerId: targetLedgerId,
            createdByUserId: targetUserId,
            type: entry.type,
            amount: entry.amountCents,
            categoryId: matchedCategory?.id ?? null,
            accountId: matchedAccount.id,
            note: entry.note,
            occurredAt: entry.occurredAt ?? new Date(),
          },
          db
        );

        savedTransactions.push(transaction);
        allAlerts.push(...alerts);
        if (entry.type === "income") totalIncomeCents += entry.amountCents;
        else totalExpenseCents += entry.amountCents;

        if (entries.length === 1) {
          const typeLabel = entry.type === "income" ? "收入" : "支出";
          const noteSuffix = entry.note ? ` · ${entry.note}` : "";
          singleSummary = `已记${typeLabel} ¥${formatMoney(entry.amountCents)}（${
            matchedCategory?.name ?? "未分类"
          } · ${matchedAccount.name}${noteSuffix}）`;
        }
      }

      let message = singleSummary;
      if (entries.length > 1) {
        const parts: string[] = [];
        if (totalExpenseCents > 0) parts.push(`支出 ¥${formatMoney(totalExpenseCents)}`);
        if (totalIncomeCents > 0) parts.push(`收入 ¥${formatMoney(totalIncomeCents)}`);
        message = `已批量记账 ${entries.length} 笔（${parts.join("，")}）`;
      }

      if (allAlerts.length > 0) {
        const first = allAlerts[0];
        const tag = first.status === "exceeded" ? "已超支" : "接近上限";
        message += ` | 提醒：本月${first.scope === "total" ? "总预算" : first.categoryName}${tag}（${first.percent}%）`;
      }

      return NextResponse.json(
        {
          ok: true,
          saved: true,
          count: savedTransactions.length,
          message,
          transaction: savedTransactions[0],
          transactions: savedTransactions,
          alerts: allAlerts,
        },
        { status: 201 }
      );
    };

    // Mode A: Batch save selected items from iOS Shortcuts multi-select list
    if (hasSelectedLabels) {
      if (!ocrText) {
        return NextResponse.json(
          { error: "缺少 ocrText", message: "缺少截屏识别文本" },
          { status: 400 }
        );
      }

      // iOS Shortcuts sends string if 1 item chosen, array (or newline string) if multiple chosen
      let chosen: string[] = [];
      if (Array.isArray(body.selectedLabels)) {
        chosen = body.selectedLabels.map((s: unknown) => String(s ?? "").trim()).filter(Boolean);
      } else {
        chosen = String(body.selectedLabels)
          .split(/\r?\n/)
          .map((s) => s.trim())
          .filter(Boolean);
      }

      if (chosen.length === 0) {
        return NextResponse.json({
          ok: true,
          saved: false,
          count: 0,
          message: "未选择任何账单，已取消记账",
        });
      }

      const allCards = parseAllPaymentOcrCards(ocrText);
      const chooseAll = chosen.some((c) => c === "ALL" || c.startsWith("全部记账"));
      const selectedCards: ParsedPaymentCard[] = chooseAll
        ? allCards
        : allCards.filter((card) => chosen.includes(card.label));

      if (selectedCards.length === 0) {
        return NextResponse.json(
          { error: "未匹配到选中的账单", message: "未匹配到选中的账单" },
          { status: 400 }
        );
      }

      return await saveEntries(
        selectedCards.map((c) => ({
          type: c.type,
          amountCents: Math.abs(yuanToCents(c.amountYuan)),
          categoryName: c.categoryHint,
          accountName: c.accountHint,
          note: c.merchant,
        }))
      );
    }

    // Mode B: Smart mode — auto-save if 1 card, return picker list if 2+ cards
    if (mode === "smart" || mode === "parse") {
      if (!ocrText) {
        const hint = "未收到截屏文字，请检查快捷指令中 ocrText 是否选择了「来自图像的文本」";
        return NextResponse.json({ error: hint, message: hint }, { status: 400 });
      }

      const cards = parseAllPaymentOcrCards(ocrText);
      if (cards.length === 0) {
        const hint = `未能识别到有效金额（收到文字片段：${ocrText.replace(/\s+/g, " ").slice(0, 60)}）`;
        return NextResponse.json({ error: hint, message: hint }, { status: 400 });
      }

      if (cards.length === 1 && mode === "smart") {
        const c = cards[0];
        return await saveEntries([
          {
            type: c.type,
            amountCents: Math.abs(yuanToCents(c.amountYuan)),
            categoryName: c.categoryHint,
            accountName: c.accountHint,
            note: c.merchant,
          },
        ]);
      }

      // 2+ cards found (or explicit parse preview): return list for user to pick 1, several, or all
      const labels = [
        `全部记账（共 ${cards.length} 笔）`,
        ...cards.map((c) => c.label),
      ];
      return NextResponse.json({
        ok: true,
        saved: false,
        count: cards.length,
        labels,
        items: cards,
        message: `识别到 ${cards.length} 笔账单，请选择要记账的项目`,
      });
    }

    // Mode C: Legacy single-bill mode (100% backward compatible)
    const parsedOcr = ocrText ? parsePaymentOcrText(ocrText) : null;
    const rawAmount = body?.amount ?? parsedOcr?.amountYuan;
    const amountCents = Math.abs(yuanToCents(rawAmount ?? 0));
    if (amountCents <= 0) {
      const hint = !ocrText
        ? "未收到截屏文字，请检查快捷指令中 ocrText 是否选择了「来自图像的文本」"
        : `未能识别到有效金额（收到文字片段：${ocrText.replace(/\s+/g, " ").slice(0, 60)}）`;
      return NextResponse.json({ error: hint, message: hint }, { status: 400 });
    }

    const type: "expense" | "income" =
      body?.type === "income" || body?.type === "收入"
        ? "income"
        : body?.type === "expense" || body?.type === "支出"
        ? "expense"
        : (parsedOcr?.type ?? "expense");

    const categoryName = String(body?.category ?? parsedOcr?.categoryHint ?? "").trim();
    const accountName = String(body?.account ?? body?.card ?? parsedOcr?.accountHint ?? "").trim();
    const note = String(body?.note ?? body?.merchant ?? parsedOcr?.merchant ?? "").trim();

    return await saveEntries([
      {
        type,
        amountCents,
        categoryName,
        accountName,
        note,
        occurredAt: body?.occurredAt ? new Date(body.occurredAt) : new Date(),
      },
    ]);
  } catch (err) {
    console.error("POST /api/shortcuts/transaction error:", err);
    return NextResponse.json({ error: "快捷记账失败", message: "快捷记账失败" }, { status: 400 });
  }
}
