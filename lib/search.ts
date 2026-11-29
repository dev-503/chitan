import { q, type Faq, type Knowledge, type Product } from "./db";
import { similarity, tokens } from "./text";

/** رتبه‌بندی داخل Postgres؛ فقط چند ردیف مرتبط به برنامه برمی‌گردد */
function find<T>(table: "faqs" | "knowledge" | "products", titleCol: string, words: string[], limit: number, extra = "TRUE") {
  const cond = words.map((_, i) => `search LIKE $${i + 1}`).join(" OR ");
  const score = words
    .map((_, i) => `(CASE WHEN search LIKE $${i + 1} THEN 1 ELSE 0 END) + (CASE WHEN lower(${titleCol}) LIKE $${i + 1} THEN 2 ELSE 0 END)`)
    .join(" + ");
  return q<T>(`SELECT * FROM ${table} WHERE (${cond}) AND ${extra} ORDER BY ${score} DESC LIMIT ${limit}`, words.map((w) => `%${w}%`));
}

/** از متن بلند، بخش‌هایی که بیشترین کلمهٔ مشترک را دارند برمی‌دارد */
function excerpt(content: string, words: string[], max = 900) {
  if (content.length <= max) return content;
  const parts = content.match(/[\s\S]{1,300}(?:\s|$)|[\s\S]{1,300}/g) ?? [content];
  const best = parts
    .map((p, i) => ({ p, i, s: words.filter((w) => tokens(p).some((t) => t.includes(w))).length }))
    .sort((a, b) => b.s - a.s || a.i - b.i)
    .slice(0, Math.max(1, Math.floor(max / 300)))
    .sort((a, b) => a.i - b.i);
  return best.map((x) => x.p.trim()).join(" … ");
}

const CURRENCY: Record<string, string> = { IRR: "ریال", IRT: "تومان", TOMAN: "تومان" };

export function productLine(p: Product, words: string[] = [], size = 220) {
  const price = p.price ? `قیمت: ${Number(p.price).toLocaleString("en-US")} ${CURRENCY[p.currency.toUpperCase()] ?? p.currency}` : "قیمت: نامشخص";
  const stock = p.availability === "in" ? "موجود" : p.availability === "out" ? "ناموجود" : "موجودی: نامشخص";
  return `- ${p.name}${p.brand ? ` (${p.brand})` : ""} | ${price} | ${stock} | ${p.url}\n  ${excerpt(p.description, words, size).replace(/\n+/g, " ")}`;
}

/** فقط مرتبط‌ترین داده‌ها به مدل فرستاده می‌شود تا مصرف توکن کم بماند */
export async function retrieve(query: string, budget = 5500): Promise<string> {
  const words = tokens(query).slice(-8);
  if (!words.length) return "";
  const [faqs, docs, products] = await Promise.all([
    find<Faq>("faqs", "question", words, 3, "active"),
    find<Knowledge>("knowledge", "title", words, 3),
    find<Product>("products", "name", words, 6),
  ]);
  const blocks = [
    ...faqs.map((f) => `## ${f.question}\n${f.answer.slice(0, 700)}`),
    // دو محصول اول با توضیح مفصل‌تر؛ بقیه خلاصه
    ...products.map((p, i) => `## محصول سایت\n${productLine(p, words, i < 2 ? 1400 : 220)}`),
    ...docs.map((d) => `## ${d.title}\n${excerpt(d.content, words)}`),
  ];
  let out = "";
  for (const b of blocks) if (out.length + b.length <= budget) out += b + "\n\n";
  return out.trim();
}

/** پاسخ فوری: سؤال متداول بدون هیچ هزینهٔ AI جواب داده می‌شود */
export async function faqAnswer(text: string): Promise<string | null> {
  const list = await q<Faq>("SELECT * FROM faqs WHERE active ORDER BY sort, id LIMIT 300");
  let best: { s: number; a: string } | null = null;
  for (const f of list) {
    const s = similarity(text, f.question);
    if (s >= 0.75 && (!best || s > best.s)) best = { s, a: f.answer };
  }
  return best?.a ?? null;
}
