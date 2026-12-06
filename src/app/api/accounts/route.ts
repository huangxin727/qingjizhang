import { NextRequest, NextResponse } from "next/server";
import { asc, eq } from "drizzle-orm";
import { z } from "zod";
import { accounts } from "@/db/schema";
import { generateId } from "@/lib/format";
import { computeAccountsSummary } from "@/lib/ledger-service";
import { getAuthContext, unauthorizedResponse } from "@/lib/request-context";

export const dynamic = "force-dynamic";

const createAccountSchema = z.object({
  name: z.string().min(1, "请输入账户名称").max(30),
  type: z.enum(["wechat", "alipay", "bank", "cash", "credit", "other"]),
  balance: z.number().int().default(0),
  icon: z.string().optional().default("wallet"),
  color: z.string().optional().default("#0F766E"),
});

export async function GET() {
  const ctx = await getAuthContext();
  if (!ctx) return unauthorizedResponse();

  try {
    const list = await ctx.db
      .select()
      .from(accounts)
      .where(eq(accounts.ledgerId, ctx.ledgerId))
      .orderBy(asc(accounts.createdAt));

    const summary = computeAccountsSummary(list);

    return NextResponse.json({
      accounts: list,
      summary,
    });
  } catch (err) {
    console.error("GET /api/accounts error:", err);
    return NextResponse.json({ error: "加载账户失败" }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const ctx = await getAuthContext();
  if (!ctx) return unauthorizedResponse();

  try {
    const body = await request.json();
    const parsed = createAccountSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "参数错误" },
        { status: 400 }
      );
    }
    const [created] = await ctx.db
      .insert(accounts)
      .values({
        id: generateId("acc"),
        ledgerId: ctx.ledgerId,
        ...parsed.data,
        isDefault: false,
      })
      .returning();

    return NextResponse.json({ account: created }, { status: 201 });
  } catch (err) {
    console.error("POST /api/accounts error:", err);
    return NextResponse.json({ error: "创建账户失败" }, { status: 500 });
  }
}
