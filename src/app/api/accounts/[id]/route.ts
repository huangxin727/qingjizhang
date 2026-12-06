import { NextRequest, NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { accounts } from "@/db/schema";
import { getAuthContext, unauthorizedResponse } from "@/lib/request-context";

const updateAccountSchema = z.object({
  name: z.string().min(1).max(30).optional(),
  type: z.enum(["wechat", "alipay", "bank", "cash", "credit", "other"]).optional(),
  balance: z.number().int().optional(),
  icon: z.string().optional(),
  color: z.string().optional(),
  isDefault: z.boolean().optional(),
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
    const parsed = updateAccountSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "参数错误" }, { status: 400 });
    }

    if (parsed.data.isDefault) {
      await ctx.db
        .update(accounts)
        .set({ isDefault: false })
        .where(eq(accounts.ledgerId, ctx.ledgerId));
    }

    const [updated] = await ctx.db
      .update(accounts)
      .set(parsed.data)
      .where(and(eq(accounts.id, id), eq(accounts.ledgerId, ctx.ledgerId)))
      .returning();

    if (!updated) {
      return NextResponse.json({ error: "账户不存在" }, { status: 404 });
    }
    return NextResponse.json({ account: updated });
  } catch (err) {
    console.error("PUT /api/accounts/[id] error:", err);
    return NextResponse.json({ error: "更新账户失败" }, { status: 500 });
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
    const all = await ctx.db
      .select()
      .from(accounts)
      .where(eq(accounts.ledgerId, ctx.ledgerId));
    if (all.length <= 1) {
      return NextResponse.json({ error: "至少保留一个账户" }, { status: 400 });
    }
    await ctx.db
      .delete(accounts)
      .where(and(eq(accounts.id, id), eq(accounts.ledgerId, ctx.ledgerId)));
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("DELETE /api/accounts/[id] error:", err);
    return NextResponse.json({ error: "删除账户失败" }, { status: 500 });
  }
}
