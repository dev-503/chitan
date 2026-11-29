import { readSecret } from "./secrets";

const HOST = "https://api.keenable.ai";

export async function searchKey(input = "") {
  const panel = input.trim() || (await readSecret("_searchKey", HOST));
  const key = panel || process.env.KEENABLE_API_KEY || "";
  return { key, source: panel ? "panel" : key ? "env" : "none" };
}
export const SEARCH_HOST = HOST;

/** اطلاعات شخصی از عبارت جستجو حذف می‌شود تا به سرویس بیرونی نرود */
export const scrubQuery = (query: string) =>
  query
    .replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, " ")
    .replace(/[+]?[\d۰-۹٠-٩][\d۰-۹٠-٩\s-]{6,}[\d۰-۹٠-٩]/g, " ")
    .replace(/https?:\/\/\S+|\b(site|inurl|intitle):\S+/gi, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 160);

/** متن وب نامطمئن است: نشانی‌ها و نشانگرهای کنترلی از آن حذف می‌شوند */
const clean = (s: unknown, max: number) =>
  String(s ?? "")
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/https?:\/\/\S+|\[\[|\]\]|<\/?[a-z][^>]*>/gi, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);

export async function webSearch(query: string, key: string): Promise<string> {
  const res = await fetch(`${HOST}/v1/search`, {
    method: "POST", redirect: "error", signal: AbortSignal.timeout(8_000),
    headers: { "Content-Type": "application/json", "X-API-Key": key },
    body: JSON.stringify({ query, mode: "realtime", max_results: 5, snippet_max_length: 600, moderation: "strict" }),
  });
  if (!res.ok) throw new Error(`SEARCH HTTP ${res.status}`);
  const data = (await res.json()) as { results?: { title?: string; snippet?: string }[] };
  return (data.results ?? []).slice(0, 5).map((r) => `- ${clean(r.title, 120)}: ${clean(r.snippet, 550)}`).join("\n").slice(0, 3200);
}

export function searchError(e: unknown) {
  const status = /SEARCH HTTP (\d+)/.exec(e instanceof Error ? e.message : "")?.[1];
  if (status === "401" || status === "403") return "توکن Keenable نامعتبر است";
  if (status === "402") return "اعتبار حساب Keenable تمام شده";
  if (status === "429") return "سقف درخواست Keenable پر شده";
  return status ? `Keenable خطای ${status} داد` : "پاسخی از Keenable دریافت نشد";
}
