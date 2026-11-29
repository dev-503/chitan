"use client";
import { useEffect, useState } from "react";
import { api, useLoad } from "./ui";

const AMD = "https://developer.amd.com.cn/radeon/api/v1";
const PRESETS = [
  { name: "AMD Radeon", baseUrl: AMD, model: "DeepSeek-V4-Flash" },
  { name: "OpenAI", baseUrl: "https://api.openai.com/v1", model: "gpt-4o-mini" },
  { name: "OpenRouter", baseUrl: "https://openrouter.ai/api/v1", model: "" },
];
type Status = { baseUrl: string; model: string; activeBase: string; activeModel: string; source: "panel" | "env" | "none"; keyHint: string };

export default function AiConnection() {
  const { data, error, reload } = useLoad<Status>("ai");
  const [form, setForm] = useState({ baseUrl: "", apiKey: "", model: "" });
  const [models, setModels] = useState<string[]>([]);
  const [busy, setBusy] = useState("");
  const [result, setResult] = useState("");

  useEffect(() => { if (data) setForm({ baseUrl: data.baseUrl, model: data.model, apiKey: "" }); }, [data]);
  const set = (patch: Partial<typeof form>) => { setForm((f) => ({ ...f, ...patch })); setResult(""); };

  async function run(label: string, fn: () => Promise<string>) {
    setBusy(label); setResult("");
    try { setResult(await fn()); } catch (e) { setResult(`⚠ ${(e as Error).message}`); }
    setBusy("");
  }
  const save = (clearKey = false) => run("save", async () => {
    await api("ai", { ...form, clearKey });
    await reload();
    return clearKey ? "توکن حذف شد ✓" : "ذخیره شد ✓";
  });

  return (
    <form className="glass panel pad form" onSubmit={(e) => { e.preventDefault(); save(); }}>
      <h2>اتصال به هوش مصنوعی</h2>
      <p className="muted">
        {error || (!data ? "در حال بارگذاری…" : data.source === "none" ? "هنوز توکنی تنظیم نشده است." :
          `توکن فعال ${data.keyHint} (${data.source === "panel" ? "از پنل" : "از متغیر محیطی"}) · مدل ${data.activeModel}`)}
      </p>
      <div className="actions">
        {PRESETS.map((p) => (
          <button type="button" key={p.name} className={`btn ${form.baseUrl === p.baseUrl ? "primary" : ""}`}
            onClick={() => { setModels([]); set({ baseUrl: p.baseUrl, model: p.model, apiKey: "" }); }}>{p.name}</button>
        ))}
      </div>
      {form.baseUrl === AMD && (
        <div className="notice">
          توکن (با پیشوند <bdi dir="ltr">rc-</bdi>) را از{" "}
          <a href="https://developer.amd.com.cn/radeon/tokenfactory" target="_blank" rel="noopener noreferrer">Token Factory</a> بگیرید.
          طبق مستندات AMD این سرویس آزمایشی است و برای سایت عملیاتی در نظر گرفته نشده؛ سقف درخواست و سقف روزانه دارد.
        </div>
      )}
      <div className="grid2">
        <label>نشانی API (خالی = متغیر محیطی)<input className="field" dir="ltr" type="url" placeholder={data?.activeBase}
          value={form.baseUrl} onChange={(e) => { setModels([]); set({ baseUrl: e.target.value }); }} /></label>
        <label>توکن API<input className="field" dir="ltr" type="password" autoComplete="new-password" spellCheck={false}
          placeholder={data?.keyHint ? `${data.keyHint}  (خالی = بدون تغییر)` : "توکن را وارد کنید"}
          value={form.apiKey} onChange={(e) => set({ apiKey: e.target.value })} /></label>
      </div>
      <label>نام مدل<input className="field" dir="ltr" list="ai-models" placeholder={data?.activeModel}
        value={form.model} onChange={(e) => set({ model: e.target.value })} /></label>
      <datalist id="ai-models">{models.map((m) => <option key={m} value={m} />)}</datalist>
      {models.length > 0 && (
        <div className="actions">
          {models.slice(0, 40).map((m) => (
            <button type="button" key={m} dir="ltr" className={`btn ${form.model === m ? "primary" : ""}`} onClick={() => set({ model: m })}>{m}</button>
          ))}
        </div>
      )}
      <div className="actions">
        <button className="btn primary" disabled={!!busy || !data}>{busy === "save" ? "در حال ذخیره…" : "ذخیرهٔ اتصال"}</button>
        <button type="button" className="btn" disabled={!!busy || !data} onClick={() => run("test", async () => {
          const d = await api<{ reply: string; ms: number; model: string }>("ai/test", form);
          return `اتصال برقرار است ✓  (${d.model} · ${(d.ms / 1000).toLocaleString("fa-IR", { maximumFractionDigits: 1 })} ثانیه)\n${d.reply}`;
        })}>{busy === "test" ? "در حال تست…" : "تست اتصال"}</button>
        <button type="button" className="btn" disabled={!!busy || !data} onClick={() => run("models", async () => {
          const d = await api<{ models: string[] }>("ai/models", form);
          setModels(d.models);
          return d.models.length ? "یک مدل را انتخاب کنید." : "مدلی برنگشت؛ نام مدل را دستی بنویسید.";
        })}>{busy === "models" ? "در حال دریافت…" : "فهرست مدل‌ها"}</button>
        {data?.source === "panel" && (
          <button type="button" className="btn" disabled={!!busy} onClick={() => { if (confirm("توکن ذخیره‌شده حذف شود؟")) save(true); }}>حذف توکن</button>
        )}
      </div>
      {result && <div className="result" role="status">{result}</div>}
    </form>
  );
}
