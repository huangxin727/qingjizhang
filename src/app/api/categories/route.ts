import { NextRequest, NextResponse } from "next/server";
import { and, asc, eq } from "drizzle-orm";
import { z } from "zod";
import { categories } from "@/db/schema";
import { generateId } from "@/lib/format";
import { getAuthContext, unauthorizedResponse } from "@/lib/request-context";

export const dynamic = "force-dynamic";

const createCategorySchema = z.object({
  name: z.string().min(1, "请输入分类名称").max(20),
  type: z.enum(["expense", "income"]),
  icon: z.string().optional().default("tag"),
  color: z.string().optional().default("#0F766E"),
});

export async function GET(request: NextRequest) {
  const ctx = await getAuthContext();
  if (!ctx) return unauthorizedResponse();

  try {
    const type = request.nextUrl.searchParams.get("type");
    const list =
      type && (type === "expense" || type === "income")
        ? await ctx.db
            .select()
            .from(categories)
            .where(and(eq(categories.ledgerId, ctx.ledgerId), eq(categories.type, type)))
            .orderBy(asc(categories.sortOrder), asc(categories.name))
        : await ctx.db
            .select()
            .from(categories)
            .where(eq(categories.ledgerId, ctx.ledgerId))
            .orderBy(asc(categories.type), asc(categories.sortOrder), asc(categories.name));

    return NextResponse.json({ categories: list });
  } catch (err) {
    console.error("GET /api/categories error:", err);
    return NextResponse.json({ error: "加载分类失败" }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const ctx = await getAuthContext();
  if (!ctx) return unauthorizedResponse();

  try {
    const body = await request.json();
    const parsed = createCategorySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "参数错误" },
        { status: 400 }
      );
    }
    const [created] = await ctx.db
      .insert(categories)
      .values({
        id: generateId("cat"),
        ledgerId: ctx.ledgerId,
        ...parsed.data,
        sortOrder: 99,
        isSystem: false,
      })
      .returning();

    return NextResponse.json({ category: created }, { status: 201 });
  } catch (err) {
    console.error("POST /api/categories error:", err);
    return NextResponse.json({ error: "创建分类失败" }, { status: 500 });
  }
}
