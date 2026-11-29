"use client";
import { useState } from "react";
import { api, Icon, useLoad } from "./ui";
import type { Faq, Knowledge as Doc } from "../lib/db";

type Row = Record<string, any> & { id?: number };

/** فهرست و ویرایشگر مشترک برای سؤالات متداول و دانش */
function Editor<T extends Row>({ path, title, hint, empty, blank, heading, body, fields }: {
  path: string; title: string; hint: string; empty: string; blank: T;
  heading: (r: T) => string; body: (r: T) => string;
  fields: (draft: T, set: (patch: Partial<T>) => void) => React.ReactNode;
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
      <section className="cards">
        {error && <div className="error">{error}</div>}
        {data?.list.length === 0 && <div className="glass panel empty">{empty}</div>}
        {data?.list.map((r) => (
          <article key={r.id} className={`glass panel pad ${r.active === false ? "off" : ""}`}>
            <div className="line">
              <b className="grow">{heading(r)}</b>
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

export const Faqs = () => (
  <Editor<Row & Omit<Faq, "id">>
    path="faqs" title="سؤال متداول تازه" empty="اولین سؤال متداول را اضافه کنید."
    hint="۶ سؤال اولِ فعال در ویجت نمایش داده می‌شوند. پاسخ این سؤال‌ها فوری و بدون هزینهٔ هوش مصنوعی است."
    blank={{ question: "", answer: "", sort: 0, active: true }}
    heading={(r) => r.question} body={(r) => r.answer}
    fields={(d, set) => (
      <>
        <label>پرسش<input className="field" value={d.question} maxLength={300} required onChange={(e) => set({ question: e.target.value })} /></label>
        <label>پاسخ<textarea className="field" rows={6} value={d.answer} maxLength={4000} required onChange={(e) => set({ answer: e.target.value })} /></label>
        <label>ترتیب نمایش (عدد کوچک‌تر بالاتر)<input className="field" type="number" value={d.sort} onChange={(e) => set({ sort: Number(e.target.value) })} /></label>
        <label className="check"><input type="checkbox" checked={d.active} onChange={(e) => set({ active: e.target.checked })} />فعال</label>
      </>
    )}
  />
);

export const Knowledge = () => (
  <Editor<Row & Omit<Doc, "id">>
    path="knowledge" title="مطلب تازه" empty="قوانین ارسال، گارانتی و بازگشت کالا را اینجا بنویسید."
    hint="هوش مصنوعی فقط بر اساس این مطالب، سؤالات متداول و محصولات پاسخ می‌دهد."
    blank={{ title: "", content: "" }}
    heading={(r) => r.title} body={(r) => r.content}
    fields={(d, set) => (
      <>
        <label>عنوان<input className="field" value={d.title} maxLength={200} required onChange={(e) => set({ title: e.target.value })} /></label>
        <label>متن<textarea className="field" rows={12} value={d.content} maxLength={50000} required onChange={(e) => set({ content: e.target.value })} /></label>
      </>
    )}
  />
);
