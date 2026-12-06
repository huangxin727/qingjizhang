import { drizzle as drizzlePg, PostgresJsDatabase } from "drizzle-orm/postgres-js";
import { drizzle as drizzlePglite, PgliteDatabase } from "drizzle-orm/pglite";
import { drizzle as drizzleProxy, PgRemoteDatabase } from "drizzle-orm/pg-proxy";
import { sql } from "drizzle-orm";
import postgres from "postgres";
import { PGlite } from "@electric-sql/pglite";
import * as schema from "./schema";
import { DEFAULT_ACCOUNTS, DEFAULT_CATEGORIES } from "./seed";

export type AppDatabase =
  | PostgresJsDatabase<typeof schema>
  | PgliteDatabase<typeof schema>
  | PgRemoteDatabase<typeof schema>;

export type DbMode = "cloudbase" | "postgres" | "pglite";

interface DbSingleton {
  db: AppDatabase;
  mode: DbMode;
  initPromise: Promise<void> | null;
}

const globalForDb = globalThis as unknown as {
  __jizhangDb?: DbSingleton;
};

const CREATE_TABLES_SQL = [
  `CREATE TABLE IF NOT EXISTS "users" (
    "id" text PRIMARY KEY NOT NULL,
    "username" text NOT NULL UNIQUE,
    "display_name" text NOT NULL,
    "password_hash" text NOT NULL,
    "shortcut_token" text NOT NULL UNIQUE,
    "created_at" timestamp with time zone DEFAULT now() NOT NULL
  );`,
  `CREATE TABLE IF NOT EXISTS "ledgers" (
    "id" text PRIMARY KEY NOT NULL,
    "name" text NOT NULL,
    "is_shared" boolean DEFAULT false NOT NULL,
    "invite_code" text NOT NULL UNIQUE,
    "owner_id" text NOT NULL,
    "billing_cycle_start_day" integer DEFAULT 10 NOT NULL,
    "created_at" timestamp with time zone DEFAULT now() NOT NULL
  );`,
  `CREATE TABLE IF NOT EXISTS "ledger_members" (
    "id" text PRIMARY KEY NOT NULL,
    "ledger_id" text NOT NULL REFERENCES "ledgers"("id") ON DELETE CASCADE,
    "user_id" text NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
    "role" text DEFAULT 'member' NOT NULL,
    "joined_at" timestamp with time zone DEFAULT now() NOT NULL
  );`,
  `CREATE TABLE IF NOT EXISTS "accounts" (
    "id" text PRIMARY KEY NOT NULL,
    "ledger_id" text DEFAULT 'ldg_default' NOT NULL,
    "name" text NOT NULL,
    "type" text NOT NULL,
    "balance" integer DEFAULT 0 NOT NULL,
    "icon" text DEFAULT 'wallet' NOT NULL,
    "color" text DEFAULT '#0F766E' NOT NULL,
    "is_default" boolean DEFAULT false NOT NULL,
    "created_at" timestamp with time zone DEFAULT now() NOT NULL
  );`,
  `CREATE TABLE IF NOT EXISTS "categories" (
    "id" text PRIMARY KEY NOT NULL,
    "ledger_id" text DEFAULT 'ldg_default' NOT NULL,
    "name" text NOT NULL,
    "type" text NOT NULL,
    "icon" text DEFAULT 'tag' NOT NULL,
    "color" text DEFAULT '#0F766E' NOT NULL,
    "sort_order" integer DEFAULT 0 NOT NULL,
    "is_system" boolean DEFAULT false NOT NULL
  );`,
  `CREATE TABLE IF NOT EXISTS "transactions" (
    "id" text PRIMARY KEY NOT NULL,
    "ledger_id" text DEFAULT 'ldg_default' NOT NULL,
    "created_by_user_id" text,
    "type" text NOT NULL,
    "amount" integer NOT NULL,
    "category_id" text REFERENCES "categories"("id") ON DELETE SET NULL,
    "account_id" text NOT NULL REFERENCES "accounts"("id") ON DELETE CASCADE,
    "to_account_id" text REFERENCES "accounts"("id") ON DELETE SET NULL,
    "note" text DEFAULT '' NOT NULL,
    "occurred_at" timestamp with time zone DEFAULT now() NOT NULL,
    "created_at" timestamp with time zone DEFAULT now() NOT NULL
  );`,
  `CREATE TABLE IF NOT EXISTS "budgets" (
    "id" text PRIMARY KEY NOT NULL,
    "ledger_id" text DEFAULT 'ldg_default' NOT NULL,
    "month" text NOT NULL,
    "category_id" text REFERENCES "categories"("id") ON DELETE CASCADE,
    "amount" integer NOT NULL,
    "updated_at" timestamp with time zone DEFAULT now() NOT NULL
  );`,
  `CREATE TABLE IF NOT EXISTS "app_settings" (
    "key" text PRIMARY KEY NOT NULL,
    "value" text NOT NULL,
    "updated_at" timestamp with time zone DEFAULT now() NOT NULL
  );`,
  `CREATE INDEX IF NOT EXISTS "idx_transactions_occurred_at" ON "transactions" ("occurred_at" DESC);`,
  `CREATE INDEX IF NOT EXISTS "idx_transactions_account_id" ON "transactions" ("account_id");`,
  `CREATE INDEX IF NOT EXISTS "idx_transactions_ledger_id" ON "transactions" ("ledger_id");`,
  `CREATE INDEX IF NOT EXISTS "idx_accounts_ledger_id" ON "accounts" ("ledger_id");`,
  `CREATE INDEX IF NOT EXISTS "idx_categories_ledger_id" ON "categories" ("ledger_id");`,
  `CREATE INDEX IF NOT EXISTS "idx_budgets_month" ON "budgets" ("month");`,
  `CREATE INDEX IF NOT EXISTS "idx_ledger_members_user_id" ON "ledger_members" ("user_id");`,
];

