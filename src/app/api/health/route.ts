import { NextResponse } from "next/server";
import { getDb, getDbMode } from "@/db";
import { isAuthEnabled } from "@/lib/auth";

export async function GET() {
  try {
    await getDb();
    return NextResponse.json({
      ok: true,
      dbMode: getDbMode(),
      authEnabled: isAuthEnabled(),
      shortcutTokenConfigured: Boolean(process.env.SHORTCUT_API_TOKEN?.trim()),
    });
  } catch (err) {
    console.error("GET /api/health error:", err);
    return NextResponse.json({ ok: false, error: "数据库连接异常" }, { status: 500 });
  }
}
