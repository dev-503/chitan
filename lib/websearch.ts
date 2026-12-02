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

/** پرسش‌هایی که فقط با اطلاعات داخلی فروشگاه جواب می‌گیرند؛ جستجوی وب برایشان بی‌معنی است */
const STORE_ONLY = /(قیمت|چند تومان|چقدر می|موجود|ناموجود|سفارش|پیگیری|ارسال|پست|پرداخت|درگاه|تخفیف|کد تخفیف|مرجوع|بازگشت وجه|گارانتی|ضمانت|فاکتور|آدرس|تلفن|ساعت کاری)/;
/** نشانه‌های پرسش فنی/تخصصی */
const TECHNICAL = /(سازگار|پشتیبانی می|چند وات|وات|آمپر|ولت|ظرفیت|میلی ?آمپر|استاندارد|تفاوت|فرق|مقایسه|بهتر|چطور کار|چگونه|مشخصات|نسل|بلوتوث|usb|type.?c|pd|qc|gan|anc|hdmi|مگاپیکسل|رزولوشن|مناسب .*(گوشی|لپ ?تاپ|آیفون|سامسونگ|شیائومی)|کدام|چیست|یعنی چه|فناوری|تکنولوژی|توضیح)/i;

export const isStoreOnly = (text: string) => STORE_ONLY.test(text);

/**
 * تصمیم هوشمند: وب وقتی لازم است که پایگاه دانش جوابی ندارد، یا پرسش فنی است
 * (دانش داخلی «چه محصولی دارید» را می‌گوید و وب «چه ویژگی‌ای دارد» را کامل می‌کند).
 */
/** کدهای مدل مثل hy320 یا Q5 که در دانش فروشگاه نیامده‌اند */
export const missingModel = (text: string, context: string) => {
  const ctx = context.toLowerCase();
  return (text.match(/[a-z][a-z0-9-]*\d[a-z0-9-]*|\d+[a-z][a-z0-9-]*/gi) ?? []).some((m) => m.length >= 3 && !ctx.includes(m.toLowerCase()));
};

export function shouldSearch(text: string, kbHits: number, context = "") {
  const t = text.normalize("NFKC");
  if (t.trim().length < 6) return false;
  if (missingModel(t, context)) return true; // مدل ناشناخته: بهتر است در وب خوانده شود
  if (STORE_ONLY.test(t) && !TECHNICAL.test(t)) return false;
  return kbHits === 0 || TECHNICAL.test(t);
}
