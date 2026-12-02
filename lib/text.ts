/** یکسان‌سازی متن فارسی: ی/ک عربی، ارقام، نیم‌فاصله و اعراب */
export function normalize(s: string): string {
  return s
    .toLowerCase()
    .replace(/[يى]/g, "ی").replace(/ك/g, "ک").replace(/[أإآ]/g, "ا").replace(/ة/g, "ه")
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[ً-ٟـ]/g, "")
    .replace(/‌/g, " ")
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const STOP = new Set(normalize("و در به از که را با برای این آن است هست من تو ما شما یک چه می ها های آیا لطفا سلام شود شد کنم کنید دارم دارید دارد داری چطور چگونه چقدر چند یا تا هم اگر خود می‌خوام میخوام خواهم قیمت موجود the a an is are of to in and or").split(" "));
/** ریشهٔ ساده: «هدفون‌ها»، «هدفونی»، «شارژرهای» به همان کلمهٔ پایه می‌رسند */
export const stem = (w: string) => {
  let s = w;
  for (const [suf, min] of [["های", 3], ["ها", 3], ["ترین", 3], ["تری", 3], ["تر", 3], ["ان", 4], ["ات", 4], ["ین", 4], ["ای", 4], ["ی", 4]] as const)
    if (s.length - suf.length >= min && s.endsWith(suf)) { s = s.slice(0, -suf.length); break; }
  return s;
};
const tokensOf = (normalized: string) => [...new Set(normalized.split(" ").filter((t) => t.length > 1 && !STOP.has(t)))];
export const tokens = (s: string) => tokensOf(normalize(s));

/** متنِ یک بار پردازش‌شده؛ برای مقایسه‌های تکراری */
export type Prepared = { n: string; t: Set<string> };
export const prepare = (s: string): Prepared => {
  const n = normalize(s);
  return { n, t: new Set(tokensOf(n)) };
};

/** شباهت دو پرسش (۰ تا ۱) برای پاسخ فوری سؤالات متداول */
export function similarity(x: Prepared, y: Prepared) {
  if (x.n === y.n) return 1;
  if (x.t.size < 2 || y.t.size < 2) return 0;
  let common = 0;
  for (const w of x.t) if (y.t.has(w)) common++;
  return common / (x.t.size + y.t.size - common);
}

const HUMAN = "(پشتیبان|اپراتور|کارشناس|انسان|ادم واقعی)";
const ASK = "(وصل|صحبت|حرف بزن|ارتباط|تماس)";
const WANTS = new RegExp(
  `${ASK}.{0,25}${HUMAN}|${HUMAN}.{0,25}${ASK}|^(پشتیبان|پشتیبانی|اپراتور)$|\\b(human|real person|live agent|operator)\\b`,
);
export const wantsHuman = (text: string) => WANTS.test(normalize(text));
