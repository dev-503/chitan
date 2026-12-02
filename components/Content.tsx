"use client";
import { useState } from "react";
import { api, fa, Icon, useLoad } from "./ui";
import type { Faq, Knowledge as Doc } from "../lib/db";

type Row = Record<string, any> & { id?: number };

/** فهرست و ویرایشگر مشترک برای سؤالات متداول و دانش */
function Editor<T extends Row>({ path, title, hint, empty, blank, heading, body, fields, tools, extra }: {
  path: string; title: string; hint: string; empty: string; blank: T;
  heading: (r: T) => string; body: (r: T) => string;
  fields: (draft: T, set: (patch: Partial<T>) => void) => React.ReactNode;
  tools?: (reload: () => void) => React.ReactNode;
  extra?: (r: T, reload: () => void) => React.ReactNode;
}) {
  const { data, error, reload } = useLoad<{ list: T[] }>(path);
  const [draft, setDraft] = useState<T>(blank);
  const [msg, setMsg] = useState("");
  async function save(e: React.FormEvent) {
    e.preventDefault();
    try {
      await api(draft.id ? `${path}/${draft.id}` : path, draft);
      setDraft(blank); setMsg("ذخیره شد ✓"); reload();
    } catch (err) { setMsg((err as Error).message); }
  }
  return (
    <div className="page split">
      <div className="stack">
      {tools?.(reload)}
      <form className="glass panel pad form" onSubmit={save}>
        <h2>{draft.id ? "ویرایش" : title}</h2>
        <p className="muted">{hint}</p>
        {fields(draft, (patch) => { setDraft((d) => ({ ...d, ...patch })); setMsg(""); })}
        <div className="actions">
          <button className="btn primary">{draft.id ? "ذخیرهٔ تغییرات" : "افزودن"}</button>
          {draft.id && <button type="button" className="btn" onClick={() => setDraft(blank)}>انصراف</button>}
          <span className="muted" role="status">{msg}</span>
        </div>
      </form>
      </div>
      <section className="cards">
        {error && <div className="error">{error}</div>}
        {data?.list.length === 0 && <div className="glass panel empty">{empty}</div>}
        {data?.list.map((r) => (
          <article key={r.id} className={`glass panel pad ${r.active === false ? "off" : ""}`}>
            <div className="line">
              <b className="grow">{heading(r)}</b>
              {extra?.(r, reload)}
              <button className="btn" onClick={() => { setDraft(r); scrollTo({ top: 0, behavior: "smooth" }); }}>ویرایش</button>
              <button className="btn icon" aria-label="حذف" onClick={async () => {
                if (!confirm("حذف شود؟")) return;
                await api(`${path}/${r.id}`, {}, "DELETE");
                if (draft.id === r.id) setDraft(blank);
                reload();
              }}><Icon name="trash" /></button>
            </div>
            <p className="muted clamp">{body(r)}</p>
          </article>
        ))}
      </section>
    </div>
  );
}

export function Faqs() {
  const kb = useLoad<{ list: Doc[] }>("knowledge");
  return (
    <Editor<Row & Omit<Faq, "id">>
      path="faqs" title="سؤال متداول تازه" empty="اولین سؤال متداول را اضافه کنید."
      hint="۶ سؤال اولِ فعال در ویجت نمایش داده می‌شوند. پاسخ این سؤال‌ها فوری و بدون هزینهٔ هوش مصنوعی است. در پاسخ می‌توانید لینک بگذارید (نشانی کامل یا [عنوان](نشانی))."
      blank={{ question: "", answer: "", sort: 0, active: true, knowledge_id: null }}
      heading={(r) => r.question}
      body={(r) => (r.knowledge_id ? `📄 ${kb.data?.list.find((k) => k.id === r.knowledge_id)?.title ?? "مطلب پایگاه دانش"}${r.answer ? ` — ${r.answer}` : ""}` : r.answer)}
      fields={(d, set) => (
        <>
          <label>پرسش<input className="field" value={d.question} maxLength={300} required onChange={(e) => set({ question: e.target.value })} /></label>
          <label>ارسال متن یک مطلب پایگاه دانش (اختیاری)
            <select className="field" value={d.knowledge_id ?? ""} onChange={(e) => set({ knowledge_id: e.target.value ? Number(e.target.value) : null })}>
              <option value="">— متن دلخواه خودم —</option>
              {kb.data?.list.map((k) => <option key={k.id} value={k.id}>{k.title}</option>)}
            </select>
          </label>
          <label>{d.knowledge_id ? "یادداشت (فقط برای خودتان؛ متن مطلب فرستاده می‌شود)" : "پاسخ"}
            <textarea className="field" rows={d.knowledge_id ? 2 : 6} value={d.answer} maxLength={4000} required={!d.knowledge_id} onChange={(e) => set({ answer: e.target.value })} /></label>
          <label>ترتیب نمایش (عدد کوچک‌تر بالاتر)<input className="field" type="number" value={d.sort} onChange={(e) => set({ sort: Number(e.target.value) })} /></label>
          <label className="check"><input type="checkbox" checked={d.active} onChange={(e) => set({ active: e.target.checked })} />فعال</label>
        </>
      )}
    />
  );
}

