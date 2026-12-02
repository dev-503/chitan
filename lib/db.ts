import { Pool } from "pg";

export type Status = "ai" | "waiting" | "human" | "closed";
export type Role = "user" | "ai" | "agent" | "system";
export type Message = { id: number; conversation_id: string; role: Role; text: string; created_at: number };
export type Conversation = {
  id: string; token_hash: string; status: Status; contact: string; page: string;
  name: string; unread: number; handoff_reason: string; created_at: number; updated_at: number;
};
export type Faq = { id: number; question: string; answer: string; sort: number; active: boolean; knowledge_id: number | null };
export type Knowledge = { id: number; title: string; content: string; source_url: string; fetched_at: number };
export type Product = {
  url: string; name: string; description: string; price: string; currency: string;
  availability: string; sku: string; brand: string; updated_at: number;
};

// اعداد زمان از نوع DOUBLE PRECISION و شناسه‌ها SERIAL هستند تا در JS عدد بمانند
/** با هر تغییر در ساختار جدول‌ها این عدد را زیاد کنید */
const SCHEMA_VERSION = "3";
const SCHEMA = `
SELECT pg_advisory_xact_lock(727274);
CREATE TABLE IF NOT EXISTS conversations (
  id TEXT PRIMARY KEY, token_hash TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'ai',
  contact TEXT NOT NULL DEFAULT '', page TEXT NOT NULL DEFAULT '', unread INTEGER NOT NULL DEFAULT 0,
  handoff_reason TEXT NOT NULL DEFAULT '', busy_until DOUBLE PRECISION NOT NULL DEFAULT 0,
  created_at DOUBLE PRECISION NOT NULL, updated_at DOUBLE PRECISION NOT NULL
);
CREATE INDEX IF NOT EXISTS conv_updated ON conversations(updated_at DESC);
CREATE TABLE IF NOT EXISTS messages (
  id SERIAL PRIMARY KEY, conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  role TEXT NOT NULL, text TEXT NOT NULL, created_at DOUBLE PRECISION NOT NULL
);
CREATE INDEX IF NOT EXISTS msg_conv ON messages(conversation_id, id);
CREATE TABLE IF NOT EXISTS faqs (
  id SERIAL PRIMARY KEY, question TEXT NOT NULL, answer TEXT NOT NULL, search TEXT NOT NULL,
  sort INTEGER NOT NULL DEFAULT 0, active BOOLEAN NOT NULL DEFAULT TRUE
);
CREATE TABLE IF NOT EXISTS knowledge (id SERIAL PRIMARY KEY, title TEXT NOT NULL, content TEXT NOT NULL, search TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS products (
  url TEXT PRIMARY KEY, name TEXT NOT NULL, description TEXT NOT NULL, price TEXT NOT NULL, currency TEXT NOT NULL,
  availability TEXT NOT NULL, sku TEXT NOT NULL, brand TEXT NOT NULL, search TEXT NOT NULL, updated_at DOUBLE PRECISION NOT NULL
);
CREATE TABLE IF NOT EXISTS crawl_pages (
  url TEXT PRIMARY KEY, status TEXT NOT NULL DEFAULT 'pending', note TEXT NOT NULL DEFAULT '',
  fetched_at DOUBLE PRECISION NOT NULL DEFAULT 0
);
ALTER TABLE crawl_pages ADD COLUMN IF NOT EXISTS lastmod TEXT NOT NULL DEFAULT '';
ALTER TABLE conversations ADD COLUMN IF NOT EXISTS name TEXT NOT NULL DEFAULT '';
ALTER TABLE faqs ADD COLUMN IF NOT EXISTS knowledge_id INTEGER;
ALTER TABLE knowledge ADD COLUMN IF NOT EXISTS source_url TEXT NOT NULL DEFAULT '';
ALTER TABLE knowledge ADD COLUMN IF NOT EXISTS fetched_at DOUBLE PRECISION NOT NULL DEFAULT 0;
CREATE INDEX IF NOT EXISTS crawl_queue ON crawl_pages(status, fetched_at);
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS usage (day TEXT NOT NULL, kind TEXT NOT NULL, count INTEGER NOT NULL, PRIMARY KEY (day, kind));
CREATE TABLE IF NOT EXISTS ratelimits (key TEXT PRIMARY KEY, n INTEGER NOT NULL, reset DOUBLE PRECISION NOT NULL);
-- حداکثر توکن ۵۰۰ برای مدل‌های استدلالی کم بود و پاسخ خالی می‌شد
UPDATE settings SET value='1000' WHERE key='maxTokens' AND value='500';
`;

// ایندکس سه‌حرفی جستجو را سریع می‌کند؛ اگر افزونه در دسترس نبود، بدون آن هم کار می‌کند
const TRGM = `
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE INDEX IF NOT EXISTS products_search ON products USING gin (search gin_trgm_ops);
`;

const g = globalThis as unknown as { __pool?: Pool; __ready?: Promise<unknown> };

function pool(): Pool {
  if (g.__pool) return g.__pool;
  const connectionString = process.env.DATABASE_URL || process.env.POSTGRES_URL;
  if (!connectionString) throw new Error("DATABASE_URL تنظیم نشده است");
  g.__pool = new Pool({ connectionString, max: 3, idleTimeoutMillis: 30_000, connectionTimeoutMillis: 8_000 });
  g.__pool.on("error", (e) => console.error("[pg]", e.message));
  return g.__pool;
}

async function migrate() {
  // در شروع سرد فقط یک پرس‌وجوی کوچک؛ DDL تنها هنگام تغییر نسخه اجرا می‌شود
  const current = await pool().query("SELECT value FROM settings WHERE key='_schema'")
    .then((r) => r.rows[0]?.value as string | undefined, () => undefined);
  if (current === SCHEMA_VERSION) return;
  await pool().query(SCHEMA);
  await pool().query(TRGM).catch(() => {});
  await pool().query(
    "INSERT INTO settings(key,value) VALUES('_schema',$1) ON CONFLICT(key) DO UPDATE SET value=excluded.value", [SCHEMA_VERSION]);
}

function ready() {
  return (g.__ready ??= migrate().catch((e) => { g.__ready = undefined; throw e; }));
}

export type Param = string | number | boolean | null;

export async function q<T = Record<string, unknown>>(sql: string, params: Param[] = []): Promise<T[]> {
  await ready();
  return (await pool().query(sql, params)).rows as T[];
}
export const one = async <T>(sql: string, params: Param[] = []) => (await q<T>(sql, params))[0] as T | undefined;

export const today = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Tehran" });
export const usageToday = async (kind: string) =>
  (await one<{ count: number }>("SELECT count FROM usage WHERE day=$1 AND kind=$2", [today(), kind]))?.count ?? 0;
export const bump = (kind: string) =>
  q("INSERT INTO usage(day,kind,count) VALUES($1,$2,1) ON CONFLICT(day,kind) DO UPDATE SET count=usage.count+1", [today(), kind]);
