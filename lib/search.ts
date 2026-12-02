import { q, type Faq, type Knowledge, type Product } from "./db";
import { normalize, prepare, similarity, stem, tokens, type Prepared } from "./text";

/** رتبه‌بندی داخل Postgres؛ فقط چند ردیف مرتبط به برنامه برمی‌گردد */
function find<T>(table: "faqs" | "knowledge" | "products", columns: string, titleCol: string, words: string[], limit: number, extra = "TRUE") {
  const cond = words.map((_, i) => `search LIKE $${i + 1}`).join(" OR ");
  const score = words
    .map((_, i) => `(CASE WHEN search LIKE $${i + 1} THEN 1 ELSE 0 END) + (CASE WHEN lower(${titleCol}) LIKE $${i + 1} THEN 2 ELSE 0 END)`)
    .join(" + ");
  return q<T>(`SELECT ${columns} FROM ${table} WHERE (${cond}) AND ${extra} ORDER BY ${score} DESC LIMIT ${limit}`, words.map((w) => `%${w}%`));
}

/** از متن بلند، بخش‌هایی که بیشترین کلمهٔ مشترک را دارند برمی‌دارد */
function excerpt(content: string, words: string[], max = 900) {
  if (content.length <= max) return content;
  const parts = content.match(/[\s\S]{1,300}(?:\s|$)|[\s\S]{1,300}/g) ?? [content];
  const best = parts
    .map((p, i) => {
      const text = normalize(p); // هر بخش فقط یک بار پردازش می‌شود
      return { p, i, s: words.filter((w) => text.includes(w)).length };
    })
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

export type Retrieved = { text: string; hits: number; product: string };

/** فقط مرتبط‌ترین داده‌ها به مدل فرستاده می‌شود تا مصرف توکن کم بماند */
export async function retrieve(query: string, budget = 5500): Promise<Retrieved> {
  // هر کلمه با ریشه‌اش هم جستجو می‌شود تا «هدفون‌ها» هم «هدفون» را پیدا کند
  const words = [...new Set(tokens(query).slice(-8).map(stem))];
  if (!words.length) return { text: "", hits: 0, product: "" };
  const [faqs, docs, products] = await Promise.all([
    find<Faq>("faqs", "question,answer", "question", words, 3, "active"),
    find<Knowledge>("knowledge", "title,content", "title", words, 3),
    find<Product>("products", "url,name,description,price,currency,availability,brand", "name", words, 6),
  ]);
  const hits = faqs.length + docs.length + products.length;
  const blocks = [
    ...faqs.map((f) => `## ${f.question}\n${f.answer.slice(0, 700)}`),
    // دو محصول اول با توضیح مفصل‌تر؛ بقیه خلاصه
    ...products.map((p, i) => `## محصول سایت\n${productLine(p, words, i < 2 ? 1400 : 220)}`),
    ...docs.map((d) => `## ${d.title}\n${excerpt(d.content, words)}`),
  ];
  // چیزی پیدا نشد: نمونه‌ای از محصولات را بدهیم تا مدل بپرسد یا پیشنهاد دهد، نه اینکه به کارشناس برود
  if (!hits) {
    const sample = await q<Product>("SELECT name,brand,price,currency,availability,url,'' AS description FROM products ORDER BY updated_at DESC LIMIT 8");
    if (sample.length) blocks.push(`## نمونه‌ای از محصولات فروشگاه (مورد دقیقاً مرتبطی پیدا نشد)\n${sample.map((p) => productLine(p, [], 0)).join("\n")}`);
  }
  let out = "";
  for (const b of blocks) if (out.length + b.length <= budget) out += b + "\n\n";
  return { text: out.trim(), hits, product: products[0]?.name ?? "" };
}

type Ready = { answer: string; question: Prepared };
const g = globalThis as unknown as { __faqs?: { at: number; list: Ready[] } };
export const clearFaqCache = () => { g.__faqs = undefined; };

/** پاسخ فوری: سؤال متداول بدون هیچ هزینهٔ AI جواب داده می‌شود */
export async function faqAnswer(text: string): Promise<string | null> {
  if (!g.__faqs || Date.now() - g.__faqs.at > 30_000) {
    // اگر به مطلبی از پایگاه دانش وصل باشد، همان متن (با پیوند صفحهٔ منبع) فرستاده می‌شود
    const rows = await q<{ question: string; answer: string; content: string | null; source_url: string | null }>(
      `SELECT f.question, f.answer, k.content, k.source_url FROM faqs f LEFT JOIN knowledge k ON k.id=f.knowledge_id
       WHERE f.active ORDER BY f.sort, f.id LIMIT 300`);
    g.__faqs = {
      at: Date.now(),
      list: rows.map((f) => ({
        answer: f.content ? [f.content.slice(0, 5000), f.source_url].filter(Boolean).join("\n\n") : f.answer,
        question: prepare(f.question),
      })),
    };
  }
  const asked = prepare(text);
  let best: { s: number; a: string } | null = null;
  for (const f of g.__faqs.list) {
    const s = similarity(asked, f.question);
    if (s >= 0.75 && (!best || s > best.s)) best = { s, a: f.answer };
  }
  return best?.a ?? null;
}
