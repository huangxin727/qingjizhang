import { NextRequest, NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { categories } from "@/db/schema";
import { getAuthContext, unauthorizedResponse } from "@/lib/request-context";

const updateCategorySchema = z.object({
  name: z.string().min(1).max(20).optional(),
  icon: z.string().optional(),
  color: z.string().optional(),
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
    const parsed = updateCategorySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "参数错误" }, { status: 400 });
    }
    const [updated] = await ctx.db
      .update(categories)
      .set(parsed.data)
      .where(and(eq(categories.id, id), eq(categories.ledgerId, ctx.ledgerId)))
      .returning();
    if (!updated) {
      return NextResponse.json({ error: "分类不存在" }, { status: 404 });
    }
    return NextResponse.json({ category: updated });
  } catch (err) {
    console.error("PUT /api/categories/[id] error:", err);
    return NextResponse.json({ error: "更新分类失败" }, { status: 500 });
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
    await ctx.db
      .delete(categories)
      .where(and(eq(categories.id, id), eq(categories.ledgerId, ctx.ledgerId)));
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("DELETE /api/categories/[id] error:", err);
    return NextResponse.json({ error: "删除分类失败" }, { status: 500 });
  }
}
