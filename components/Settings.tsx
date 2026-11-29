"use client";
import { useEffect, useState } from "react";
import { api, useLoad } from "./ui";
import type { Settings as S } from "../lib/settings";
import AiConnection from "./AiConnection";
import SearchConnection from "./SearchConnection";

export function Settings() {
  const { data, error } = useLoad<{ settings: S }>("settings");
  const [form, setForm] = useState<S>();
  const [msg, setMsg] = useState("");
  useEffect(() => { if (data) setForm(data.settings); }, [data]);
  if (!form) return <div className="page"><div className="glass panel empty">{error || "در حال بارگذاری…"}</div></div>;

  const set = <K extends keyof S>(k: K, v: S[K]) => { setForm({ ...form, [k]: v }); setMsg(""); };
  const text = (k: "botName" | "refusalMessage" | "handoffMessage" | "offlineMessage", label: string, placeholder = "") => (
    <label>{label}<input className="field" value={form[k]} placeholder={placeholder} onChange={(e) => set(k, e.target.value)} /></label>
  );
  const area = (k: "welcome" | "suggestions" | "instructions" | "storeScope" | "allowedOrigins", label: string, rows = 3, ltr = false) => (
    <label>{label}<textarea className="field" rows={rows} dir={ltr ? "ltr" : undefined} value={form[k]} onChange={(e) => set(k, e.target.value)} /></label>
  );
  const num = (k: "maxTokens" | "dailyAiLimit" | "perChatLimit" | "webDailyLimit", label: string) => (
    <label>{label}<input className="field" type="number" min={0} value={form[k]} onChange={(e) => set(k, Number(e.target.value))} /></label>
  );

  return (
    <div className="page">
    <AiConnection />
    <SearchConnection />
    <form className="stack" onSubmit={async (e) => {
      e.preventDefault();
      // سایت‌مپ و اتصال هوش مصنوعی جداگانه ذخیره می‌شوند
      const { sitemapUrl: _s, productPattern: _p, descriptionSelector: _d, model: _m, aiBaseUrl: _b, webSearch: _w, ...rest } = form;
      try { await api("settings", rest); setMsg("ذخیره شد ✓"); } catch (err) { setMsg((err as Error).message); }
    }}>
      <div className="grid2">
        <section className="glass panel pad form">
          <h2>ظاهر ویجت</h2>
          {text("botName", "نام دستیار")}
          {area("welcome", "پیام خوشامد")}
          {area("suggestions", "پیشنهادهای سریع (هر خط یکی)")}
          <div className="grid2">
            <label>پوسته<select className="field" value={form.theme} onChange={(e) => set("theme", e.target.value as S["theme"])}>
              <option value="dark">تیره</option><option value="light">روشن</option><option value="auto">خودکار</option>
            </select></label>
            <label>جای دکمه<select className="field" value={form.position} onChange={(e) => set("position", e.target.value as S["position"])}>
              <option value="left">پایین چپ</option><option value="right">پایین راست</option>
            </select></label>
          </div>
        </section>
        <section className="glass panel pad form">
          <h2>رفتار هوش مصنوعی</h2>
          <label className="check"><input type="checkbox" checked={form.aiEnabled} onChange={(e) => set("aiEnabled", e.target.checked)} />پاسخ‌گویی هوش مصنوعی روشن باشد</label>
          {area("instructions", "لحن و دستورالعمل", 4)}
          <div className="grid2">{num("maxTokens", "حداکثر توکن هر پاسخ")}{num("dailyAiLimit", "سقف پاسخ AI در روز")}</div>
        </section>
        <section className="glass panel pad form">
          <h2>محافظ (گاردریل)</h2>
          <p className="muted">دستیار فقط در این حوزه پاسخ می‌دهد و درخواست‌های دیگر را رد می‌کند.</p>
          {area("storeScope", "حوزهٔ مجاز پاسخ‌گویی")}
          {text("refusalMessage", "پیام رد درخواست نامربوط")}
          <div className="grid2">{num("perChatLimit", "سقف پیام AI هر گفتگو در روز")}{num("webDailyLimit", "سقف جستجوی وب در روز")}</div>
        </section>
        <section className="glass panel pad form">
          <h2>اتصال به پشتیبان</h2>
          {text("handoffMessage", "پیام انتقال")}
          {text("offlineMessage", "پیام وقتی پشتیبان آنلاین نیست")}
        </section>
        <section className="glass panel pad form">
          <h2>امنیت</h2>
          {area("allowedOrigins", "دامنه‌های مجاز برای ویجت (مثل https://example.com؛ خالی = همه)", 4, true)}
        </section>
      </div>
      <div className="glass savebar"><button className="btn primary">ذخیرهٔ تنظیمات</button><span role="status">{msg}</span></div>
    </form>
    </div>
  );
}

export function Install() {
  const [origin, setOrigin] = useState("");
  const [copied, setCopied] = useState(false);
  useEffect(() => setOrigin(location.origin), []);
  const code = `<script src="${origin}/widget.js" async></script>`;
  return (
    <div className="page">
      <section className="glass panel pad form">
        <h2>نصب ویجت روی سایت</h2>
        <p className="muted">این یک خط را قبل از <bdi dir="ltr">&lt;/body&gt;</bdi> در قالب سایت قرار دهید.</p>
        <pre dir="ltr">{code}</pre>
        <div className="actions">
          <button className="btn primary" onClick={() => navigator.clipboard.writeText(code).then(() => setCopied(true))}>{copied ? "کپی شد ✓" : "کپی کد"}</button>
          <a className="btn" href="/" target="_blank">پیش‌نمایش</a>
        </div>
        <h2>اگر سایت شما CSP دارد</h2>
        <pre dir="ltr">{`script-src ${origin}; connect-src ${origin}; font-src ${origin}; style-src 'unsafe-inline'`}</pre>
      </section>
    </div>
  );
}
