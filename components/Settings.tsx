"use client";
import { useEffect, useState } from "react";
import { api, useLoad } from "./ui";
import type { Settings as S } from "../lib/settings";
import AiConnection from "./AiConnection";
import SearchConnection from "./SearchConnection";

/** تصویر در مرورگر به ۲۵۶ پیکسل کوچک و فشرده می‌شود تا سبک و امن باشد */
function resize(file: File): Promise<string> {
  return new Promise((ok, no) => {
    const img = new Image(), url = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(url);
      const size = 256, c = document.createElement("canvas");
      c.width = c.height = size;
      const g = c.getContext("2d")!, side = Math.min(img.width, img.height);
      g.drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, size, size);
      const webp = c.toDataURL("image/webp", 0.9);
      ok(webp.startsWith("data:image/webp") ? webp : c.toDataURL("image/png"));
    };
    img.onerror = () => { URL.revokeObjectURL(url); no(new Error("تصویر خوانده نشد (PNG، JPG یا WebP)")); };
    img.src = url;
  });
}

function Logo() {
  const [v, setV] = useState(Date.now());
  const [has, setHas] = useState<boolean>();
  const [msg, setMsg] = useState("");
  useEffect(() => { fetch("/api/chat/logo").then((r) => setHas(r.ok), () => setHas(false)); }, [v]);
  const run = async (fn: () => Promise<void>) => { setMsg(""); try { await fn(); setV(Date.now()); setMsg("ذخیره شد ✓ (در ویجت تا ۲۰ دقیقه بعد دیده می‌شود)"); } catch (e) { setMsg((e as Error).message); } };
  return (
    <div className="logo-field">
      <span>لوگوی ویجت</span>
      <div className="line">
        {has ? <img src={`/api/chat/logo?v=${v}`} alt="لوگوی فعلی" width={56} height={56} style={{ borderRadius: "50%", objectFit: "cover" }} /> : <span className="muted">لوگویی تنظیم نشده</span>}
        <label className="btn">انتخاب تصویر
          <input type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={(e) => {
            const f = e.target.files?.[0]; e.target.value = "";
            if (f) run(async () => { await api("logo", { data: await resize(f) }); });
          }} /></label>
        {has && <button type="button" className="btn" onClick={() => run(async () => { await api("logo", { remove: true }); })}>حذف</button>}
      </div>
      {msg && <small className="muted" role="status">{msg}</small>}
    </div>
  );
}

export function Settings() {
  const { data, error } = useLoad<{ settings: S }>("settings");
  const [form, setForm] = useState<S>();
  const [msg, setMsg] = useState("");
  useEffect(() => { if (data) setForm(data.settings); }, [data]);
  if (!form) return <div className="page"><div className="glass panel empty">{error || "در حال بارگذاری…"}</div></div>;

  const set = <K extends keyof S>(k: K, v: S[K]) => { setForm({ ...form, [k]: v }); setMsg(""); };
  const text = (k: "botName" | "prechatIntro" | "refusalMessage" | "handoffMessage" | "offlineMessage", label: string, placeholder = "") => (
    <label>{label}<input className="field" value={form[k]} placeholder={placeholder} onChange={(e) => set(k, e.target.value)} /></label>
  );
  const area = (k: "welcome" | "suggestions" | "instructions" | "storeScope" | "allowedOrigins", label: string, rows = 3, ltr = false) => (
    <label>{label}<textarea className="field" rows={rows} dir={ltr ? "ltr" : undefined} value={form[k]} onChange={(e) => set(k, e.target.value)} /></label>
  );
  const num = (k: "maxTokens" | "dailyAiLimit" | "perChatLimit" | "webDailyLimit" | "offsetBottom" | "offsetSide", label: string) => (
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
          <div className="grid2">{num("offsetBottom", "فاصله از پایین (پیکسل)")}{num("offsetSide", "فاصله از کنار (پیکسل)")}</div>
          <Logo />
          <label className="check"><input type="checkbox" checked={form.prechat} onChange={(e) => set("prechat", e.target.checked)} />پیش از شروع گفتگو، نام و شمارهٔ موبایل پرسیده شود</label>
          {form.prechat && text("prechatIntro", "متن بالای فرم")}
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