function toPgLiteral(val: unknown): string {
  if (val === null || val === undefined) return "NULL";
  if (typeof val === "boolean") return val ? "TRUE" : "FALSE";
  if (typeof val === "number") return Number.isFinite(val) ? String(val) : "NULL";
  if (val instanceof Date) return `'${val.toISOString()}'::timestamptz`;
  return `'${String(val).replace(/\0/g, "").replace(/'/g, "''")}'`;
}

function interpolatePgParams(query: string, params: unknown[]): string {
  if (!params || params.length === 0) return query;
  let out = "";
  let inSingleQuote = false;
  for (let i = 0; i < query.length; i++) {
    const ch = query[i];
    if (ch === "'") {
      out += ch;
      if (inSingleQuote && query[i + 1] === "'") {
        out += "'";
        i++;
      } else {
        inSingleQuote = !inSingleQuote;
      }
      continue;
    }
    if (!inSingleQuote && ch === "$") {
      let j = i + 1;
      while (j < query.length && query[j] >= "0" && query[j] <= "9") j++;
      if (j > i + 1) {
        const idx = Number(query.slice(i + 1, j)) - 1;
        if (idx >= 0 && idx < params.length) {
          out += toPgLiteral(params[idx]);
          i = j - 1;
          continue;
        }
      }
    }
    out += ch;
  }
  return out;
}

function getCloudBaseConfig(): { envId: string; apiKey: string } | null {
  const envId = process.env.CLOUDBASE_ENV_ID?.trim();
  const apiKey = process.env.CLOUDBASE_API_KEY?.trim();
  if (envId && apiKey) return { envId, apiKey };
  return null;
}

function getCloudDatabaseUrl(): string {
  return (
    process.env.DATABASE_URL?.trim() ||
    process.env.POSTGRES_URL?.trim() ||
    ""
  );
}

