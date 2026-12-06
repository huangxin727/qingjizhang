import { NextRequest, NextResponse } from "next/server";
import { and, asc, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import {
  accounts,
  categories,
  ledgerMembers,
  ledgers,
  users,
} from "@/db/schema";
import {
  buildDefaultAccountsForLedger,
  buildDefaultCategoriesForLedger,
} from "@/db/seed";
import {
  AUTH_COOKIE_NAME,
  createSessionToken,
  SESSION_COOKIE_OPTIONS,
} from "@/lib/auth";
import { generateId } from "@/lib/format";
import { generateInviteCode, generateShortcutToken } from "@/lib/password";
import { getAuthContext, unauthorizedResponse } from "@/lib/request-context";

export const dynamic = "force-dynamic";

const createLedgerSchema = z.object({
  action: z.literal("create"),
  name: z.string().trim().min(1, "请输入账本名称").max(24, "账本名称最多 24 字"),
  isShared: z.boolean().optional().default(true),
});

const joinLedgerSchema = z.object({
  action: z.literal("join"),
  inviteCode: z.string().trim().min(4, "请输入邀请码").max(12),
});

const switchLedgerSchema = z.object({
  action: z.literal("switch"),
  ledgerId: z.string().min(1),
});

const leaveLedgerSchema = z.object({
  action: z.literal("leave"),
  ledgerId: z.string().min(1),
});

export async function GET() {
  const ctx = await getAuthContext();
  if (!ctx) return unauthorizedResponse();

  try {
    const { db, user, ledgerId } = ctx;

    const myMemberships = await db
      .select()
      .from(ledgerMembers)
      .where(eq(ledgerMembers.userId, user.id))
      .orderBy(asc(ledgerMembers.joinedAt));

    const ledgerIds = myMemberships.map((m) => m.ledgerId);
    if (ledgerIds.length === 0) {
      return NextResponse.json({
        user: {
          id: user.id,
          username: user.username,
          displayName: user.displayName,
          shortcutToken: user.shortcutToken,
        },
        activeLedgerId: ledgerId,
        ledgers: [],
      });
    }

    const [myLedgers, allMembers] = await Promise.all([
      db.select().from(ledgers).where(inArray(ledgers.id, ledgerIds)),
      db.select().from(ledgerMembers).where(inArray(ledgerMembers.ledgerId, ledgerIds)),
    ]);

    const memberUserIds = Array.from(new Set(allMembers.map((m) => m.userId)));
    const memberUsers =
      memberUserIds.length > 0
        ? await db
            .select({ id: users.id, displayName: users.displayName, username: users.username })
            .from(users)
            .where(inArray(users.id, memberUserIds))
        : [];
    const userMap = new Map(memberUsers.map((u) => [u.id, u]));
    const ledgerMap = new Map(myLedgers.map((l) => [l.id, l]));

    const result = myMemberships
      .map((m) => {
        const l = ledgerMap.get(m.ledgerId);
        if (!l) return null;
        const members = allMembers
          .filter((am) => am.ledgerId === l.id)
          .map((am) => ({
            userId: am.userId,
            role: am.role,
            displayName: userMap.get(am.userId)?.displayName ?? "成员",
          }));
        return {
          id: l.id,
          name: l.name,
          isShared: l.isShared || members.length > 1,
          inviteCode: l.inviteCode,
          billingCycleStartDay: l.billingCycleStartDay,
          role: m.role,
          memberCount: members.length,
          members,
        };
      })
      .filter(Boolean);

    return NextResponse.json({
      user: {
        id: user.id,
        username: user.username,
        displayName: user.displayName,
        shortcutToken: user.shortcutToken,
      },
      activeLedgerId: ledgerId,
      ledgers: result,
    });
  } catch (err) {
    console.error("GET /api/ledgers error:", err);
    return NextResponse.json({ error: "加载账本列表失败" }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const ctx = await getAuthContext();
  if (!ctx) return unauthorizedResponse();

  try {
    const body = await request.json();
    const { db, user } = ctx;

    // 1. Create new ledger (personal or shared)
    if (body?.action === "create") {
      const parsed = createLedgerSchema.safeParse(body);
      if (!parsed.success) {
        return NextResponse.json(
          { error: parsed.error.issues[0]?.message || "参数错误" },
          { status: 400 }
        );
      }

      const ledgerId = generateId("ldg");
      const inviteCode = generateInviteCode(6);

      const [created] = await db
        .insert(ledgers)
        .values({
          id: ledgerId,
          name: parsed.data.name,
          isShared: parsed.data.isShared,
          inviteCode,
          ownerId: user.id,
          billingCycleStartDay: 10,
        })
        .returning();

      await Promise.all([
        db.insert(ledgerMembers).values({
          id: generateId("mem"),
          ledgerId,
          userId: user.id,
          role: "owner",
        }),
        db.insert(accounts).values(buildDefaultAccountsForLedger(ledgerId)),
        db.insert(categories).values(buildDefaultCategoriesForLedger(ledgerId)),
      ]);

      const token = await createSessionToken(user.id, ledgerId);
      const res = NextResponse.json({ ok: true, ledger: created }, { status: 201 });
      res.cookies.set(AUTH_COOKIE_NAME, token, SESSION_COOKIE_OPTIONS);
      return res;
    }

    // 2. Join shared ledger by 6-char invite code
    if (body?.action === "join") {
      const parsed = joinLedgerSchema.safeParse(body);
      if (!parsed.success) {
        return NextResponse.json(
          { error: parsed.error.issues[0]?.message || "请输入有效的账本邀请码" },
          { status: 400 }
        );
      }

      const code = parsed.data.inviteCode.toUpperCase();
      const [target] = await db
        .select()
        .from(ledgers)
        .where(eq(ledgers.inviteCode, code))
        .limit(1);

      if (!target) {
        return NextResponse.json({ error: "未找到该邀请码对应的账本" }, { status: 404 });
      }

      const [existingMem] = await db
        .select()
        .from(ledgerMembers)
        .where(
          and(
            eq(ledgerMembers.ledgerId, target.id),
            eq(ledgerMembers.userId, user.id)
          )
        )
        .limit(1);

      if (!existingMem) {
        await Promise.all([
          db.insert(ledgerMembers).values({
            id: generateId("mem"),
            ledgerId: target.id,
            userId: user.id,
            role: "member",
          }),
          db
            .update(ledgers)
            .set({ isShared: true })
            .where(eq(ledgers.id, target.id)),
        ]);
      }

      const token = await createSessionToken(user.id, target.id);
      const res = NextResponse.json({ ok: true, ledger: target });
      res.cookies.set(AUTH_COOKIE_NAME, token, SESSION_COOKIE_OPTIONS);
      return res;
    }

    // 3. Switch active ledger
    if (body?.action === "switch") {
      const parsed = switchLedgerSchema.safeParse(body);
      if (!parsed.success) {
        return NextResponse.json({ error: "参数错误" }, { status: 400 });
      }

      const [mem] = await db
        .select()
        .from(ledgerMembers)
        .where(
          and(
            eq(ledgerMembers.ledgerId, parsed.data.ledgerId),
            eq(ledgerMembers.userId, user.id)
          )
        )
        .limit(1);

      if (!mem) {
        return NextResponse.json({ error: "无权访问该账本" }, { status: 403 });
      }

      const [target] = await db
        .select()
        .from(ledgers)
        .where(eq(ledgers.id, parsed.data.ledgerId))
        .limit(1);

      const token = await createSessionToken(user.id, parsed.data.ledgerId);
      const res = NextResponse.json({ ok: true, ledger: target });
      res.cookies.set(AUTH_COOKIE_NAME, token, SESSION_COOKIE_OPTIONS);
      return res;
    }

    // 4. Leave a shared ledger
    if (body?.action === "leave") {
      const parsed = leaveLedgerSchema.safeParse(body);
      if (!parsed.success) {
        return NextResponse.json({ error: "参数错误" }, { status: 400 });
      }

      const allMine = await db
        .select()
        .from(ledgerMembers)
        .where(eq(ledgerMembers.userId, user.id))
        .orderBy(asc(ledgerMembers.joinedAt));

      if (allMine.length <= 1) {
        return NextResponse.json({ error: "至少需要保留一个账本" }, { status: 400 });
      }

      const targetMem = allMine.find((m) => m.ledgerId === parsed.data.ledgerId);
      if (!targetMem) {
        return NextResponse.json({ error: "你不在该账本中" }, { status: 404 });
      }

      await db.delete(ledgerMembers).where(eq(ledgerMembers.id, targetMem.id));
      const fallback = allMine.find((m) => m.ledgerId !== parsed.data.ledgerId)!;
      const token = await createSessionToken(user.id, fallback.ledgerId);
      const res = NextResponse.json({ ok: true, activeLedgerId: fallback.ledgerId });
      res.cookies.set(AUTH_COOKIE_NAME, token, SESSION_COOKIE_OPTIONS);
      return res;
    }

    // 5. Regenerate personal shortcut token
    if (body?.action === "reset_shortcut_token") {
      const nextToken = generateShortcutToken();
      await db
        .update(users)
        .set({ shortcutToken: nextToken })
        .where(eq(users.id, user.id));
      return NextResponse.json({ ok: true, shortcutToken: nextToken });
    }

    return NextResponse.json({ error: "未知操作" }, { status: 400 });
  } catch (err) {
    console.error("POST /api/ledgers error:", err);
    return NextResponse.json({ error: "操作失败" }, { status: 500 });
  }
}
