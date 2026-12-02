"use client";
import { useEffect, useRef, useState } from "react";
import { api, fa, Icon, useLoad, when } from "./ui";
import type { Product } from "../lib/db";
import type { Settings } from "../lib/settings";

type Sync = { pending: number; ok: number; skip: number; error: number; products: number };
type Data = { list: Product[]; more: boolean; sync: Sync; errors: { url: string; note: string }[] };

export default function Products() {
  const [search, setSearch] = useState("");
  const [term, setTerm] = useState("");
  const [page, setPage] = useState(0);
  const { data, error, reload } = useLoad<Data>(`products?q=${encodeURIComponent(term)}&page=${page}`);
  const config = useLoad<{ settings: Settings; cron: boolean }>("settings");
  const [form, setForm] = useState<{ sitemapUrl: string; productPattern: string; descriptionSelector: string }>();
  const [progress, setProgress] = useState<Sync>();
  const [running, setRunning] = useState(false);
  const [msg, setMsg] = useState("");
  const stop = useRef(false);

  useEffect(() => { if (config.data && !form) setForm(config.data.settings); }, [config.data, form]);
  useEffect(() => { const t = setTimeout(() => { setTerm(search); setPage(0); }, 350); return () => clearTimeout(t); }, [search]);
  useEffect(() => () => { stop.current = true; }, []);

  async function sync(fresh: boolean) {
    if (!form) return;
    stop.current = false; setRunning(true); setMsg("");
    try {
      await api("settings", { sitemapUrl: form.sitemapUrl.split(/[\s,]+/).filter(Boolean).join("\n"), productPattern: form.productPattern.trim(), descriptionSelector: form.descriptionSelector.trim() });
      if (fresh) {
        setMsg("در حال خواندن سایت‌مپ…");
        const d = await api<{ found: number; sitemaps: number; failed: string[]; sync: Sync }>("sync/discover", {});
        setProgress(d.sync); setMsg(`${fa(d.found)} صفحه از ${fa(d.sitemaps)} سایت‌مپ پیدا شد.${d.failed.length ? ` ⚠ ناموفق: ${d.failed.join("، ")}` : ""}`);
      }
      // هر دسته یک درخواست کوتاه است تا از سقف زمان سرور بیشتر نشود
      while (!stop.current) {
        const d = await api<{ processed: number; sync: Sync }>("sync/batch", {});
        setProgress(d.sync);
        if (!d.processed) { setMsg("همگام‌سازی کامل شد ✓"); break; }
      }
    } catch (e) { setMsg((e as Error).message); }
    setRunning(false); reload();
  }

  const s = progress ?? data?.sync;
  const total = s ? s.pending + s.ok + s.skip + s.error : 0;
  return (
    <div className="page">
      <form className="glass panel pad form" onSubmit={(e) => { e.preventDefault(); sync(true); }}>
        <h2>خواندن محصولات از سایت‌مپ</h2>
        <p className="muted">
          نام، قیمت، موجودی و توضیح از دادهٔ ساختاریافتهٔ هر صفحه (JSON-LD یا Open Graph) خوانده می‌شود.
          {config.data && (config.data.cron ? " به‌روزرسانی خودکار روزانه فعال است." : " برای به‌روزرسانی خودکار، CRON_SECRET را تنظیم کنید.")}
        </p>
        <div className="grid2">
          <label>نشانی سایت‌مپ‌ها (هر خط یکی؛ اگر سایت چند سایت‌مپ محصول دارد همه را بگذارید)<textarea className="field" dir="ltr" rows={3} required placeholder={"https://example.com/product-sitemap1.xml\nhttps://example.com/product-sitemap2.xml"}
            value={form?.sitemapUrl ?? ""} onChange={(e) => setForm({ ...form!, sitemapUrl: e.target.value })} /></label>
          <label>بخشی از نشانی صفحهٔ محصول (خالی = همه)<input className="field" dir="ltr" placeholder="/product"
            value={form?.productPattern ?? ""} onChange={(e) => setForm({ ...form!, productPattern: e.target.value })} /></label>
        </div>
        <label>انتخابگر متن توضیحات (اختیاری؛ مثل <bdi dir="ltr">.product-body</bdi> یا <bdi dir="ltr">#description</bdi>)<input className="field" dir="ltr" placeholder="تشخیص خودکار"
          value={form?.descriptionSelector ?? ""} onChange={(e) => setForm({ ...form!, descriptionSelector: e.target.value })} /></label>
        <div className="actions">
          <button className="btn primary" disabled={running || !form}><Icon name="sync" />{running ? "در حال همگام‌سازی…" : "خواندن و به‌روزرسانی"}</button>
          {running && <button type="button" className="btn" onClick={() => (stop.current = true)}>توقف</button>}
          {!running && !!s?.pending && <button type="button" className="btn" onClick={() => sync(false)}>ادامهٔ صف ({fa(s.pending)})</button>}
          <span className="muted" role="status">{msg}</span>
        </div>
        {s && total > 0 && (
          <>
            <progress value={total - s.pending} max={total} aria-label="پیشرفت" />
            <div className="muted">محصول: {fa(s.products)} · در صف: {fa(s.pending)} · بدون دادهٔ محصول: {fa(s.skip)} · خطا: {fa(s.error)}</div>
          </>
        )}
        {!!data?.errors.length && (
          <details>
            <summary>آخرین صفحه‌های ناموفق</summary>
            {data.errors.map((e) => <div key={e.url} className="muted" dir="ltr">{e.url} — <bdi>{e.note}</bdi></div>)}
          </details>
        )}
      </form>
      <div className="glass panel pad">
        <input className="field" placeholder="جستجو در محصولات…" aria-label="جستجو" value={search} onChange={(e) => setSearch(e.target.value)} />
        {error && <div className="error">{error}</div>}
        {data?.list.length === 0 && <div className="empty">محصولی ثبت نشده است.</div>}
        {data?.list.map((p) => (
          <div key={p.url} className="item">
          <a className="product" href={/^https?:/.test(p.url) ? p.url : undefined} target="_blank" rel="noopener noreferrer">
            <span className="grow"><b>{p.name}</b><small>{p.brand ? `${p.brand} · ` : ""}آخرین تغییر {when(p.updated_at)}</small></span>
            <span>{p.price ? `${Number(p.price).toLocaleString("fa-IR")} ${({ IRR: "ریال", IRT: "تومان" } as Record<string, string>)[p.currency] ?? p.currency}` : "—"}</span>
            <span className={`tag ${p.availability === "in" ? "human" : ""}`}>{p.availability === "in" ? "موجود" : p.availability === "out" ? "ناموجود" : "نامشخص"}</span>
          </a>
            {p.description && <details><summary>متن توضیحات</summary><div className="desc">{p.description}</div></details>}
          </div>
        ))}
        {(page > 0 || data?.more) && (
          <div className="actions">
            <button className="btn" disabled={!page} onClick={() => setPage(page - 1)}>قبلی</button>
            <span className="muted">صفحهٔ {fa(page + 1)}</span>
            <button className="btn" disabled={!data?.more} onClick={() => setPage(page + 1)}>بعدی</button>
          </div>
        )}
      </div>
    </div>
  );
}