function createDbSingleton(): DbSingleton {
  const cb = getCloudBaseConfig();
  if (cb) {
    const endpoint = `https://${cb.envId}.api.tcloudbasegateway.com/v1/rdb/rest/rpc/drizzle_exec`;
    const db = drizzleProxy(
      async (query, params) => {
        const finalSql = interpolatePgParams(query, params).replace(/;\s*$/, "");
        const expectRows =
          /^\s*(select|with)\b/i.test(finalSql) || /\breturning\b/i.test(finalSql);

        const res = await fetch(endpoint, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${cb.apiKey}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ query: finalSql, expect_rows: expectRows }),
          cache: "no-store",
        });

        if (!res.ok) {
          const errText = await res.text();
          throw new Error(`CloudBase PG RPC error (${res.status}): ${errText}`);
        }

        const json = await res.json();
        const rows = Array.isArray(json)
          ? json.map((row: Record<string, unknown>) => Object.values(row))
          : [];
        return { rows };
      },
      { schema }
    );
    return { db, mode: "cloudbase", initPromise: Promise.resolve() };
  }

  const databaseUrl = getCloudDatabaseUrl();
  if (databaseUrl) {
    const client = postgres(databaseUrl, {
      prepare: false,
      max: 5,
    });
    const db = drizzlePg(client, { schema });
    return { db, mode: "postgres", initPromise: null };
  }

  const dataDir = process.env.PGLITE_DATA_DIR || ".local-pgdata";
  const client = dataDir === "memory://" ? new PGlite() : new PGlite(dataDir);
  const db = drizzlePglite(client, { schema });
  return { db, mode: "pglite", initPromise: null };
}

async function initializeDatabase(db: AppDatabase) {
  await Promise.all([
    db.execute(sql.raw(CREATE_TABLES_SQL[0])),
    db.execute(sql.raw(CREATE_TABLES_SQL[1])),
    db.execute(sql.raw(CREATE_TABLES_SQL[3])),
    db.execute(sql.raw(CREATE_TABLES_SQL[4])),
    db.execute(sql.raw(CREATE_TABLES_SQL[7])),
  ]);
  await Promise.all([
    db.execute(sql.raw(CREATE_TABLES_SQL[2])),
    db.execute(sql.raw(CREATE_TABLES_SQL[5])),
    db.execute(sql.raw(CREATE_TABLES_SQL[6])),
  ]);
  const [, , , , , , , existingAccounts, existingCategories] = await Promise.all([
    db.execute(sql.raw(CREATE_TABLES_SQL[8])),
    db.execute(sql.raw(CREATE_TABLES_SQL[9])),
    db.execute(sql.raw(CREATE_TABLES_SQL[10])),
    db.execute(sql.raw(CREATE_TABLES_SQL[11])),
    db.execute(sql.raw(CREATE_TABLES_SQL[12])),
    db.execute(sql.raw(CREATE_TABLES_SQL[13])),
    db.execute(sql.raw(CREATE_TABLES_SQL[14])),
    db.select({ id: schema.accounts.id }).from(schema.accounts).limit(1),
    db.select({ id: schema.categories.id }).from(schema.categories).limit(1),
  ]);

  const inserts: Promise<unknown>[] = [];
  if (existingAccounts.length === 0) {
    inserts.push(db.insert(schema.accounts).values(DEFAULT_ACCOUNTS).onConflictDoNothing());
  }
  if (existingCategories.length === 0) {
    inserts.push(db.insert(schema.categories).values(DEFAULT_CATEGORIES).onConflictDoNothing());
  }
  if (inserts.length > 0) {
    await Promise.all(inserts);
  }
}

export async function getDb(): Promise<AppDatabase> {
  if (!globalForDb.__jizhangDb) {
    globalForDb.__jizhangDb = createDbSingleton();
  }
  const singleton = globalForDb.__jizhangDb;
  if (!singleton.initPromise) {
    singleton.initPromise = initializeDatabase(singleton.db).catch((err) => {
      singleton.initPromise = null;
      throw err;
    });
  }
  await singleton.initPromise;
  return singleton.db;
}

export function getDbMode(): DbMode {
  if (getCloudBaseConfig()) return "cloudbase";
  return getCloudDatabaseUrl() ? "postgres" : "pglite";
}

export function resetDbSingletonForTest() {
  globalForDb.__jizhangDb = undefined;
}
