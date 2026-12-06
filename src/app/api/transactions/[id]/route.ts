import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  deleteTransactionWithBalance,
  updateTransactionWithBalance,
} from "@/lib/ledger-service";
import { getAuthContext, unauthorizedResponse } from "@/lib/request-context";

const updateSchema = z.object({
  type: z.enum(["expense", "income", "transfer"]).optional(),
  amount: z.number().int().positive("金额必须大于 0").optional(),
  categoryId: z.string().nullable().optional(),
  accountId: z.string().min(1).optional(),
  toAccountId: z.string().nullable().optional(),
  note: z.string().max(200).optional(),
  occurredAt: z.string().optional(),
});

export async function PUT(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const ctx = await getAuthContext();
  if (!ctx) return unauthorizedResponse();

  try {
    const { id } = await context.params;
    const body = await request.json();
    const parsed = updateSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "参数校验失败" },
        { status: 400 }
      );
    }

    const updated = await updateTransactionWithBalance(
      id,
      {
        ...parsed.data,
        occurredAt: parsed.data.occurredAt ? new Date(parsed.data.occurredAt) : undefined,
      },
      ctx.db,
      ctx.ledgerId
    );
    return NextResponse.json({ transaction: updated });
  } catch (err) {
    const message = err instanceof Error ? err.message : "更新账单失败";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}

export async function DELETE(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const ctx = await getAuthContext();
  if (!ctx) return unauthorizedResponse();

  try {
    const { id } = await context.params;
    const deleted = await deleteTransactionWithBalance(id, ctx.db, ctx.ledgerId);
    if (!deleted) {
      return NextResponse.json({ error: "记录不存在" }, { status: 404 });
    }
    return NextResponse.json({ ok: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : "删除账单失败";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
