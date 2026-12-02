import { one, q } from "./db";

export const DEFAULTS = {
  botName: "دستیار هوشمند",
  welcome: "سلام 👋 من دستیار هوشمند فروشگاه هستم. چطور می‌توانم کمکتان کنم؟",
  suggestions: "پیگیری سفارش\nشرایط ارسال\nصحبت با پشتیبانی",
  instructions: "لحن مؤدب، صمیمی و کوتاه داشته باش.",
  theme: "dark" as "dark" | "light" | "auto",
  position: "left" as "left" | "right",
  offsetBottom: 20,
  offsetSide: 20,
  prechat: true,
  prechatIntro: "برای شروع گفتگو، لطفاً اطلاعات زیر را وارد کنید.",
  aiEnabled: true,
  model: "",
  aiBaseUrl: "",
  storeScope: "محصولات این سایت (لوازم جانبی دیجیتال) و مشاورهٔ انتخاب و خرید آن‌ها",
  refusalMessage: "من فقط دربارهٔ محصولات فروشگاه و مشاورهٔ خرید می‌توانم کمک کنم 🙂 چه کالایی مد نظرتان است؟",
  webSearch: false,
  webDailyLimit: 100,
  perChatLimit: 30,
  descriptionSelector: "",
  maxTokens: 1000,
  dailyAiLimit: 1000,
  handoffMessage: "گفتگو به پشتیبانی منتقل شد. همکاران ما به‌زودی همین‌جا پاسخ می‌دهند.",
  offlineMessage: "الان پشتیبان آنلاین نیست. شماره موبایل یا ایمیل خود را بگذارید تا پیگیری کنیم.",
  allowedOrigins: "",
  sitemapUrl: "", // چند نشانی، هر کدام در یک خط
  productPattern: "/product",
};
export type Settings = typeof DEFAULTS;

const g = globalThis as unknown as { __settings?: { at: number; v: Settings } };

/** کش کوتاه‌مدت در هر نمونهٔ سرور تا فشار روی دیتابیس کم شود */
export async function settings(fresh = false): Promise<Settings> {
  if (!fresh && g.__settings && Date.now() - g.__settings.at < 30_000) return g.__settings.v;
  const out: Record<string, unknown> = { ...DEFAULTS };
  // کلیدهای داخلی (با _ شروع می‌شوند) مثل لوگو و کلیدها بارگیری نمی‌شوند
  for (const row of await q<{ key: string; value: string }>("SELECT key,value FROM settings WHERE left(key,1)<>'_'"))
    if (row.key in DEFAULTS) out[row.key] = JSON.parse(row.value);
  g.__settings = { at: Date.now(), v: out as Settings };
  return out as Settings;
}

const put = (key: string, value: string) =>
  q("INSERT INTO settings(key,value) VALUES($1,$2) ON CONFLICT(key) DO UPDATE SET value=excluded.value", [key, value]);

export async function saveSettings(input: Record<string, unknown>) {
  for (const [key, def] of Object.entries(DEFAULTS)) {
    if (key === "aiBaseUrl" || key === "model") continue; // فقط از saveAiConfig
    let v = input[key];
    if (typeof v !== typeof def) continue;
    if (typeof v === "string") v = v.slice(0, 4000);
    if (typeof v === "number") v = Math.max(0, Math.min(Math.round(v) || 0, key === "maxTokens" ? 4000 : key.startsWith("offset") ? 400 : 1_000_000));
    if (key === "theme" && !["dark", "light", "auto"].includes(v as string)) continue;
    if (key === "position" && !["left", "right"].includes(v as string)) continue;
    await put(key, JSON.stringify(v));
  }
  g.__settings = undefined;
}

/* حضور پشتیبان: پنل مدیریت هنگام همگام‌سازی این زمان را تازه می‌کند */
export const markOnline = () => {
  const now = Date.now();
  // حداکثر هر ۲۰ ثانیه یک بار در دیتابیس نوشته می‌شود
  return q(`INSERT INTO settings(key,value) VALUES('_seen',$1)
            ON CONFLICT(key) DO UPDATE SET value=excluded.value WHERE settings.value::double precision < $2`, [String(now), now - 20_000]);
};
export const isOnline = (seen: string | null | undefined) => Date.now() - Number(seen ?? 0) < 90_000;
export const agentsOnline = async () =>
  isOnline((await one<{ value: string }>("SELECT value FROM settings WHERE key='_seen'"))?.value);
