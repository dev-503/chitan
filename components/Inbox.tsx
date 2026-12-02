"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { api, clock, fa, Icon, when } from "./ui";
import type { Conversation, Message, Status } from "../lib/db";

type Item = Omit<Conversation, "token_hash"> & { last: string };
type Stats = { waiting: number; ai: number; direct: number; handoff: number };
const LABEL: Record<Status, string> = { ai: "هوش مصنوعی", waiting: "منتظر پاسخ", human: "پشتیبان", closed: "بسته" };
const FILTERS = [["all", "همه"], ["waiting", "منتظر"], ["human", "پشتیبان"], ["ai", "هوشمند"]] as const;

function beep() {
  try {
    const ctx = new AudioContext();
    [880, 1175].forEach((f, i) => {
      const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime + i * 0.14;
      o.frequency.value = f;
      g.gain.setValueAtTime(0.12, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.3);
      o.connect(g).connect(ctx.destination);
      o.start(t); o.stop(t + 0.3);
    });
    setTimeout(() => ctx.close(), 800);
  } catch { /* مرورگر اجازهٔ صدا نداده */ }
}

const IDLE_AFTER = 600_000;

/**
 * همگام‌سازی تطبیقی: پس از تغییر سریع (۳ ثانیه)، در سکوت کم‌کم کندتر (تا ۸ یا ۱۵ ثانیه)،
 * در تب پنهان یا وقتی کاربر ۱۰ دقیقه کاری نکرده هر ۳۰ ثانیه. خروجی: اجرای فوری.
 */
function useAdaptivePoll(fn: () => Promise<boolean>, max: number) {
  const kick = useRef(() => {});
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>, alive = true, running = false, again = false, delay = 3000, input = Date.now();
    const loop = async () => {
      clearTimeout(timer);
      if (running) { again = true; return; }
      running = true;
      const changed = await fn().catch(() => false);
      running = false;
      if (!alive) return;
      delay = changed ? 3000 : Math.min(delay * 1.5, max);
      const slow = document.hidden || Date.now() - input > IDLE_AFTER;
      timer = setTimeout(loop, again ? ((again = false), 0) : slow ? 30_000 : delay);
    };
    const active = () => {
      const wasIdle = Date.now() - input > IDLE_AFTER;
      input = Date.now();
      if (wasIdle) loop();
    };
    const visible = () => { if (!document.hidden) { input = Date.now(); loop(); } };
    kick.current = () => { delay = 3000; loop(); };
    const events = ["pointerdown", "pointermove", "keydown"] as const;
    events.forEach((e) => addEventListener(e, active, { passive: true }));
    document.addEventListener("visibilitychange", visible);
    loop();
    return () => {
      alive = false; clearTimeout(timer);
      events.forEach((e) => removeEventListener(e, active));
      document.removeEventListener("visibilitychange", visible);
    };
  }, [fn, max]);
  return useCallback(() => kick.current(), []);
}

type ThreadData = { conversation: Item; messages: Message[] };
type Sync = { v: string; list?: Item[]; stats?: Stats; thread: ThreadData | null };

