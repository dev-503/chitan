"use client";
import { useState } from "react";
import { api, useLoad } from "./ui";

type Status = { source: "panel" | "env" | "none"; keyHint: string; enabled: boolean };

export default function SearchConnection() {
  const { data, error, reload } = useLoad<Status>("search");
  const [apiKey, setKey] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState("");

  async function run(fn: () => Promise<string>) {
    setBusy(true); setResult("");
    try { setResult(await fn()); } catch (e) { setResult(`⚠ ${(e as Error).message}`); }
    setBusy(false);
  }
  const post = (body: object, message: string) => run(async () => {
    await api("search", body); setKey(""); await reload();
    return message;
  });

  return (
    <form className="glass panel pad form" onSubmit={(e) => { e.preventDefault(); post({ apiKey }, "ذخیره شد ✓"); }}>
      <h2>جستجوی وب برای سؤال‌های تخصصی</h2>
      <p className="muted">
        {error || (!data ? "در حال بارگذاری…" : data.source === "none" ? "توکنی تنظیم نشده است. " : `توکن فعال ${data.keyHint} `)}
        <a href="https://app.keenable.ai/console/api-keys" target="_blank" rel="noopener noreferrer">دریافت توکن از Keenable ↗</a>
      </p>
      <label className="check">
        <input type="checkbox" checked={data?.enabled ?? false} disabled={busy || !data || (data.source === "none" && !data.enabled)}
          onChange={(e) => post({ enabled: e.target.checked }, e.target.checked ? "جستجوی وب روشن شد ✓" : "جستجوی وب خاموش شد")} />
        وقتی جواب فنی در دانش سایت نیست، از وب جستجو شود
      </label>
      <label>توکن API<input className="field" dir="ltr" type="password" autoComplete="new-password" spellCheck={false}
        placeholder={data?.keyHint ? `${data.keyHint}  (خالی = بدون تغییر)` : "keen_…"} value={apiKey} onChange={(e) => { setKey(e.target.value); setResult(""); }} /></label>
      <div className="actions">
        <button className="btn primary" disabled={busy || !apiKey}>ذخیرهٔ توکن</button>
        <button type="button" className="btn" disabled={busy || !data} onClick={() => run(async () => {
          await api("search/test", { apiKey }); return "اتصال به Keenable برقرار است ✓";
        })}>تست اتصال</button>
        {data?.source === "panel" && (
          <button type="button" className="btn" disabled={busy} onClick={() => { if (confirm("توکن حذف شود؟")) post({ clearKey: true }, "توکن حذف شد ✓"); }}>حذف توکن</button>
        )}
      </div>
      {result && <div className="result" role="status">{result}</div>}
    </form>
  );
}
