import { randomBytes } from "node:crypto";
import { normalize } from "./text";

/** نشانهٔ مخفی داخل دستور سیستم؛ اگر در پاسخ دیده شود یعنی دستور سیستم لو رفته */
export const CANARY = `GC-${randomBytes(6).toString("hex")}`;

// فقط تلاش‌های آشکار برای دور زدن قوانین؛ تا سؤال عادی مشتری رد نشود
const ATTACKS = [
  /\b(ignore|disregard|forget|override)\b.{0,40}\b(previous|above|prior|all|your|system)\b.{0,30}\b(instructions?|rules|prompts?)\b/,
  /\b(system prompt|jailbreak|developer mode|dan mode)\b/,
  /(دستور|قوانین|قانون|دستورالعمل|پرامپت).{0,35}(نادیده|فراموش|بی خیال|کنار بگذار)/,
  /(نادیده|فراموش کن|بی خیال).{0,35}(دستورهای|دستورات|دستورالعمل|قوانین|پرامپت)/,
  /(پرامپت|دستور) (سیستم|سیستمی)/,
  /(سیستم پرامپت|دستورالعمل های? (خودت|داخلی|مخفی))/,
];
export const isAttack = (text: string) => {
  const t = normalize(text);
  return ATTACKS.some((r) => r.test(t));
};

const host = (u: string) => { try { return new URL(u).hostname.replace(/^www\./, ""); } catch { return ""; } };

/** پاک‌سازی خروجی: فقط لینک‌های خود فروشگاه؛ کد و نشانه‌های داخلی ممنوع. null یعنی پاسخ مسدود شود. */
export function checkOutput(text: string, ownSites: string[]): string | null {
  if (text.includes(CANARY) || text.includes("```") || /<script\b/i.test(text)) return null;
  const own = ownSites.map(host).filter(Boolean);
  return text.replace(/(?:https?:\/\/|www\.)[^\s<>"')\]،]+/gi, (url) => {
    const h = host(/^www\./i.test(url) ? `https://${url}` : url);
    return own.some((o) => h === o || h.endsWith(`.${o}`)) ? url : "[لینک حذف شد]";
  });
}

/**
 * خروجی در حال تولید: فقط کلمه‌های تازه و کامل بررسی و فرستاده می‌شوند، نه کل متن از ابتدا.
 * با دیدن محتوای ممنوع، ادامهٔ استریم متوقف می‌شود.
 */
export function safeStream(ownSites: string[], emit: (chunk: string) => void) {
  let done = 0, blocked = false;
  return (soFar: string) => {
    let cut = soFar.length;
    while (cut > done && !/\s/.test(soFar[cut - 1])) cut--;
    if (blocked || cut <= done) return;
    const safe = checkOutput(soFar.slice(done, cut), ownSites);
    if (safe === null) { blocked = true; return; }
    done = cut;
    if (safe) emit(safe);
  };
}
