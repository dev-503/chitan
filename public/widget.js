/*! Glass Chat widget — بدون وابستگی، ایزوله در Shadow DOM */
(() => {
  if (window.__glassChat) return;
  window.__glassChat = true;
  const script = document.currentScript;
  const BASE = new URL(script.src).origin;
  const KEY = "glass-chat:" + BASE;
  const store = {
    get() { try { return JSON.parse(localStorage.getItem(KEY)); } catch { return null; } },
    set(v) { try { v ? localStorage.setItem(KEY, JSON.stringify(v)) : localStorage.removeItem(KEY); } catch {} },
  };

  const ICON = {
    chat: '<path d="M12 3.5c-5 0-9 3.4-9 7.7 0 2.4 1.3 4.5 3.3 5.9L5.5 21l4.3-2.4c.7.1 1.4.2 2.2.2 5 0 9-3.4 9-7.6s-4-7.7-9-7.7Z"/><path d="M8.3 11.2h.01M12 11.2h.01M15.7 11.2h.01" stroke-width="2.4"/>',
    close: '<path d="m6.5 6.5 11 11m0-11-11 11"/>',
    send: '<path d="M12 19V5m-6 6 6-6 6 6"/>',
    agent: '<path d="M4.5 14v-2a7.5 7.5 0 0 1 15 0v2M4.5 13h2v5h-1a1 1 0 0 1-1-1Zm15 0h-2v5h1a1 1 0 0 0 1-1ZM17.5 18c0 1.7-2 2.5-4.5 2.5"/>',
    spark: '<path d="M12 3.5c.8 4.7 3.8 7.7 8.5 8.5-4.7.8-7.7 3.8-8.5 8.5-.8-4.7-3.8-7.7-8.5-8.5 4.7-.8 7.7-3.8 8.5-8.5Z"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    chevron: '<path d="m14 6-6 6 6 6"/>',
    check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
  };
  const svg = (n) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON[n]}</svg>`;

  const CSS = `
:host{all:initial}
*{box-sizing:border-box;margin:0;padding:0;font-family:GlassArad,Vazirmatn,system-ui,sans-serif}
.root{--ink:#fff;--muted:rgba(255,255,255,.62);--glass:rgba(16,16,18,.70);--layer:rgba(255,255,255,.09);--layer2:rgba(255,255,255,.15);--edge:rgba(255,255,255,.18);--shine:rgba(255,255,255,.55);--solid:#fff;--onsolid:#08080a;--orb:rgba(255,255,255,.13);--shadow:0 30px 80px -20px rgba(0,0,0,.6),0 8px 24px -8px rgba(0,0,0,.35);
  position:fixed;z-index:2147483000;bottom:var(--b,20px);left:var(--s,20px);direction:rtl;color:var(--ink);font-size:14px;line-height:1.75;-webkit-font-smoothing:antialiased}
.root.right{left:auto;right:var(--s,20px)}
.root.light{--ink:#0a0a0c;--muted:rgba(10,10,12,.58);--glass:rgba(250,250,252,.72);--layer:rgba(255,255,255,.62);--layer2:rgba(255,255,255,.9);--edge:rgba(0,0,0,.09);--shine:#fff;--solid:#0a0a0c;--onsolid:#fff;--orb:rgba(0,0,0,.07);--shadow:0 30px 80px -20px rgba(0,0,0,.28),0 8px 24px -8px rgba(0,0,0,.14)}
.glass{position:relative;background:var(--layer);border:1px solid var(--edge);box-shadow:inset 0 1px 0 -0.2px var(--shine),inset 0 -8px 18px -14px var(--shine)}
[hidden]{display:none!important}
button{border:0;background:none;color:inherit;cursor:pointer;font-size:inherit}
button:focus-visible,a:focus-visible{outline:2px solid var(--ink);outline-offset:2px}
svg{width:22px;height:22px;display:block}
.fab{width:62px;height:62px;border-radius:50%;display:grid;place-items:center;background:var(--glass);backdrop-filter:blur(18px) saturate(180%);-webkit-backdrop-filter:blur(18px) saturate(180%);box-shadow:inset 0 1px 1px var(--shine),inset 0 -10px 20px -12px var(--shine),var(--shadow);border:1px solid var(--edge);transition:transform .35s cubic-bezier(.3,1.6,.5,1)}
.fab:hover{transform:scale(1.07)}.fab:active{transform:scale(.93)}
.fab svg{width:28px;height:28px}
.fab img,.avatar img{width:100%;height:100%;object-fit:cover;border-radius:50%;display:block}
.fab.logo{overflow:hidden;padding:0}.fab.logo.on{padding:0}
.avatar{overflow:hidden}
.gate{display:none;flex:1;flex-direction:column;justify-content:center;gap:12px;padding:20px 22px;overflow-y:auto}
.gate.show{display:flex}
.gate p{color:var(--muted);font-size:13px;line-height:1.9}
.gate label{display:block;font-size:12px;color:var(--muted);margin-bottom:4px}
.gate .field{display:block;width:100%;border-radius:18px;padding:11px 14px;border:1px solid var(--edge);background:var(--layer);box-shadow:inset 0 1px 0 -0.2px var(--shine)}
.gate .field:focus{border-color:var(--shine)}
.gate input[type=tel]{direction:ltr;text-align:right}
.gate .start{height:46px;border-radius:99px;background:var(--solid);color:var(--onsolid);font-weight:700;transition:transform .25s cubic-bezier(.3,1.6,.5,1)}
.gate .start:active{transform:scale(.97)}
.gate .err{font-size:12px;min-height:18px;text-align:center}
.chatbody{display:contents}.gated .chatbody,.gated .agentBtn,.gated .newBtn{display:none}
.badge{position:absolute;top:1px;right:1px;width:14px;height:14px;border-radius:50%;background:var(--solid);border:3px solid var(--onsolid);display:none}
.unread .badge{display:block}
.panel{position:absolute;bottom:76px;left:0;width:390px;height:min(660px,calc(100dvh - 120px));display:flex;flex-direction:column;overflow:hidden;border-radius:34px;background:var(--glass);backdrop-filter:blur(34px) saturate(190%);-webkit-backdrop-filter:blur(34px) saturate(190%);border:1px solid var(--edge);box-shadow:inset 0 1px 1px var(--shine),inset 0 0 40px -22px var(--shine),var(--shadow);transform-origin:bottom left;opacity:0;visibility:hidden;transform:translateY(14px) scale(.9);transition:opacity .22s,transform .42s cubic-bezier(.25,1.35,.45,1),visibility .22s}
.right .panel{left:auto;right:0;transform-origin:bottom right}
.open .panel{opacity:1;visibility:visible;transform:none}
.panel::before{content:"";position:absolute;inset:-30% -30% auto;height:70%;background:radial-gradient(closest-side,var(--orb),transparent);pointer-events:none}
header{position:relative;display:flex;align-items:center;gap:10px;margin:10px 10px 0;padding:10px;border-radius:26px}
.avatar{width:44px;height:44px;flex:none;border-radius:50%;display:grid;place-items:center;background:var(--solid);color:var(--onsolid)}
.title{flex:1;min-width:0}.title b{display:block;font-size:15px;font-weight:750;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.state{display:flex;align-items:center;gap:6px;color:var(--muted);font-size:12px}
.state i{width:7px;height:7px;border-radius:50%;background:var(--ink);box-shadow:0 0 0 3px var(--layer2)}
.waiting .state i{animation:pulse 1.4s ease-in-out infinite}
.icon{width:38px;height:38px;flex:none;border-radius:50%;display:grid;place-items:center;transition:background .2s,transform .2s}
.icon:hover{background:var(--layer2)}.icon:active{transform:scale(.9)}
.list{position:relative;flex:1;overflow-y:auto;overscroll-behavior:contain;padding:16px 14px 6px;display:flex;flex-direction:column;gap:8px;scrollbar-width:thin;scrollbar-color:var(--layer2) transparent;-webkit-mask-image:linear-gradient(transparent,#000 16px);mask-image:linear-gradient(transparent,#000 16px)}
.msg{max-width:84%;padding:9px 15px;border-radius:22px;white-space:pre-wrap;overflow-wrap:anywhere;animation:in .38s cubic-bezier(.25,1.3,.5,1) both}
.msg a{color:inherit;font-weight:700;text-underline-offset:3px;direction:ltr;unicode-bidi:isolate}
.msg.user{align-self:flex-start;background:var(--solid);color:var(--onsolid);border-start-start-radius:8px;box-shadow:0 8px 20px -12px rgba(0,0,0,.5)}
.msg.ai,.msg.agent{align-self:flex-end;border-start-end-radius:8px}
.msg.agent{background:var(--layer2)}
.who{display:block;font-size:11px;color:var(--muted);margin-bottom:1px}
.msg.system{align-self:center;max-width:92%;text-align:center;font-size:12px;color:var(--muted);border-radius:18px;margin:4px 0}
.typing{display:flex;gap:5px;padding:15px 17px}
.typing i{width:7px;height:7px;border-radius:50%;background:var(--ink);animation:dot 1.1s infinite}
.typing{align-items:center}.typing .hint{font-size:12px;color:var(--muted);margin-inline-start:6px}
.typing i:nth-child(2){animation-delay:.15s}.typing i:nth-child(3){animation-delay:.3s}
.faq{margin-top:8px;border-radius:24px;overflow:hidden;flex:none}
.faq h3{font-size:12px;font-weight:600;color:var(--muted);padding:11px 16px 4px}
.faq button{display:flex;width:100%;align-items:center;justify-content:space-between;gap:8px;text-align:start;padding:11px 16px;transition:background .2s}
.faq button+button{border-top:1px solid var(--edge)}
.faq button:hover{background:var(--layer2)}.faq svg{width:16px;height:16px;flex:none;opacity:.55}
.connect{display:none;position:relative;flex:none;margin:6px 12px 0;padding:14px;border-radius:26px;overflow:hidden;animation:in .5s cubic-bezier(.25,1.3,.5,1) both}
.connect.show{display:block}
.connect::after{content:"";position:absolute;inset:0;background:linear-gradient(105deg,transparent 35%,var(--orb) 50%,transparent 65%);transform:translateX(-100%);animation:sheen 2.8s ease-in-out infinite;pointer-events:none}
.row{display:flex;align-items:center;gap:14px}
.radar{position:relative;width:76px;height:76px;flex:none;display:grid;place-items:center}
.radar b{position:absolute;inset:14px;border-radius:50%;border:1px solid var(--ink);opacity:0;animation:ring 2.4s cubic-bezier(.2,.6,.4,1) infinite}
.radar b:nth-child(2){animation-delay:.8s}.radar b:nth-child(3){animation-delay:1.6s}
.core{width:46px;height:46px;border-radius:50%;display:grid;place-items:center;background:var(--solid);color:var(--onsolid);box-shadow:0 0 26px -4px var(--ink);animation:breathe 2.4s ease-in-out infinite}
.orbit{position:absolute;inset:6px;animation:spin 3.2s linear infinite}
.orbit::before{content:"";position:absolute;top:-3px;left:50%;width:7px;height:7px;margin-left:-3.5px;border-radius:50%;background:var(--ink);box-shadow:0 0 10px 2px var(--ink)}
.info{flex:1;min-width:0}.info strong{display:block;font-size:14px;font-weight:750}
.step{display:block;font-size:12px;color:var(--muted);animation:in .4s both}
.bars{display:flex;gap:5px;margin-top:8px}
.bars i{flex:1;height:4px;border-radius:9px;background:var(--layer2);overflow:hidden;position:relative}
.bars i::after{content:"";position:absolute;inset:0;background:var(--ink);transform:scaleX(0);transform-origin:right}
.bars i.done::after{transform:none;transition:transform .5s}
.bars i.now::after{animation:load 1.8s ease-in-out infinite}
.foot{display:flex;justify-content:space-between;align-items:center;margin-top:8px;font-size:12px;color:var(--muted)}
.foot time{font-variant-numeric:tabular-nums}
.cancel{font-size:12px;text-decoration:underline;text-underline-offset:4px;position:relative;z-index:1}
.joined{position:absolute;inset:0;z-index:5;display:grid;place-content:center;justify-items:center;gap:14px;pointer-events:none;background:var(--glass);animation:veil 2s ease both}
.joined div{position:relative;width:96px;height:96px;border-radius:50%;display:grid;place-items:center;background:var(--solid);color:var(--onsolid);animation:pop .6s cubic-bezier(.25,1.6,.5,1) both}
.joined div::before,.joined div::after{content:"";position:absolute;inset:0;border-radius:50%;border:2px solid var(--ink);animation:burst 1.1s ease-out .2s both}
.joined div::after{animation-delay:.45s}
.joined svg{width:46px;height:46px;stroke-dasharray:40;animation:draw .6s ease .3s both}
.joined strong{font-size:16px;animation:in .4s .35s both}
@keyframes sheen{60%,100%{transform:translateX(100%)}}
@keyframes ring{0%{transform:scale(.8);opacity:.7}100%{transform:scale(1.65);opacity:0}}
@keyframes breathe{50%{transform:scale(1.08)}}
@keyframes spin{to{transform:rotate(1turn)}}
@keyframes load{0%{transform:scaleX(0)}70%,100%{transform:scaleX(1);opacity:.35}}
@keyframes veil{0%{opacity:0}12%,80%{opacity:1}100%{opacity:0}}
@keyframes pop{from{transform:scale(.3);opacity:0}}
@keyframes burst{from{opacity:.8}to{transform:scale(2.2);opacity:0}}
@keyframes draw{from{stroke-dashoffset:40}to{stroke-dashoffset:0}}
.chips{display:flex;gap:7px;overflow-x:auto;padding:6px 14px;scrollbar-width:none;flex:none}
.chips:empty{display:none}
.chip{flex:none;padding:6px 14px;border-radius:99px;font-size:12.5px;transition:transform .2s,background .2s}
.chip:hover{background:var(--layer2);transform:translateY(-1px)}
.contact{display:none;gap:6px;margin:6px 12px 0;padding:5px;border-radius:99px}
.contact.show{display:flex}
form.composer{display:flex;align-items:flex-end;gap:7px;margin:6px 10px 10px;padding:6px;border-radius:28px}
.composer:focus-within{border-color:var(--shine)}
input,textarea{flex:1;min-width:0;border:0;outline:0;background:none;color:var(--ink);font-size:14px;line-height:1.7;padding:8px 12px}
textarea{resize:none;height:40px;max-height:112px}
::placeholder{color:var(--muted)}
.send{width:40px;height:40px;flex:none;border-radius:50%;display:grid;place-items:center;background:var(--solid);color:var(--onsolid);transition:transform .25s cubic-bezier(.3,1.6,.5,1),opacity .2s}
.send:disabled{opacity:.3;cursor:default}.send:not(:disabled):active{transform:scale(.88)}
.error{margin:0 18px;font-size:12px;min-height:0;text-align:center}
@keyframes in{from{opacity:0;transform:translateY(9px) scale(.95)}}
@keyframes dot{0%,60%,100%{opacity:.25;transform:none}30%{opacity:1;transform:translateY(-4px)}}
@keyframes pulse{50%{opacity:.25}}
@media (max-height:620px){.radar{width:58px;height:58px}.radar b{inset:9px}.core{width:38px;height:38px}.connect{padding:9px 12px}}
@media (max-width:520px){
 .root.open{inset:0}.open .fab{display:none}
 .panel,.right .panel{position:fixed;inset:0;width:auto;height:100dvh;border-radius:0;border:0}
 header{margin-top:max(10px,env(safe-area-inset-top))}
 form.composer{margin-bottom:max(10px,env(safe-area-inset-bottom))}
 input,textarea{font-size:16px}
}
@media (prefers-reduced-motion:reduce){*,*::before,*::after{animation:none!important;transition:none!important}.joined{display:none}}
@media (prefers-reduced-transparency:reduce){.root{--glass:#121214}.root.light{--glass:#f6f6f8}}
`;

  const el = (tag, cls, text) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  };
  /** متن امن: فقط نشانی‌های http به لینک تبدیل می‌شوند (بدون innerHTML) */
  const link = (node, href, label) => {
    const a = el("a", "", label || "مشاهده ↗");
    try { const u = new URL(href); if (!label) a.textContent = u.host + (u.pathname.length > 1 ? "/… ↗" : " ↗"); } catch {}
    a.href = href; a.target = "_blank"; a.rel = "noopener noreferrer";
    node.append(a);
  };
  /** متن امن با پشتیبانی از [عنوان](نشانی) و Markdown ساده؛ بدون innerHTML */
  const fill = (node, text) => {
    node.textContent = "";
    text = text.replace(/^\s{0,3}#{1,6}\s+/gm, "").replace(/^\s*[-*]\s+/gm, "• ").replace(/(\*\*|__|`)/g, "");
    text.split(/(\[[^\]]{1,200}\]\(https?:\/\/[^\s)]+\)|https?:\/\/[^\s<>"')\]،]+)/g).forEach((part, i) => {
      if (!(i % 2)) return node.append(part);
      const md = /^\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)$/.exec(part);
      md ? link(node, md[2], md[1]) : link(node, part, "");
    });
  };

  async function init() {
    // تنظیمات ۵ دقیقه در مرورگر می‌ماند تا هر بازدید صفحه درخواستی به سرور نفرستد
    let cfg, cached;
    try { cached = JSON.parse(localStorage.getItem(KEY + ":cfg")); } catch {}
    if (cached && Date.now() - cached.at < 300000) cfg = cached.cfg;
    else try {
      const r = await fetch(BASE + "/api/chat/config");
      if (!r.ok) return;
      cfg = await r.json();
      try { localStorage.setItem(KEY + ":cfg", JSON.stringify({ at: Date.now(), cfg })); } catch {}
    } catch { cfg = cached?.cfg; }
    if (!cfg) return;

    const host = el("div");
    const shadow = host.attachShadow({ mode: "open" });
    const media = matchMedia("(prefers-color-scheme: light)");
    const root = el("div", "root");
    root.innerHTML = `<style></style><div class="panel" role="dialog" aria-label="گفتگو با پشتیبانی">
<header class="glass"><div class="avatar">${svg("spark")}</div><div class="title"><b></b><div class="state"><i></i><span></span></div></div>
<button class="icon agentBtn" title="صحبت با پشتیبان" aria-label="صحبت با پشتیبان">${svg("agent")}</button>
<button class="icon newBtn" title="گفتگوی تازه" aria-label="گفتگوی تازه">${svg("plus")}</button>
<button class="icon closeBtn" aria-label="بستن">${svg("close")}</button></header>
<form class="gate glass-less" novalidate><p class="intro"></p>
<div><label for="gn">نام و نام خانوادگی</label><input id="gn" class="field" name="name" autocomplete="name" maxlength="80" required></div>
<div><label for="gp">شمارهٔ موبایل</label><input id="gp" class="field" name="phone" type="tel" inputmode="numeric" autocomplete="tel" maxlength="20" placeholder="09123456789" required></div>
<p class="err" role="alert"></p><button class="start">شروع گفتگو</button></form>
<div class="chatbody"><div class="list" aria-live="polite"></div><div class="chips"></div><p class="error" role="alert"></p>
<div class="connect glass" role="status"><div class="row"><div class="radar"><b></b><b></b><b></b><span class="orbit"></span><div class="core">${svg("agent")}</div></div>
<div class="info"><strong>در حال اتصال به کارشناس</strong><span class="step"></span><div class="bars"><i></i><i></i><i></i></div></div></div>
<div class="foot"><span>زمان انتظار <time>۰۰:۰۰</time></span><button type="button" class="cancel">ادامه با دستیار هوشمند</button></div></div>
<form class="contact glass"><input maxlength="120" placeholder="موبایل یا ایمیل شما" aria-label="موبایل یا ایمیل"><button class="chip glass">ثبت</button></form>
<form class="composer glass"><textarea rows="1" maxlength="1000" placeholder="پیام خود را بنویسید…" aria-label="پیام"></textarea><button class="send" aria-label="ارسال" disabled>${svg("send")}</button></form></div></div>
<button class="fab" aria-label="باز کردن گفتگو" aria-expanded="false">${svg("chat")}<span class="badge"></span></button>`;
    // <style> داخل root است تا فقط روی همین Shadow DOM اثر بگذارد
    root.querySelector("style").textContent = CSS;
    shadow.append(root);
    document.body.append(host);

    const $ = (s) => root.querySelector(s);
    if (cfg.logo) { const i = el("img"); i.src = BASE + cfg.logo; i.alt = ""; fab0(i); }
    function fab0(i) { const f = root.querySelector(".fab"); f.classList.add("logo"); f.replaceChildren(i, el("span", "badge")); }
    const list = $(".list"), chips = $(".chips"), input = $("textarea"), send = $(".send"), error = $(".error"), fab = $(".fab");
    const contact = $(".contact");
    // مشخصات بازدیدکننده (برای فرم پیش از گفتگو) فقط در همین مرورگر می‌ماند
    const who = { get() { try { return JSON.parse(localStorage.getItem(KEY + ":who")); } catch { return null; } },
      set(v) { try { localStorage.setItem(KEY + ":who", JSON.stringify(v)); } catch {} } };
    let profile = who.get();
    const gate = $(".gate"), needGate = () => !!cfg.prechat && !profile && !session;
    function paintGate() {
      const on = needGate();
      gate.classList.toggle("show", on); root.querySelector(".panel").classList.toggle("gated", on);
      $(".gate .intro").textContent = cfg.prechatIntro || "";
    }
    const digits = (v) => v.replace(/[۰-۹]/g, (c) => c.charCodeAt(0) - 1776).replace(/[٠-٩]/g, (c) => c.charCodeAt(0) - 1632).replace(/[\s\-()]/g, "");
    gate.onsubmit = (e) => {
      e.preventDefault();
      const nameEl = $("#gn"), phoneEl = $("#gp");
      const name = nameEl.value.trim().replace(/\s+/g, " "), phone = /^(?:\+98|0098|98|0)?(9\d{9})$/.exec(digits(phoneEl.value));
      const err = $(".gate .err");
      if (name.length < 2) { err.textContent = "نام و نام خانوادگی را وارد کنید"; nameEl.focus(); return; }
      if (!phone) { err.textContent = "شمارهٔ موبایل معتبر نیست (مثل ۰۹۱۲۱۲۳۴۵۶۷)"; phoneEl.focus(); return; }
      err.textContent = "";
      profile = { name, phone: "0" + phone[1] }; who.set(profile);
      paintGate(); setTimeout(() => input.focus(), 60);
    };
    let session = store.get(), status = session?.status || "ai", online = true, lastActive = Date.now();
    let last = 0, seen = new Set(), open = false, sending = false, pollTimer, delay = 3000, loaded = false, fontLoaded = false, contactSaved = false;

    // انیمیشن اتصال: متن مرحله‌ای و شمارندهٔ زمان (فقط هنگام انتظار اجرا می‌شود)
    const connect = $(".connect");
    let waitTimer, waitFrom = 0, painted = status;
    const two = (n) => n.toLocaleString("fa-IR", { minimumIntegerDigits: 2 });
    function tick() {
      const sec = Math.floor((Date.now() - waitFrom) / 1000);
      const phase = !online ? 0 : sec < 4 ? 0 : sec < 10 ? 1 : 2;
      const text = !online ? "پشتیبان آنلاین نیست؛ شمارهٔ تماس بگذارید" : ["ارسال گفتگو برای تیم پشتیبانی…", "پیدا کردن کارشناس آزاد…", "کارشناس به‌زودی وارد گفتگو می‌شود"][phase];
      const step = $(".step");
      if (step.textContent !== text) { const n = step.cloneNode(); n.textContent = text; step.replaceWith(n); }
      connect.querySelectorAll(".bars i").forEach((b, i) => { b.className = i < phase ? "done" : i === phase && online ? "now" : ""; });
      $(".connect time").textContent = `${two(Math.floor(sec / 60))}:${two(sec % 60)}`;
    }
    function waiting(on) {
      connect.classList.toggle("show", on);
      if (on && !waitTimer) {
        waitFrom = session?.since || Date.now();
        if (session) store.set((session = { ...session, since: waitFrom }));
        tick(); waitTimer = setInterval(tick, 1000); setTimeout(bottom, 50);
      } else if (on) tick();
      else if (waitTimer) {
        clearInterval(waitTimer); waitTimer = 0;
        if (session) { delete session.since; store.set(session); }
      }
    }
    function celebrate() {
      const n = el("div", "joined");
      n.innerHTML = `<div>${svg("check")}</div><strong>کارشناس متصل شد</strong>`;
      $(".panel").append(n);
      setTimeout(() => n.remove(), 2000);
    }

    const theme = () => root.classList.toggle("light", cfg.theme === "light" || (cfg.theme === "auto" && media.matches));
    theme(); media.addEventListener?.("change", theme);
    root.classList.toggle("right", cfg.position === "right");
    root.style.setProperty("--b", (Number(cfg.offsetBottom) >= 0 ? Number(cfg.offsetBottom) : 20) + "px");
    root.style.setProperty("--s", (Number(cfg.offsetSide) >= 0 ? Number(cfg.offsetSide) : 20) + "px");
    $(".title b").textContent = cfg.botName;
    // لوگوی سفارشی: روی دکمه و سربرگ (فقط از همین سرور بارگذاری می‌شود)
    const logo = () => { const i = el("img"); i.src = BASE + cfg.logo; i.alt = ""; i.decoding = "async"; return i; };
    if (cfg.logo) $(".avatar").replaceChildren(logo());

    const setError = (t = "") => { error.textContent = t; };
    const bottom = () => { list.scrollTop = list.scrollHeight; };
    const paintState = () => {
      root.classList.toggle("waiting", status === "waiting");
      $(".state span").textContent = status === "human" ? "در حال گفتگو با پشتیبان" : status === "waiting" ? "در انتظار پشتیبان…" : status === "closed" ? "گفتگو بسته شد" : "پاسخ‌گوی هوشمند · آنلاین";
      $(".agentBtn").hidden = status === "waiting" || status === "human";
      chips.hidden = status === "waiting" || status === "human";
      contact.classList.toggle("show", status === "waiting" && !online && !contactSaved);
      waiting(status === "waiting");
      if (painted === "waiting" && status === "human" && open) celebrate();
      painted = status;
    };

    function bubble(role, text) {
      const n = el("div", "msg " + role + (role === "user" ? "" : " glass"));
      const body = el("span");
      fill(body, text);
      if (role === "agent") n.append(el("span", "who", "پشتیبان"));
      n.append(body);
      list.append(n);
      return { n, body };
    }
    function add(m) {
      if (seen.has(m.id)) return;
      seen.add(m.id);
      last = Math.max(last, m.id);
      list.querySelector(".faq")?.remove();
      bubble(m.role, m.text);
      if (!open && m.role !== "user") root.classList.add("unread");
      bottom();
    }

    function reset() {
      list.textContent = ""; seen = new Set(); last = 0; contactSaved = false; setError();
      bubble("ai", cfg.welcome);
      if (cfg.faqs?.length) {
        const box = el("div", "faq glass");
        box.append(el("h3", "", "سؤالات متداول"));
        cfg.faqs.forEach((q) => {
          const b = el("button");
          b.type = "button";
          b.append(el("span", "", q));
          b.insertAdjacentHTML("beforeend", svg("chevron"));
          b.onclick = () => submit(q);
          box.append(b);
        });
        list.append(box);
      }
      paintGate();
      chips.textContent = "";
      cfg.suggestions.forEach((s) => {
        const b = el("button", "chip glass", s);
        b.type = "button";
        b.onclick = () => submit(s);
        chips.append(b);
      });
      paintState();
    }

    $(".cancel").onclick = async () => {
      try { await api("resume", {}); status = "ai"; paintState(); delay = 1000; schedule(200); }
      catch (e) { setError(e.message); }
    };

    // بدون هدر سفارشی و با نوع متنی؛ مرورگر درخواست اضافهٔ CORS (preflight) نمی‌فرستد
    const post = (action, body) => fetch(`${BASE}/api/chat/${action}`, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=UTF-8" },
      body: JSON.stringify({ id: session?.id, token: session?.token, ...body }),
    });
    async function api(action, body) {
      const r = await post(action, body);
      if (r.status === 401) { session = null; store.set(null); status = "ai"; reset(); throw new Error("گفتگوی قبلی منقضی شده؛ دوباره بفرستید"); }
      if (r.status === 400 && action === "session") { profile = null; who.set(null); paintGate(); }
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || "ارسال ناموفق بود");
      return r;
    }
    async function ensureSession() {
      if (session) return;
      session = await (await api("session", { page: location.href, name: profile?.name, phone: profile?.phone })).json();
      store.set(session);
    }
    const setStatus = (d) => {
      status = d.status || status; online = d.online;
      if (session) store.set((session = { ...session, status }));
      paintState();
    };

    // دریافت پیام‌های پشتیبان: فقط وقتی لازم است و هرچه گفتگو ساکت‌تر، با فاصلهٔ بیشتر
    const live = () => status === "waiting" || status === "human";
    const quiet = () => Date.now() - lastActive;
    const needsPoll = () => session && !document.hidden && (live() || (open && quiet() < 300000));
    function pace() {
      if (!live()) return Math.min(Math.max(delay * 1.6, 10000), 60000);
      const max = quiet() > 900000 ? 60000 : quiet() > 180000 ? 20000 : 10000;
      return Math.max(Math.min(delay * 1.3, max), open ? 0 : 15000);
    }
    function schedule(ms) {
      clearTimeout(pollTimer);
      if (needsPoll()) pollTimer = setTimeout(poll, ms ?? delay);
    }
    /** فعالیت کاربر فاصلهٔ بررسی را دوباره کوتاه می‌کند */
    function wake() {
      const slow = delay > 10000 || quiet() > 300000;
      lastActive = Date.now();
      if (slow && !sending) { delay = 3000; schedule(); }
    }
    async function poll() {
      if (sending) return schedule();
      try {
        const r = await post("poll", { after: last });
        if (r.status === 401) { session = null; store.set(null); status = "ai"; return reset(); }
        if (!r.ok) throw 0;
        const d = await r.json();
        if (sending) return schedule();
        d.messages.forEach(add);
        setStatus(d);
        if (d.messages.length) { lastActive = Date.now(); delay = 3000; }
        else delay = pace();
      } catch { delay = Math.min(delay * 2, 60000); }
      schedule();
    }

    async function submit(text) {
      text = text.trim();
      if (!text || sending) return;
      sending = true; send.disabled = true; setError(); lastActive = Date.now();
      input.value = ""; input.style.height = "";
      list.querySelector(".faq")?.remove();
      const temp = bubble("user", text);
      let typing, stream, raw = "", delivered = false;
      const showTyping = () => {
        typing = el("div", "msg ai glass typing");
        typing.append(el("i"), el("i"), el("i"));
        list.append(typing); bottom();
      };
      const dropStream = () => { stream?.n.remove(); stream = null; raw = ""; };
      if (status === "ai" || status === "closed") showTyping();
      bottom();
      try {
        await ensureSession();
        const res = await api("message", { text });
        const reader = res.body.getReader(), decoder = new TextDecoder();
        let buf = "";
        for (;;) {
          const { value, done } = await reader.read();
          if (done) break;
          buf += decoder.decode(value, { stream: true });
          let i;
          while ((i = buf.indexOf("\n\n")) >= 0) {
            const block = buf.slice(0, i); buf = buf.slice(i + 2);
            const ev = /^event: (.*)$/m.exec(block)?.[1], data = /^data: (.*)$/m.exec(block)?.[1];
            if (!ev || !data) continue;
            const d = JSON.parse(data);
            if (ev === "delta") {
              typing?.remove();
              stream ||= bubble("ai", "");
              fill(stream.body, (raw += d.t)); bottom();
            } else if (ev === "message") {
              if (d.role === "user") { temp.n.remove(); delivered = true; add(d); if (typing?.isConnected) list.append(typing); }
              else { typing?.remove(); if (d.role === "ai") dropStream(); add(d); }
            } else if (ev === "reset") dropStream();
            else if (ev === "searching") {
              dropStream(); typing?.remove(); showTyping();
              typing.append(el("span", "hint", "در حال جستجوی وب…")); bottom();
            }
            else if (ev === "status") setStatus(d);
          }
        }
        if (!delivered) throw new Error("ارتباط قطع شد؛ دوباره تلاش کنید");
      } catch (e) {
        if (!delivered) { temp.n.remove(); input.value = text; }
        setError(e instanceof TypeError ? "اتصال اینترنت را بررسی کنید" : e.message);
      } finally {
        typing?.remove(); dropStream();
        sending = false; send.disabled = !input.value.trim(); delay = 2500; schedule(delivered ? 600 : delay);
      }
    }

    function toggle(next) {
      open = next;
      lastActive = Date.now();
      root.classList.toggle("open", open);
      fab.setAttribute("aria-expanded", open);
      fab.innerHTML = (cfg.logo && !open ? "" : svg(open ? "close" : "chat")) + '<span class="badge"></span>';
      if (cfg.logo && !open) fab.prepend(logo());
      fab.classList.toggle("logo", !!cfg.logo && !open);
      if (open) {
        root.classList.remove("unread");
        if (!fontLoaded) {
          fontLoaded = true;
          try { new FontFace("GlassArad", `url(${BASE}/fonts/arad.woff2)`, { weight: "100 800", display: "swap" }).load().then((f) => document.fonts.add(f), () => {}); } catch {}
        }
        if (!loaded) { loaded = true; if (session) { delay = 2500; poll(); } }
        setTimeout(() => { bottom(); if (innerWidth > 520) input.focus(); }, 60);
      } else fab.focus();
      delay = 2500; schedule();
    }

    fab.onclick = () => toggle(!open);
    $(".closeBtn").onclick = () => toggle(false);
    root.addEventListener("keydown", (e) => { if (e.key === "Escape" && open) toggle(false); });
    $(".newBtn").onclick = () => {
      if (sending) return;
      if ((status === "waiting" || status === "human") && !confirm("گفتگوی فعلی با پشتیبان رها شود؟")) return;
      clearTimeout(pollTimer); session = null; store.set(null); status = "ai"; reset();
    };
    $(".agentBtn").onclick = async () => {
      try { await ensureSession(); await api("handoff", {}); status = "waiting"; delay = 2500; paintState(); schedule(200); }
      catch (e) { setError(e.message); }
    };
    contact.onsubmit = async (e) => {
      e.preventDefault();
      try { await api("contact", { contact: contact.querySelector("input").value }); contactSaved = true; setError(); paintState(); schedule(200); }
      catch (err) { setError(err.message); }
    };
    $(".composer").onsubmit = (e) => { e.preventDefault(); submit(input.value); };
    input.oninput = () => {
      wake();
      send.disabled = sending || !input.value.trim();
      input.style.height = ""; input.style.height = Math.min(input.scrollHeight, 112) + "px";
    };
    input.onkeydown = (e) => { if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); submit(input.value); } };
    list.addEventListener("pointerdown", wake);
    document.addEventListener("visibilitychange", () => { if (!document.hidden) { delay = 2500; schedule(300); } else clearTimeout(pollTimer); });

    reset();
    if (session && (status === "waiting" || status === "human")) { loaded = true; poll(); }
  }

  const start = () => ("requestIdleCallback" in window ? requestIdleCallback(init, { timeout: 2000 }) : setTimeout(init, 200));
  document.readyState === "loading" ? addEventListener("DOMContentLoaded", start) : start();
})();
