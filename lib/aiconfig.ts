import { q } from "./db";
import { settings } from "./settings";
import { assertPublic } from "./crawler";
import { deleteSecret, readSecret, writeSecret } from "./secrets";

export type AiConfig = { base: string; key: string; model: string };

export const cleanBase = (s: string) => s.trim().replace(/\/+$/, "").replace(/\/chat\/completions$/, "");
const envBase = () => cleanBase(process.env.AI_BASE_URL || "https://api.openai.com/v1");

/** تنظیمات پنل بر متغیرهای محیطی مقدم است. کلید env فقط برای نشانی env استفاده می‌شود. */
export async function aiConfig(input: { baseUrl?: string; apiKey?: string; model?: string } = {}) {
  const s = await settings();
  const base = cleanBase(input.baseUrl ?? s.aiBaseUrl) || envBase();
  const fromPanel = input.apiKey?.trim() || (await readSecret("_aiKey", base));
  const key = fromPanel || (base === envBase() ? process.env.AI_API_KEY || "" : "");
  const model = (input.model ?? s.model).trim() || process.env.AI_MODEL || "gpt-4o-mini";
  return { base, key, model, source: fromPanel ? "panel" : key ? "env" : "none" };
}

/** نشانی واردشده در پنل باید HTTPS و عمومی باشد */
export async function checkBase(base: string) {
  if (!base || base === envBase()) return;
  let url: URL;
  try { url = new URL(base); } catch { throw new Error("نشانی API نامعتبر است"); }
  if (url.protocol !== "https:" && process.env.CRAWLER_ALLOW_PRIVATE !== "1") throw new Error("نشانی API باید با https شروع شود");
  if (url.username || url.password || url.search || url.hash) throw new Error("نشانی API نباید رمز یا پارامتر داشته باشد");
  await assertPublic(url);
}

export async function saveAiConfig(input: { baseUrl: string; apiKey: string; model: string; clearKey: boolean }) {
  const base = cleanBase(input.baseUrl);
  await checkBase(base);
  const put = (key: string, value: unknown) =>
    q("INSERT INTO settings(key,value) VALUES($1,$2) ON CONFLICT(key) DO UPDATE SET value=excluded.value", [key, JSON.stringify(value)]);
  await put("aiBaseUrl", base);
  await put("model", input.model.trim());
  if (input.clearKey) await deleteSecret("_aiKey");
  else if (input.apiKey.trim()) await writeSecret("_aiKey", base || envBase(), input.apiKey.trim());
  await settings(true);
}

const REASONS: Record<number, string> = {
  401: "کلید API نامعتبر است", 403: "دسترسی با این کلید مجاز نیست", 402: "اعتبار سرویس تمام شده",
  404: "نشانی API یا نام مدل اشتباه است", 429: "سقف مصرف سرویس هوش مصنوعی پر شده",
};
export function aiError(e: unknown) {
  const message = e instanceof Error ? e.message : String(e);
  const status = Number(/AI HTTP (\d+)/.exec(message)?.[1]);
  if (status) return REASONS[status] ?? `سرویس هوش مصنوعی خطای ${status} داد`;
  return "پاسخی از سرویس‌دهندهٔ هوش مصنوعی دریافت نشد";
}

export async function listModels(c: AiConfig): Promise<string[]> {
  const res = await fetch(`${c.base}/models`, {
    redirect: "error", signal: AbortSignal.timeout(15_000),
    headers: c.key ? { Authorization: `Bearer ${c.key}` } : {},
  });
  if (!res.ok) throw new Error(`AI HTTP ${res.status}`);
  const data = (await res.json()) as { data?: { id?: unknown }[] };
  return (data.data ?? []).map((m) => m.id).filter((id): id is string => typeof id === "string").slice(0, 300).sort();
}