export default function Inbox({ visible, onWaiting }: { visible: boolean; onWaiting: (n: number) => void }) {
  const [list, setList] = useState<Item[]>();
  const [stats, setStats] = useState<Stats>();
  const [filter, setFilter] = useState<(typeof FILTERS)[number][0]>("all");
  const [active, setActive] = useState("");
  const [error, setError] = useState("");
  const known = useRef<Set<string> | null>(null);

  const [thread, setThread] = useState<{ id: string; conv?: Item; messages: Message[] }>({ id: "", messages: [] });
  const version = useRef("");
  const cursor = useRef({ id: "", last: 0 });
  const open = visible ? active : "";

  // یک درخواست برای فهرست، آمار و گفتگوی باز
  const sync = useCallback(async () => {
    try {
      if (cursor.current.id !== open) cursor.current = { id: open, last: 0 };
      const { id, last } = cursor.current;
      const d = await api<Sync>(`conversations?v=${encodeURIComponent(version.current)}${id ? `&open=${id}&after=${last}` : ""}`);
      setError("");
      let changed = false;
      if (d.thread && cursor.current.id === id) {
        const { conversation, messages } = d.thread;
        if (messages.length) { cursor.current.last = Math.max(cursor.current.last, ...messages.map((m) => m.id)); changed = true; }
        setThread((old) => {
          const kept = old.id === id ? old.messages : [];
          return { id, conv: conversation, messages: [...kept, ...messages.filter((m) => !kept.some((k) => k.id === m.id))] };
        });
      }
      version.current = d.v;
      if (d.list && d.stats) {
        changed = true;
        setList(d.list); setStats(d.stats);
        onWaiting(d.stats.waiting);
        const waiting = d.list.filter((c) => c.status === "waiting").map((c) => c.id);
        if (known.current && waiting.some((x) => !known.current!.has(x))) beep();
        known.current = new Set(waiting);
        document.title = d.stats.waiting ? `(${fa(d.stats.waiting)}) منتظر پاسخ` : "پنل مدیریت";
      }
      return changed;
    } catch (e) { setError((e as Error).message); return false; }
  }, [open, onWaiting]);
  const refresh = useAdaptivePoll(sync, open ? 8000 : 15_000);

  const shown = list?.filter((c) => filter === "all" || c.status === filter);
  const current = list?.find((c) => c.id === active);

  return (
    <>
      <div className="stats">
        {([["منتظر پاسخ", stats?.waiting], ["پاسخ AI امروز", stats?.ai], ["پاسخ فوری (رایگان)", stats?.direct], ["انتقال امروز", stats?.handoff]] as const).map(([label, v]) => (
          <div className="glass stat" key={label}><b>{v === undefined ? "–" : fa(v)}</b><span>{label}</span></div>
        ))}
      </div>
      <div className={`inbox ${active ? "has-active" : ""}`}>
        <section className="glass panel list-panel">
          <div className="segment">
            {FILTERS.map(([id, label]) => (
              <button key={id} className={filter === id ? "active" : ""} onClick={() => setFilter(id)}>{label}</button>
            ))}
          </div>
          {error && <div className="error">{error}</div>}
          <div className="scroll">
            {shown?.length === 0 && <div className="empty">هنوز گفتگویی در این بخش نیست.</div>}
            {shown?.map((c) => (
              <button key={c.id} className={`row ${c.id === active ? "active" : ""} ${c.status}`} onClick={() => { if (c.id !== active) { setThread({ id: "", messages: [] }); cursor.current = { id: "", last: 0 }; setActive(c.id); } }}>
                <span className="avatar">{c.status === "ai" ? "✦" : c.status === "closed" ? "✓" : "●"}</span>
                <span className="grow">
                  <span className="line"><b>{c.name || c.contact || `بازدیدکننده ${c.id.slice(0, 5)}`}</b><small>{when(c.updated_at)}</small></span>
                  <span className="line"><span className="preview">{c.last}</span>{c.unread > 0 && c.id !== active && <em>{fa(c.unread)}</em>}</span>
                  <span className={`tag ${c.status}`}>{LABEL[c.status]}</span>
                </span>
              </button>
            ))}
          </div>
        </section>
        <section className="glass panel thread">
          {active && visible ? (
            <Thread key={active} id={active} info={current} conv={thread.id === active ? thread.conv : undefined}
              messages={thread.id === active ? thread.messages : []} onChange={refresh} onBack={() => { setThread({ id: "", messages: [] }); cursor.current = { id: "", last: 0 }; setActive(""); }} />
          ) : (
            <div className="empty big"><div className="logo">✦</div>یک گفتگو را انتخاب کنید</div>
          )}
        </section>
      </div>
    </>
  );
}

function Thread({ id, info, conv, messages, onChange, onBack }: {
  id: string; info?: Item; conv?: Item; messages: Message[]; onChange: () => void; onBack: () => void;
}) {
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const end = useRef<HTMLDivElement>(null);

  useEffect(() => { end.current?.scrollIntoView({ block: "nearest" }); }, [messages.length]);

  const act = async (fn: () => Promise<unknown>) => {
    setError("");
    try { await fn(); onChange(); } catch (e) { setError((e as Error).message); }
  };
  async function send() {
    const value = text.trim();
    if (!value || busy) return;
    setBusy(true);
    await act(async () => {
      await api(`conversations/${id}/reply`, { text: value });
      setText("");
    });
    setBusy(false);
  }

  const c = conv ?? info;
  return (
    <>
      <header className="thread-head">
        <button className="btn icon back" onClick={onBack} aria-label="بازگشت"><Icon name="back" /></button>
        <div className="grow">
          <b>{c?.name || c?.contact || `بازدیدکننده ${id.slice(0, 5)}`}</b>
          <small>{c ? LABEL[c.status] : ""}{c?.handoff_reason ? ` · ${c.handoff_reason}` : ""}</small>
          {c?.name && c.contact && <a href={`tel:${c.contact}`} dir="ltr">{c.contact}</a>}
          {c?.page && /^https?:\/\//.test(c.page) && <a href={c.page} target="_blank" rel="noopener noreferrer">صفحهٔ کاربر ↗</a>}
        </div>
        {c?.status !== "ai" && <button className="btn" onClick={() => act(() => api(`conversations/${id}/status`, { status: "ai" }))}>سپردن به AI</button>}
        {c && c.status !== "human" && <button className="btn primary" onClick={() => act(() => api(`conversations/${id}/status`, { status: "human" }))}>تحویل گرفتن</button>}
        {c?.status !== "closed" && <button className="btn" onClick={() => act(() => api(`conversations/${id}/status`, { status: "closed" }))}>بستن</button>}
        <button className="btn icon" aria-label="حذف گفتگو" onClick={async () => {
          if (!confirm("این گفتگو برای همیشه حذف شود؟")) return;
          await api(`conversations/${id}`, {}, "DELETE"); onBack(); onChange();
        }}><Icon name="trash" /></button>
      </header>
      <div className="scroll messages">
        {messages.map((m) => (
          <div key={m.id} className={`bubble ${m.role}`}>
            {m.role === "ai" && <small>✦ دستیار هوشمند</small>}
            {m.text}
            <time>{clock(m.created_at)}</time>
          </div>
        ))}
        <div ref={end} />
      </div>
      {error && <div className="error">{error}</div>}
      <form className="composer" onSubmit={(e) => { e.preventDefault(); send(); }}>
        <textarea rows={1} value={text} maxLength={4000} placeholder="پاسخ شما…" aria-label="پاسخ"
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(); } }} />
        <button className="send" disabled={!text.trim() || busy} aria-label="ارسال"><Icon name="send" /></button>
      </form>
    </>
  );
}
