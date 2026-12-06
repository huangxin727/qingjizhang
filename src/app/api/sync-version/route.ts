import fs from "node:fs";
import path from "node:path";
import { NextResponse } from "next/server";
import { sql } from "drizzle-orm";
import { getAuthContext, unauthorizedResponse } from "@/lib/request-context";

export const dynamic = "force-dynamic";

function resolveBuildId(): string {
  try {
    const idPath = path.join(process.cwd(), ".next", "BUILD_ID");
    if (fs.existsSync(idPath)) {
      const content = fs.readFileSync(idPath, "utf8").trim();
      if (content) return content;
    }
  } catch {
    // ignore
  }
  return process.env.NEXT_PUBLIC_BUILD_ID || "dev";
}

const SERVER_BUILD_ID = resolveBuildId();

export async function GET() {
  const ctx = await getAuthContext();
  if (!ctx) return unauthorizedResponse();

  try {
    const lid = ctx.ledgerId;
    const result = await ctx.db.execute(
      sql`
        SELECT
          (SELECT COUNT(*)::text || ':' || COALESCE(SUM(amount), 0)::text || ':' || COALESCE(MAX(created_at)::text, '') FROM transactions WHERE ledger_id = ${lid}) AS tx_sig,
          (SELECT COUNT(*)::text || ':' || COALESCE(SUM(balance), 0)::text FROM accounts WHERE ledger_id = ${lid}) AS acc_sig,
          (SELECT COUNT(*)::text || ':' || COALESCE(SUM(amount), 0)::text FROM budgets WHERE ledger_id = ${lid}) AS bdg_sig,
          (SELECT COALESCE(MAX(billing_cycle_start_day)::text, '10') FROM ledgers WHERE id = ${lid}) AS set_sig
      `
    );
    const firstRow = Array.isArray(result)
      ? result[0]
      : (result as { rows?: unknown[] })?.rows?.[0];

    let version = "";
    if (Array.isArray(firstRow)) {
      version = `${lid}|${firstRow.map((v) => String(v ?? "")).join("|")}`;
    } else if (firstRow && typeof firstRow === "object") {
      const rec = firstRow as Record<string, unknown>;
      version = `${lid}|${rec.tx_sig ?? ""}|${rec.acc_sig ?? ""}|${rec.bdg_sig ?? ""}|${rec.set_sig ?? ""}`;
    }

    return NextResponse.json({ version, buildId: SERVER_BUILD_ID });
  } catch {
    return NextResponse.json({ version: "", buildId: SERVER_BUILD_ID }, { status: 200 });
  }
}
