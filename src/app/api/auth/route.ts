import { NextRequest, NextResponse } from "next/server";
import { asc, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import {
  accounts,
  categories,
  DEFAULT_LEDGER_ID,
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
  isInviteCodeRequired,
  SESSION_COOKIE_OPTIONS,
  verifyInviteCode,
} from "@/lib/auth";
import { generateId } from "@/lib/format";
import {
  generateInviteCode,
  generateShortcutToken,
  hashPassword,
  verifyPassword,
} from "@/lib/password";
import { getAuthContext } from "@/lib/request-context";

export const dynamic = "force-dynamic";

const registerSchema = z.object({
  action: z.literal("register"),
  username: z
    .string()
    .trim()
    .min(2, "用户名至少 2 个字符")
    .max(24, "用户名最多 24 个字符")
    .regex(/^[a-zA-Z0-9_\u4e00-\u9fa5-]+$/, "用户名仅支持中英文、数字、下划线和短横线"),
  password: z.string().min(6, "密码至少 6 位").max(64, "密码最多 64 位"),
  displayName: z.string().trim().max(24).optional(),
  inviteCode: z.string().trim().optional(),
});

const loginSchema = z.object({
  action: z.literal("login").optional().default("login"),
  username: z.string().trim().min(1, "请输入用户名"),
  password: z.string().min(1, "请输入密码"),
  remember: z.boolean().optional().default(true),
});

export async function GET() {
  try {
    const db = await getDb();
    const [anyUser, ctx] = await Promise.all([
      db.select({ id: users.id }).from(users).limit(1),
      getAuthContext(),
    ]);

    return NextResponse.json({
      authenticated: Boolean(ctx),
      hasAnyUser: anyUser.length > 0,
      inviteRequired: isInviteCodeRequired() && anyUser.length > 0,
      user: ctx
        ? {
            id: ctx.user.id,
            username: ctx.user.username,
            displayName: ctx.user.displayName,
            shortcutToken: ctx.user.shortcutToken,
          }
        : null,
      activeLedger: ctx
        ? {
            id: ctx.ledger.id,
            name: ctx.ledger.name,
            isShared: ctx.ledger.isShared,
            inviteCode: ctx.ledger.inviteCode,
            billingCycleStartDay: ctx.ledger.billingCycleStartDay,
          }
        : null,
    });
  } catch (err) {
    console.error("GET /api/auth error:", err);
    return NextResponse.json({ error: "认证服务异常" }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const db = await getDb();

    if (body?.action === "register") {
      const parsed = registerSchema.safeParse(body);
      if (!parsed.success) {
        return NextResponse.json(
          { error: parsed.error.issues[0]?.message || "注册信息格式有误" },
          { status: 400 }
        );
      }

      const usernameNorm = parsed.data.username.toLowerCase();
      const displayName = parsed.data.displayName || parsed.data.username;

      // Check existing users
      const [existingAny, existingSame] = await Promise.all([
        db.select({ id: users.id }).from(users).limit(1),
        db.select({ id: users.id }).from(users).where(eq(users.username, usernameNorm)).limit(1),
      ]);

      const isFirstUser = existingAny.length === 0;
      if (!isFirstUser && !verifyInviteCode(parsed.data.inviteCode)) {
        return NextResponse.json({ error: "注册邀请码不正确" }, { status: 403 });
      }

      if (existingSame.length > 0) {
        return NextResponse.json({ error: "该用户名已被注册" }, { status: 409 });
      }

      const userId = generateId("usr");
      const shortcutToken = generateShortcutToken();
      const passwordHash = hashPassword(parsed.data.password);

      await db.insert(users).values({
        id: userId,
        username: usernameNorm,
        displayName,
        passwordHash,
        shortcutToken,
      });

      // First registered user inherits DEFAULT_LEDGER_ID and all pre-existing data!
      const ledgerId = isFirstUser ? DEFAULT_LEDGER_ID : generateId("ldg");
      const inviteCode = generateInviteCode(6);
      const ledgerName = `${displayName}的账本`;

      await db
        .insert(ledgers)
        .values({
          id: ledgerId,
          name: ledgerName,
          isShared: false,
          inviteCode,
          ownerId: userId,
          billingCycleStartDay: 10,
        })
        .onConflictDoNothing();

      await db.insert(ledgerMembers).values({
        id: generateId("mem"),
        ledgerId,
        userId,
        role: "owner",
      });

      // Seed default accounts & categories if this ledger doesn't have any yet
      const existingAccs = await db
        .select({ id: accounts.id })
        .from(accounts)
        .where(eq(accounts.ledgerId, ledgerId))
        .limit(1);

      if (existingAccs.length === 0) {
        await Promise.all([
          db.insert(accounts).values(buildDefaultAccountsForLedger(ledgerId)).onConflictDoNothing(),
          db
            .insert(categories)
            .values(buildDefaultCategoriesForLedger(ledgerId))
            .onConflictDoNothing(),
        ]);
      }

      const token = await createSessionToken(userId, ledgerId);
      const res = NextResponse.json({
        ok: true,
        user: { id: userId, username: usernameNorm, displayName },
        activeLedger: { id: ledgerId, name: ledgerName, inviteCode },
      });
      res.cookies.set(AUTH_COOKIE_NAME, token, SESSION_COOKIE_OPTIONS);
      return res;
    }

    // Login flow
    const parsed = loginSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "请输入用户名和密码" },
        { status: 400 }
      );
    }

    const usernameNorm = parsed.data.username.toLowerCase();
    const [user] = await db
      .select()
      .from(users)
      .where(eq(users.username, usernameNorm))
      .limit(1);

    if (!user || !verifyPassword(parsed.data.password, user.passwordHash)) {
      return NextResponse.json({ error: "用户名或密码错误" }, { status: 401 });
    }

    const [firstMembership] = await db
      .select()
      .from(ledgerMembers)
      .where(eq(ledgerMembers.userId, user.id))
      .orderBy(asc(ledgerMembers.joinedAt))
      .limit(1);

    if (!firstMembership) {
      return NextResponse.json({ error: "账号暂无可用账本" }, { status: 500 });
    }

    const [activeLedger] = await db
      .select()
      .from(ledgers)
      .where(eq(ledgers.id, firstMembership.ledgerId))
      .limit(1);

    const token = await createSessionToken(user.id, firstMembership.ledgerId);
    const res = NextResponse.json({
      ok: true,
      user: { id: user.id, username: user.username, displayName: user.displayName },
      activeLedger: activeLedger
        ? { id: activeLedger.id, name: activeLedger.name, inviteCode: activeLedger.inviteCode }
        : null,
    });
    const cookieOpts = parsed.data.remember
      ? SESSION_COOKIE_OPTIONS
      : {
          httpOnly: SESSION_COOKIE_OPTIONS.httpOnly,
          sameSite: SESSION_COOKIE_OPTIONS.sameSite,
          secure: SESSION_COOKIE_OPTIONS.secure,
          path: SESSION_COOKIE_OPTIONS.path,
        };
    res.cookies.set(AUTH_COOKIE_NAME, token, cookieOpts);
    return res;
  } catch (err) {
    console.error("POST /api/auth error:", err);
    return NextResponse.json({ error: "认证失败，请重试" }, { status: 500 });
  }
}

export async function DELETE() {
  const res = NextResponse.json({ ok: true });
  res.cookies.set(AUTH_COOKIE_NAME, "", { ...SESSION_COOKIE_OPTIONS, maxAge: 0 });
  return res;
}
