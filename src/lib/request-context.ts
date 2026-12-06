import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { and, asc, eq } from "drizzle-orm";
import { getDb, type AppDatabase } from "@/db";
import { ledgerMembers, ledgers, users, type Ledger, type User } from "@/db/schema";
import { AUTH_COOKIE_NAME, parseSessionToken } from "./auth";

export interface AuthContext {
  db: AppDatabase;
  user: User;
  ledger: Ledger;
  userId: string;
  ledgerId: string;
}

export async function getAuthContext(): Promise<AuthContext | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(AUTH_COOKIE_NAME)?.value;
  const session = await parseSessionToken(token);
  if (!session) return null;

  const db = await getDb();
  const [user] = await db
    .select()
    .from(users)
    .where(eq(users.id, session.uid))
    .limit(1);
  if (!user) return null;

  // Verify membership in requested ledger
  const [membership] = await db
    .select()
    .from(ledgerMembers)
    .where(
      and(
        eq(ledgerMembers.userId, user.id),
        eq(ledgerMembers.ledgerId, session.lid)
      )
    )
    .limit(1);

  let activeLedger: Ledger | undefined;
  if (membership) {
    const [found] = await db
      .select()
      .from(ledgers)
      .where(eq(ledgers.id, session.lid))
      .limit(1);
    activeLedger = found;
  }

  // Fallback to user's first ledger if the session ledger was deleted/left
  if (!activeLedger) {
    const [firstMembership] = await db
      .select()
      .from(ledgerMembers)
      .where(eq(ledgerMembers.userId, user.id))
      .orderBy(asc(ledgerMembers.joinedAt))
      .limit(1);
    if (!firstMembership) return null;
    const [found] = await db
      .select()
      .from(ledgers)
      .where(eq(ledgers.id, firstMembership.ledgerId))
      .limit(1);
    activeLedger = found;
  }

  if (!activeLedger) return null;

  return {
    db,
    user,
    ledger: activeLedger,
    userId: user.id,
    ledgerId: activeLedger.id,
  };
}

export function unauthorizedResponse() {
  return NextResponse.json({ error: "未登录或登录已过期，请重新登录" }, { status: 401 });
}
