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
export const tokens = (s: string) => [...new Set(normalize(s).split(" ").filter((t) => t.length > 1 && !STOP.has(t)))];

/** شباهت دو پرسش (۰ تا ۱) برای پاسخ فوری سؤالات متداول */
export function similarity(a: string, b: string) {
  if (normalize(a) === normalize(b)) return 1;
  const x = tokens(a), y = tokens(b);
  if (x.length < 2 || y.length < 2) return 0;
  const common = x.filter((t) => y.includes(t)).length;
  return common / (x.length + y.length - common);
}

const HUMAN = "(پشتیبان|اپراتور|کارشناس|انسان|ادم واقعی)";
const ASK = "(وصل|صحبت|حرف بزن|ارتباط|تماس)";
const WANTS = new RegExp(
  `${ASK}.{0,25}${HUMAN}|${HUMAN}.{0,25}${ASK}|^(پشتیبان|پشتیبانی|اپراتور)$|\\b(human|real person|live agent|operator)\\b`,
);
export const wantsHuman = (text: string) => WANTS.test(normalize(text));
