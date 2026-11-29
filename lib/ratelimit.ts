import { q } from "./db";

const g = globalThis as unknown as { __rl?: Map<string, { n: number; reset: number }> };
const hits = (g.__rl ??= new Map());

/** محدودیت سبک در حافظهٔ هر نمونه (برای درخواست‌های پرتکرار) */
export function allowLocal(key: string, max: number, windowSec = 60) {
  const now = Date.now();
  if (hits.size > 5000) for (const [k, v] of hits) if (v.reset < now) hits.delete(k);
  const h = hits.get(key);
  if (!h || h.reset < now) { hits.set(key, { n: 1, reset: now + windowSec * 1000 }); return true; }
  return ++h.n <= max;
}

/** محدودیت مشترک بین همهٔ نمونه‌ها (برای کارهای حساس یا پرهزینه) */
export async function allow(key: string, max: number, windowSec = 60) {
  const now = Date.now();
  const [row] = await q<{ n: number }>(
    `INSERT INTO ratelimits(key,n,reset) VALUES($1,1,$2)
     ON CONFLICT(key) DO UPDATE SET
       n = CASE WHEN ratelimits.reset < $3 THEN 1 ELSE ratelimits.n + 1 END,
       reset = CASE WHEN ratelimits.reset < $3 THEN excluded.reset ELSE ratelimits.reset END
     RETURNING n`, [key, now + windowSec * 1000, now]);
  return row.n <= max;
}

export const clientIp = (req: Request) =>
  req.headers.get("x-real-ip") || req.headers.get("x-forwarded-for")?.split(",").pop()?.trim() || "local";
