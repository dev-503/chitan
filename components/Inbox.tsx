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

/** اجرای دوره‌ای بدون هم‌پوشانی؛ در تب پنهان کندتر می‌شود */
function usePoll(fn: () => Promise<void>, ms: number) {
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>, alive = true;
    const loop = async () => {
      await fn().catch(() => {});
      if (alive) timer = setTimeout(loop, document.hidden ? 15_000 : ms);
    };
    loop();
    return () => { alive = false; clearTimeout(timer); };
  }, [fn, ms]);
}

export default function Inbox({ visible, onWaiting }: { visible: boolean; onWaiting: (n: number) => void }) {
  const [list, setList] = useState<Item[]>();
  const [stats, setStats] = useState<Stats>();
  const [filter, setFilter] = useState<(typeof FILTERS)[number][0]>("all");
  const [active, setActive] = useState("");
  const [error, setError] = useState("");
  const known = useRef<Set<string> | null>(null);

  const loadList = useCallback(async () => {
    try {
      const d = await api<{ list: Item[]; stats: Stats }>("conversations");
      setList(d.list); setStats(d.stats); setError("");
      onWaiting(d.stats.waiting);
      const waiting = d.list.filter((c) => c.status === "waiting").map((c) => c.id);
      if (known.current && waiting.some((id) => !known.current!.has(id))) beep();
      known.current = new Set(waiting);
      document.title = d.stats.waiting ? `(${fa(d.stats.waiting)}) منتظر پاسخ` : "پنل مدیریت";
    } catch (e) { setError((e as Error).message); }
  }, [onWaiting]);
  usePoll(loadList, 4000);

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
              <button key={c.id} className={`row ${c.id === active ? "active" : ""} ${c.status}`} onClick={() => setActive(c.id)}>
                <span className="avatar">{c.status === "ai" ? "✦" : c.status === "closed" ? "✓" : "●"}</span>
                <span className="grow">
                  <span className="line"><b>{c.contact || `بازدیدکننده ${c.id.slice(0, 5)}`}</b><small>{when(c.updated_at)}</small></span>
                  <span className="line"><span className="preview">{c.last}</span>{c.unread > 0 && c.id !== active && <em>{fa(c.unread)}</em>}</span>
                  <span className={`tag ${c.status}`}>{LABEL[c.status]}</span>
                </span>
              </button>
            ))}
          </div>
        </section>
        <section className="glass panel thread">
          {active && visible ? (
            <Thread key={active} id={active} info={current} onChange={loadList} onBack={() => setActive("")} />
          ) : (
            <div className="empty big"><div className="logo">✦</div>یک گفتگو را انتخاب کنید</div>
          )}
        </section>
      </div>
    </>
  );
}

function Thread({ id, info, onChange, onBack }: { id: string; info?: Item; onChange: () => void; onBack: () => void }) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [conv, setConv] = useState<Item>();
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const last = useRef(0);
  const end = useRef<HTMLDivElement>(null);

  const append = useCallback((incoming: Message[]) => {
    if (!incoming.length) return;
    last.current = Math.max(last.current, ...incoming.map((m) => m.id));
    setMessages((old) => [...old, ...incoming.filter((m) => !old.some((o) => o.id === m.id))]);
  }, []);
  const load = useCallback(async () => {
    const d = await api<{ conversation: Item; messages: Message[] }>(`conversations/${id}?after=${last.current}`);
    setConv(d.conversation);
    append(d.messages);
  }, [id, append]);
  usePoll(load, 2500);
  useEffect(() => { end.current?.scrollIntoView({ block: "nearest" }); }, [messages.length]);

  const act = async (fn: () => Promise<unknown>) => {
    setError("");
    try { await fn(); await load(); onChange(); } catch (e) { setError((e as Error).message); }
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
          <b>{c?.contact || `بازدیدکننده ${id.slice(0, 5)}`}</b>
          <small>{c ? LABEL[c.status] : ""}{c?.handoff_reason ? ` · ${c.handoff_reason}` : ""}</small>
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
