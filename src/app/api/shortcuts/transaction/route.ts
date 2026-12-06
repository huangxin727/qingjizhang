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
import { parsePaymentOcrText } from "@/lib/payment-ocr-parser";

/**
 * iOS 快捷指令（操作按钮截屏 OCR / Apple Pay 自动化）专用极速记账接口
 * POST /api/shortcuts/transaction
 * Header: Authorization: Bearer <个人专属 shortcutToken>
 *
 * 自动按 Token 定位到对应用户的个人账本（也可传 ledgerId 写入共享账本）
 */
export async function POST(request: NextRequest) {
  try {
    const db = await getDb();
    const bearer = extractBearerToken(request.headers.get("authorization"));
    const legacyToken = process.env.SHORTCUT_API_TOKEN?.trim() || "";

    let targetLedgerId = DEFAULT_LEDGER_ID;
    let targetUserId: string | null = null;

    if (bearer) {
      const [matchedUser] = await db
        .select()
        .from(users)
        .where(eq(users.shortcutToken, bearer))
        .limit(1);

      if (matchedUser) {
        targetUserId = matchedUser.id;
        const [firstMem] = await db
          .select()
          .from(ledgerMembers)
          .where(eq(ledgerMembers.userId, matchedUser.id))
          .orderBy(asc(ledgerMembers.joinedAt))
          .limit(1);
        if (firstMem) {
          targetLedgerId = firstMem.ledgerId;
        }
      } else if (legacyToken && bearer === legacyToken) {
        targetLedgerId = DEFAULT_LEDGER_ID;
      } else {
        return NextResponse.json({ error: "Token 无效或已重置，请从设置页重新复制" }, { status: 401 });
      }
    } else if (legacyToken) {
      return NextResponse.json({ error: "请在请求头传入 Authorization: Bearer <Token>" }, { status: 401 });
    } else {
      // Backward compatibility for owner's existing shortcut without token header
      const [anyUser] = await db.select().from(users).limit(1);
      if (anyUser) {
        targetLedgerId = DEFAULT_LEDGER_ID;
      }
    }

    const body = await request.json();

    // Optional explicit ledgerId override (verify membership if user token was used)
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
    const parsedOcr = ocrText ? parsePaymentOcrText(ocrText) : null;

    const rawAmount = body?.amount ?? parsedOcr?.amountYuan;
    const amountCents = Math.abs(yuanToCents(rawAmount ?? 0));
    if (amountCents <= 0) {
      const hint = !ocrText
        ? "未收到截屏文字，请检查快捷指令中 ocrText 是否选择了「来自图像的文本」"
        : `未能识别到有效金额（收到文字片段：${ocrText.replace(/\s+/g, " ").slice(0, 48)}）`;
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

    const [allAccounts, allCategories] = await Promise.all([
      db.select().from(accounts).where(eq(accounts.ledgerId, targetLedgerId)),
      db.select().from(categories).where(eq(categories.ledgerId, targetLedgerId)),
    ]);

    const matchedAccount =
      allAccounts.find(
        (a) => accountName && (a.name === accountName || a.name.includes(accountName))
      ) ??
      allAccounts.find((a) => a.isDefault) ??
      allAccounts[0];

    if (!matchedAccount) {
      return NextResponse.json({ error: "目标账本暂无账户" }, { status: 400 });
    }

    const matchedCategory =
      allCategories.find(
        (c) =>
          c.type === type &&
          categoryName &&
          (c.name === categoryName || c.name.includes(categoryName))
      ) ??
      allCategories.find((c) => c.type === type && c.name.includes("其他")) ??
      allCategories.find((c) => c.type === type);

    const { transaction, alerts } = await createTransactionWithBalance(
      {
        ledgerId: targetLedgerId,
        createdByUserId: targetUserId,
        type,
        amount: amountCents,
        categoryId: matchedCategory?.id ?? null,
        accountId: matchedAccount.id,
        note,
        occurredAt: body?.occurredAt ? new Date(body.occurredAt) : new Date(),
      },
      db
    );

    const typeLabel = type === "income" ? "收入" : "支出";
    const noteSuffix = note ? ` · ${note}` : "";
    let message = `已记${typeLabel} ¥${formatMoney(amountCents)}（${matchedCategory?.name ?? "未分类"} · ${matchedAccount.name}${noteSuffix}）`;
    if (alerts.length > 0) {
      const first = alerts[0];
      const tag = first.status === "exceeded" ? "已超支" : "接近上限";
      message += ` | 提醒：本月${first.scope === "total" ? "总预算" : first.categoryName}${tag}（${first.percent}%）`;
    }

    return NextResponse.json({ ok: true, message, transaction, alerts }, { status: 201 });
  } catch (err) {
    console.error("POST /api/shortcuts/transaction error:", err);
    return NextResponse.json({ error: "快捷记账失败" }, { status: 400 });
  }
}