/** تیتر اول فایل، وگرنه نام فایل. با گزینهٔ «تقسیم»، هر تیتر ## یک مطلب جدا می‌شود */
function parseMarkdown(name: string, text: string, split: boolean) {
  const base = name.replace(/\.[^.]+$/, "");
  const clean = text.replace(/^\uFEFF/, "").replace(/^---\n[\s\S]*?\n---\n/, "").trim();
  const h1 = /^#\s+(.+)$/m.exec(clean)?.[1].trim();
  if (!split) return [{ title: h1 || base, content: clean }];
  const out: { title: string; content: string }[] = [];
  let title = h1 || base, buf: string[] = [];
  const flush = () => { const c = buf.join("\n").trim(); if (c) out.push({ title, content: c }); buf = []; };
  // تیتر اصلی فقط عنوان است، نه متنی مستقل
  for (const line of clean.replace(/^#\s+.+$/m, "").split("\n")) {
    const m = /^##\s+(.+)$/.exec(line);
    if (m) { flush(); title = `${h1 || base} — ${m[1].trim()}`; } else buf.push(line);
  }
  flush();
  return out;
}

function KnowledgeTools({ reload }: { reload: () => void }) {
  const [urls, setUrls] = useState("");
  const [selector, setSelector] = useState("");
  const [split, setSplit] = useState(true);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string[]>([]);
  async function run(fn: () => Promise<string[]>) {
    setBusy(true); setMsg([]);
    try { setMsg(await fn()); reload(); } catch (e) { setMsg([`⚠ ${(e as Error).message}`]); }
    setBusy(false);
  }
  return (
    <section className="glass panel pad form">
      <h2>افزودن گروهی به پایگاه دانش</h2>
      <p className="muted">صفحه‌های سایت (درباره ما، ارسال، گارانتی…) یا فایل‌های Markdown را یک‌جا اضافه کنید. صفحه‌ها هر چند روز خودکار به‌روز می‌شوند.</p>
      <label>نشانی صفحه‌ها (هر خط یکی، حداکثر ۱۰)
        <textarea className="field" dir="ltr" rows={3} placeholder={"https://example.com/shipping\nhttps://example.com/about"} value={urls} onChange={(e) => setUrls(e.target.value)} /></label>
      <label>انتخابگر بخش متن (اختیاری؛ مثل <bdi dir="ltr">.page-content</bdi>)
        <input className="field" dir="ltr" placeholder="تشخیص خودکار" value={selector} onChange={(e) => setSelector(e.target.value)} /></label>
      <div className="actions">
        <button type="button" className="btn primary" disabled={busy || !urls.trim()} onClick={() => run(async () => {
          const d = await api<{ results: { ok: boolean; url: string; title?: string; chars?: number; error?: string }[] }>("knowledge/pages", { urls: urls.split(/\s+/).filter(Boolean), selector });
          setUrls("");
          return d.results.map((r) => (r.ok ? `✓ ${r.title} (${fa(r.chars ?? 0)} نویسه)` : `✗ ${r.url} — ${r.error}`));
        })}>{busy ? "در حال خواندن…" : "افزودن صفحه‌ها"}</button>
      </div>
      <hr />
      <label>ایمپورت فایل Markdown (.md یا .txt)
        <input className="field" type="file" accept=".md,.markdown,.txt,text/markdown,text/plain" multiple disabled={busy} onChange={(e) => {
          const files = [...(e.target.files ?? [])].slice(0, 50); e.target.value = "";
          if (!files.length) return;
          run(async () => {
            const items = (await Promise.all(files.map(async (f) => (f.size > 2_000_000 ? [] : parseMarkdown(f.name, await f.text(), split))))).flat();
            const d = await api<{ imported: number }>("knowledge/import", { items });
            return [`✓ ${fa(d.imported)} مطلب اضافه شد`];
          });
        }} /></label>
      <label className="check"><input type="checkbox" checked={split} onChange={(e) => setSplit(e.target.checked)} />هر بخش با تیتر ## یک مطلب جدا شود (برای جستجوی دقیق‌تر)</label>
      {msg.map((m, i) => <div key={i} className="muted" role="status">{m}</div>)}
    </section>
  );
}

export const Knowledge = () => (
  <Editor<Row & Omit<Doc, "id">>
    path="knowledge" title="مطلب تازه" empty="قوانین ارسال، گارانتی و بازگشت کالا را اینجا بنویسید."
    hint="هوش مصنوعی از این مطالب، سؤالات متداول و محصولات پاسخ می‌دهد."
    blank={{ title: "", content: "", source_url: "", fetched_at: 0 }}
    heading={(r) => r.title}
    body={(r) => `${r.source_url ? `🔗 ${r.source_url}\n` : ""}${r.content}`}
    tools={(reload) => <KnowledgeTools reload={reload} />}
    extra={(r, reload) => r.source_url ? (
      <button className="btn" onClick={async () => { try { await api(`knowledge/${r.id}/refresh`, {}); reload(); } catch (e) { alert((e as Error).message); } }}>خواندن دوباره</button>
    ) : null}
    fields={(d, set) => (
      <>
        <label>عنوان<input className="field" value={d.title} maxLength={200} required onChange={(e) => set({ title: e.target.value })} /></label>
        <label>متن<textarea className="field" rows={12} value={d.content} maxLength={50000} required onChange={(e) => set({ content: e.target.value })} /></label>
      </>
    )}
  />
);
