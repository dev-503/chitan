import { lookup } from "node:dns/promises";
import { BlockList, isIP } from "node:net";
import { gunzipSync } from "node:zlib";
import { one, q } from "./db";
import { settings } from "./settings";
import { normalize } from "./text";

const MAX_BYTES = 4_000_000;
const MAX_URLS = 5000;

/* ───────── دریافت امن (جلوگیری از SSRF) ───────── */

const blocked = new BlockList();
for (const [net, bits] of [["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16],
  ["172.16.0.0", 12], ["192.168.0.0", 16], ["198.18.0.0", 15], ["224.0.0.0", 3]] as const) blocked.addSubnet(net, bits, "ipv4");
for (const [net, bits] of [["::", 127], ["fc00::", 7], ["fe80::", 10], ["ff00::", 8]] as const) blocked.addSubnet(net, bits, "ipv6");

export async function assertPublic(url: URL) {
  if (!["http:", "https:"].includes(url.protocol)) throw new Error("نشانی نامعتبر");
  if (process.env.CRAWLER_ALLOW_PRIVATE === "1") return; // فقط برای تست محلی
  const host = url.hostname.replace(/^\[|\]$/g, "");
  const list = isIP(host) ? [{ address: host, family: isIP(host) }] : await lookup(host, { all: true });
  if (list.some((a) => blocked.check(a.address, a.family === 6 ? "ipv6" : "ipv4"))) throw new Error("نشانی داخلی مجاز نیست");
}

export async function safeFetch(input: string): Promise<{ status: number; text: string }> {
  let url = new URL(input);
  for (let hop = 0; hop < 5; hop++) {
    await assertPublic(url);
    const res = await fetch(url, {
      redirect: "manual", signal: AbortSignal.timeout(10_000),
      headers: { "User-Agent": "GlassChatBot/1.0 (+product sync)", Accept: "text/html,application/xml,text/xml,*/*" },
    });
    const next = res.headers.get("location");
    if (res.status >= 300 && res.status < 400 && next) { url = new URL(next, url); continue; }
    const chunks: Uint8Array[] = [];
    let size = 0;
    if (res.body) for await (const c of res.body as unknown as AsyncIterable<Uint8Array>) {
      if ((size += c.length) > MAX_BYTES) throw new Error("حجم صفحه زیاد است");
      chunks.push(c);
    }
    let buf: Buffer = Buffer.concat(chunks);
    if (buf[0] === 0x1f && buf[1] === 0x8b) buf = gunzipSync(buf, { maxOutputLength: 20_000_000 });
    return { status: res.status, text: buf.toString("utf8") };
  }
  throw new Error("تغییر مسیر بیش از حد");
}

/* ───────── تجزیه ───────── */

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", zwnj: "‌" };
export const decode = (s: string) =>
  s.replace(/&(#x[\da-f]+|#\d+|\w+);/gi, (m, e: string) => {
    if (e[0] !== "#") return ENTITIES[e.toLowerCase()] ?? m;
    const n = e[1].toLowerCase() === "x" ? parseInt(e.slice(2), 16) : Number(e.slice(1));
    return n <= 0x10ffff ? String.fromCodePoint(n) : m;
  });

export function parseSitemap(xml: string) {
  const locs = [...xml.matchAll(/<loc>\s*(?:<!\[CDATA\[)?\s*([\s\S]*?)\s*(?:\]\]>)?\s*<\/loc>/gi)].map((m) => decode(m[1]));
  const mods = new Map<string, string>();
  for (const [block] of /<lastmod/i.test(xml) ? xml.matchAll(/<url[\s>][\s\S]*?<\/url>/gi) : []) {
    const loc = /<loc>\s*(?:<!\[CDATA\[)?\s*([\s\S]*?)\s*(?:\]\]>)?\s*<\/loc>/i.exec(block)?.[1];
    const mod = /<lastmod>\s*([^<]{4,40}?)\s*<\/lastmod>/i.exec(block)?.[1];
    if (loc && mod) mods.set(decode(loc), mod);
  }
  return { index: /<sitemapindex[\s>]/i.test(xml), locs, mods };
}

const clean = (v: unknown, max: number) =>
  typeof v === "string" || typeof v === "number"
    ? decode(decode(String(v)).replace(/<[^>]*>/g, " ")).replace(/\s+/g, " ").trim().slice(0, max)
    : "";

type Node = Record<string, any>;
function findProduct(v: unknown, depth = 0): Node | null {
  if (!v || typeof v !== "object" || depth > 6) return null;
  if (!Array.isArray(v) && [(v as Node)["@type"]].flat().some((t) => t === "Product" || t === "ProductGroup")) return v as Node;
  // فقط شاخه‌های اصلی؛ محصولاتِ «مشابه» انتخاب نشوند
  const kids = Array.isArray(v) ? v : [(v as Node)["@graph"], (v as Node).mainEntity];
  for (const k of kids) { const found = findProduct(k, depth + 1); if (found) return found; }
  return null;
}

const attrPattern = (n: string) => new RegExp(`\\s${n}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, "i");
const META = { property: attrPattern("property"), name: attrPattern("name"), content: attrPattern("content") };

function meta(html: string) {
  const out: Record<string, string> = {};
  for (const [tag] of html.matchAll(/<meta\s[^>]*>/gi)) {
    const attr = (n: keyof typeof META) => { const m = META[n].exec(tag); return m ? m[1] ?? m[2] : undefined; };
    const key = attr("property") || attr("name"), val = attr("content");
    if (key && val) out[key.toLowerCase()] ??= decode(val);
  }
  return out;
}

const price = (v: unknown) => {
  const n = Number(normalizeDigits(String(v ?? "")).replace(/[^\d.]/g, ""));
  return Number.isFinite(n) && n > 0 ? String(n) : "";
};
const normalizeDigits = (s: string) => s.replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0));
const stock = (v: unknown) => {
  const s = String(v ?? "").toLowerCase().replace(/[\s_-]/g, "");
  return /outofstock|soldout|discontinued|^oos$/.test(s) ? "out" : /instock|limitedavailability|onlineonly|^available/.test(s) ? "in" : "";
};

const MAX_DESCRIPTION = 12_000;
const DESCRIPTION_SELECTORS = ["#tab-description", ".woocommerce-Tabs-panel--description", "[itemprop=description]",
  "#product-description", ".product-description", "#description", ".product-content", ".woocommerce-product-details__short-description"];
const SPEC_SELECTORS = [".woocommerce-product-attributes", "#product-specs", ".product-specs", ".specifications"];

/** محتوای اولین عنصر مطابق انتخابگر ساده (#id یا .class یا [attr=value]) با رعایت تگ‌های تودرتو */
export function elementHtml(html: string, selector: string): string {
  const m = /^(?:#([\w-]+)|\.([\w-]+)|\[([\w-]+)=["']?([\w-]+)["']?\])$/.exec(selector.trim());
  if (!m) return "";
  const [, id, cls, attr, value] = m;
  // اگر نام اصلاً در صفحه نیست، پیمایش همهٔ تگ‌ها لازم نیست
  if (!html.includes(id ?? cls ?? value)) return "";
  const test = id ? new RegExp(`\\sid\\s*=\\s*["']${id}["']`, "i")
    : cls ? new RegExp(`\\sclass\\s*=\\s*["'](?:[^"']*\\s)?${cls}(?:\\s[^"']*)?["']`, "i")
    : new RegExp(`\\s${attr}\\s*=\\s*["']${value}["']`, "i");
  for (const open of html.matchAll(/<([a-z][\w-]*)(?=\s)[^<>]*>/gi)) {
    if (!test.test(open[0]) || /^(meta|link|input|img|a|li)$/i.test(open[1])) continue;
    const tags = new RegExp(`<(/?)${open[1]}(?=[\\s/>])[^<>]*>`, "gi");
    tags.lastIndex = open.index! + open[0].length;
    let depth = 1;
    for (let t = tags.exec(html); t; t = tags.exec(html))
      if (!(depth += t[1] ? -1 : 1)) return html.slice(open.index! + open[0].length, t.index);
    return "";
  }
  return "";
}

/** HTML به متن خوانا؛ سطرهای فهرست و جدول حفظ می‌شوند */
export const htmlToText = (html: string) =>
  decode(html
    .replace(/<(script|style|noscript|template|svg|form|button)\b[\s\S]*?<\/\1>/gi, " ")
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/\s+/g, " ")
    .replace(/<\/(th|td)>/gi, ": ")
    .replace(/<(br|\/p|\/div|\/li|\/tr|\/h[1-6]|\/section)\b[^>]*>/gi, "\n")
    .replace(/<[^>]*>/g, " "))
    .split("\n").map((l) => l.replace(/\s+/g, " ").replace(/(\s*:)+\s*$/, "").trim()).filter(Boolean).join("\n");

/** کامل‌ترین توضیح موجود + جدول مشخصات */
function fullDescription(html: string, p: Node | null, m: Record<string, string>, custom: string) {
  const pick = (selectors: string[]) => {
    for (const s of selectors) { const t = htmlToText(elementHtml(html, s)); if (t) return t; }
    return "";
  };
  const structured = htmlToText(decode(String(p?.description ?? "")));
  const fromPage = pick(custom.split(",").map((x) => x.trim()).filter(Boolean)) ||
    DESCRIPTION_SELECTORS.map((s) => pick([s])).reduce((a, b) => (b.length > a.length ? b : a), "");
  const main = fromPage.length > structured.length ? fromPage : structured || clean(m["og:description"] ?? m["description"], 700);
  const props = [p?.additionalProperty ?? []].flat()
    .map((x: Node) => (x?.name && x.value != null ? `${clean(x.name, 80)}: ${clean(x.value, 200)}` : "")).filter(Boolean).join("\n");
  const specs = props || pick(SPEC_SELECTORS);
  return [specs && `مشخصات:\n${specs.slice(0, 4000)}`, main].filter(Boolean).join("\n").slice(0, MAX_DESCRIPTION);
}

/** استخراج محصول از داده‌های ساختاریافته (JSON-LD) یا متاتگ‌های Open Graph */
export function extractProduct(html: string, selector = "") {
  const m = meta(html);
  let p: Node | null = null;
  for (const s of html.matchAll(/<script[^>]*type\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    try { p = findProduct(JSON.parse(s[1].trim())); } catch { /* JSON خراب */ }
    if (p) break;
  }
  const isMeta = m["og:type"]?.startsWith("product") || m["product:price:amount"] || m["product_price"];
  if (!p && !isMeta) return null;
  const offers: Node[] = [p?.offers ?? p?.hasVariant?.[0]?.offers].flat().filter(Boolean);
  const offer: Node = offers.find((o) => stock(o.availability) === "in") ?? offers[0] ?? {};
  const spec: Node = [offer.priceSpecification].flat()[0] ?? {};
  const name = clean(p?.name ?? m["og:title"], 250);
  if (!name) return null;
  return {
    name,
    description: fullDescription(html, p, m, selector),
    price: price(offer.price ?? offer.lowPrice ?? spec.price ?? m["product:price:amount"] ?? m["product_price"]),
    currency: clean(offer.priceCurrency ?? spec.priceCurrency ?? m["product:price:currency"], 10),
    availability: stock(offer.availability ?? m["product:availability"] ?? m["og:availability"] ?? m["availability"]),
    sku: clean(p?.sku ?? p?.mpn, 80),
    brand: clean(typeof p?.brand === "object" ? [p.brand].flat()[0]?.name : p?.brand, 80),
  };
}

/* ───────── صفحه‌های سایت برای پایگاه دانش ───────── */

const between = (html: string, tag: string) => {
  const start = new RegExp(`<${tag}[\\s>]`, "i").exec(html);
  if (!start) return "";
  const end = html.toLowerCase().lastIndexOf(`</${tag}>`);
  return end > start.index ? html.slice(start.index, end) : "";
};

/** عنوان و متن اصلی یک صفحه (بدون منو، پاورقی و فرم) */
export function extractPage(html: string, selector = "") {
  const m = meta(html);
  const title = clean(/<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1] ?? m["og:title"] ?? "", 200) || clean(m["og:title"], 200);
  const body = (selector && elementHtml(html, selector)) || between(html, "main") || between(html, "article") || between(html, "body") || html;
  const text = htmlToText(body
    .replace(/<(nav|header|footer|aside|select|iframe)\b[\s\S]*?<\/\1>/gi, " "))
    .slice(0, 20_000);
  return { title: title.replace(/\s*[|\-–—]\s*[^|\-–—]{2,40}$/, "") || title, text };
}

export async function fetchPage(url: string, selector = "") {
  const u = new URL(url);
  if (!/^https?:$/.test(u.protocol)) throw new Error("نشانی نامعتبر");
  const res = await safeFetch(u.href);
  if (res.status !== 200) throw new Error(`HTTP ${res.status}`);
  const page = extractPage(res.text, selector);
  if (page.text.length < 40) throw new Error("متنی در صفحه پیدا نشد");
  return { ...page, url: u.href };
}

/** افزودن یا به‌روزرسانی مطلب پایگاه دانش از نشانی یک صفحه */
export async function savePage(url: string, selector = "") {
  const p = await fetchPage(url, selector);
  const title = p.title || new URL(p.url).pathname;
  const search = normalize(`${title} ${p.text}`);
  const row = await one<{ id: number }>("SELECT id FROM knowledge WHERE source_url=$1", [p.url]);
  if (row) await q("UPDATE knowledge SET title=$2, content=$3, search=$4, fetched_at=$5 WHERE id=$1", [row.id, title, p.text, search, Date.now()]);
  else await q("INSERT INTO knowledge(title,content,search,source_url,fetched_at) VALUES($1,$2,$3,$4,$5)", [title, p.text, search, p.url, Date.now()]);
  return { url: p.url, title, chars: p.text.length, updated: !!row };
}

/** مطلب‌هایی که از صفحه ساخته شده‌اند و بیش از ۳ روز از خواندنشان گذشته */
export async function refreshPages(limit = 4) {
  const stale = await q<{ source_url: string }>(
    "SELECT source_url FROM knowledge WHERE source_url<>'' AND fetched_at<$1 ORDER BY fetched_at LIMIT $2", [Date.now() - 3 * DAY, limit]);
  for (const r of stale) await savePage(r.source_url).catch(async (e) => {
    console.error("[page]", r.source_url, (e as Error).message);
    await q("UPDATE knowledge SET fetched_at=$2 WHERE source_url=$1", [r.source_url, Date.now() - 2 * DAY]); // فردا دوباره
  });
}

/* ───────── همگام‌سازی مرحله‌ای (سازگار با محدودیت زمان Vercel) ───────── */

const host = (u: string) => new URL(u).hostname.replace(/^www\./, "");

const DAY = 86_400_000;

/** force: همه دوباره خوانده شوند؛ وگرنه فقط صفحه‌های تازه، تغییرکرده، ناموفق یا قدیمی */
export const sitemapList = (value: string) => [...new Set(value.split(/[\s,]+/).filter((u) => /^https?:\/\//i.test(u)))].slice(0, 20);

export async function discover(force = false) {
  const s = await settings(true);
  const roots = sitemapList(s.sitemapUrl);
  if (!roots.length) throw new Error("نشانی سایت‌مپ را وارد کنید");
  // سایت‌مپ‌ها می‌توانند از چند دامنه یا زیردامنه باشند؛ هر صفحه باید هم‌دامنهٔ یکی از آن‌ها باشد
  const sites = new Set(roots.map(host));
  const patterns = s.productPattern.split(/[,\n]/).map((x) => x.trim()).filter(Boolean);
  const queue = [...roots], seen = new Set<string>(), pages = new Map<string, string>();
  const deadline = Date.now() + 40_000;
  let complete = true;
  const failed: string[] = [];
  while (queue.length) {
    if (seen.size >= 80 || pages.size >= MAX_URLS || Date.now() > deadline) { complete = false; break; }
    const url = queue.shift()!;
    if (seen.has(url)) continue;
    seen.add(url);
    try {
      const res = await safeFetch(url);
      if (res.status !== 200) throw new Error(`HTTP ${res.status}`);
      const { index, locs, mods } = parseSitemap(res.text);
      for (const loc of locs) {
        let u: URL;
        try { u = new URL(loc); } catch { continue; }
        if (!sites.has(host(u.href))) continue;
        if (index) queue[/product/i.test(u.href) ? "unshift" : "push"](u.href);
        else {
          let readable = u.href;
          try { readable = decodeURI(u.href); } catch { /* کدگذاری ناقص */ }
          if (pages.size < MAX_URLS && (!patterns.length || patterns.some((p) => readable.includes(p) || u.href.includes(p)))) pages.set(u.href, mods.get(loc) ?? "");
          else if (pages.size >= MAX_URLS) complete = false;
        }
      }
    } catch (e) {
      if (roots.includes(url)) failed.push(`${url} (${(e as Error).message})`);
      complete = false;
    }
  }
  if (failed.length) complete = false; // سایت‌مپ ناموفق باشد، صفحه‌هایش حذف نشوند
  if (!pages.size) throw new Error(failed.length ? `خواندن سایت‌مپ ناموفق بود: ${failed[0]}` : "هیچ صفحه‌ای مطابق الگو در سایت‌مپ پیدا نشد");
  const list = [...pages], now = Date.now();
  for (let i = 0; i < list.length; i += 400) {
    const part = list.slice(i, i + 400), n = part.length * 2;
    await q(
      `INSERT INTO crawl_pages(url,lastmod) VALUES ${part.map((_, j) => `($${j * 2 + 1},$${j * 2 + 2})`).join(",")}
       ON CONFLICT(url) DO UPDATE SET lastmod=excluded.lastmod, status = CASE WHEN
           $${n + 1}::boolean OR crawl_pages.status='error'
           OR (excluded.lastmod<>'' AND excluded.lastmod<>crawl_pages.lastmod)
           OR crawl_pages.fetched_at < CASE WHEN crawl_pages.status='skip' THEN $${n + 2}::double precision
                WHEN excluded.lastmod<>'' THEN $${n + 3}::double precision ELSE $${n + 4}::double precision END
         THEN 'pending' ELSE crawl_pages.status END`,
      [...part.flat(), force, now - 7 * DAY, now - 3 * DAY, now - 20 * 3_600_000]);
  }
  // حذف صفحه‌هایی که دیگر در سایت‌مپ نیستند؛ فقط وقتی فهرست کامل خوانده شده
  if (complete) {
    const old = (await q<{ url: string }>("SELECT url FROM crawl_pages")).filter((r) => !pages.has(r.url));
    for (let i = 0; i < old.length; i += 400) {
      const urls = old.slice(i, i + 400).map((r) => r.url), marks = urls.map((_, j) => `$${j + 1}`).join(",");
      await q(`DELETE FROM crawl_pages WHERE url IN (${marks})`, urls);
      await q(`DELETE FROM products WHERE url IN (${marks})`, urls);
    }
  }
  return { found: pages.size, complete, sitemaps: roots.length, failed };
}

async function processPage(url: string) {
  const mark = (status: string, note = "") =>
    q("UPDATE crawl_pages SET status=$2, note=$3, fetched_at=$4 WHERE url=$1", [url, status, note.slice(0, 200), Date.now()]);
  try {
    const res = await safeFetch(url);
    if (res.status === 404 || res.status === 410) await q("DELETE FROM products WHERE url=$1", [url]);
    if (res.status !== 200) return await mark("error", `HTTP ${res.status}`);
    const p = extractProduct(res.text, (await settings()).descriptionSelector);
    if (!p) {
      await q("DELETE FROM products WHERE url=$1", [url]);
      return await mark("skip", "دادهٔ محصول در HTML پیدا نشد");
    }
    const search = normalize(`${p.name} ${p.brand} ${p.sku} ${p.description}`);
    await q(
      `INSERT INTO products(url,name,description,price,currency,availability,sku,brand,search,updated_at)
       VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
       ON CONFLICT(url) DO UPDATE SET name=excluded.name, description=excluded.description, price=excluded.price,
         currency=excluded.currency, availability=excluded.availability, sku=excluded.sku, brand=excluded.brand,
         search=excluded.search, updated_at=excluded.updated_at
       WHERE (products.name, products.description, products.price, products.currency, products.availability, products.sku, products.brand)
         IS DISTINCT FROM (excluded.name, excluded.description, excluded.price, excluded.currency, excluded.availability, excluded.sku, excluded.brand)`,
      [url, p.name, p.description, p.price, p.currency, p.availability, p.sku, p.brand, search, Date.now()]);
    await mark("ok");
  } catch (e) {
    await mark("error", (e as Error).message);
  }
}

export async function syncStatus() {
  const out = { pending: 0, ok: 0, skip: 0, error: 0, products: 0 };
  for (const r of await q<{ status: "pending" | "ok" | "skip" | "error"; n: number }>(
    "SELECT status, COUNT(*)::int AS n FROM crawl_pages GROUP BY status")) out[r.status] = r.n;
  out.products = (await one<{ n: number }>("SELECT COUNT(*)::int AS n FROM products"))!.n;
  return out;
}

/** یک دستهٔ کوچک از صف را پردازش می‌کند */
export async function processBatch(size = 6) {
  const rows = await q<{ url: string }>(
    `UPDATE crawl_pages SET fetched_at=$1 WHERE url IN
       (SELECT url FROM crawl_pages WHERE status='pending' ORDER BY fetched_at LIMIT ${Math.floor(size)} FOR UPDATE SKIP LOCKED)
     RETURNING url`, [Date.now()]);
  for (let i = 0; i < rows.length; i += 3) await Promise.all(rows.slice(i, i + 3).map((r) => processPage(r.url)));
  return rows.length;
}

export async function cronSync() {
  const deadline = Date.now() + 40_000;
  await refreshPages().catch((e) => console.error("[pages]", (e as Error).message));
  if (!sitemapList((await settings(true)).sitemapUrl).length) return { skipped: true };
  if (!(await syncStatus()).pending) await discover();
  while (Date.now() < deadline && (await processBatch(6))) { /* تا پایان زمان */ }
  return syncStatus();
}
