import { bump, one, q, usageToday, type Conversation, type Message, type Role, type Status } from "./db";
import { agentsOnline, settings } from "./settings";
import { faqAnswer, retrieve } from "./search";
import { normalize, wantsHuman } from "./text";
import { streamReply, type AiResult } from "./ai";
import { searchKey, scrubQuery, shouldSearch, webSearch } from "./websearch";
import { sitemapList } from "./crawler";
import { checkOutput, isAttack, safeStream } from "./guard";
import { isStoreOnly } from "./websearch";
import { allow } from "./ratelimit";
import { aiConfig, aiError } from "./aiconfig";

export const conversation = (id: string) => one<Conversation>("SELECT * FROM conversations WHERE id=$1", [id]);
export const publicConversation = <T extends Conversation>(c: T) => {
  const { token_hash: _, ...rest } = c;
  return rest;
};
export const messagesAfter = (id: string, after = 0) =>
  q<Message>("SELECT * FROM messages WHERE conversation_id=$1 AND id>$2 ORDER BY id LIMIT 500", [id, after]);

/** وضعیت گفتگو، پیام‌های تازه و آخرین حضور پشتیبان در یک رفت‌وبرگشت به دیتابیس */
export const pollState = (id: string, after: number) =>
  one<{ token_hash: string; status: Status; seen: string | null; messages: Message[] }>(
    `SELECT c.token_hash, c.status, (SELECT value FROM settings WHERE key='_seen') AS seen,
       (SELECT coalesce(json_agg(m ORDER BY m.id), '[]'::json) FROM
         (SELECT * FROM messages WHERE conversation_id=c.id AND id>$2 ORDER BY id LIMIT 100) m) AS messages
     FROM conversations c WHERE c.id=$1`, [id, after]);

export async function addMessage(id: string, role: Role, text: string): Promise<Message> {
  const now = Date.now();
  const [m] = await q<Message>(
    "INSERT INTO messages(conversation_id,role,text,created_at) VALUES($1,$2,$3,$4) RETURNING *", [id, role, text, now]);
  await q("UPDATE conversations SET updated_at=$2, unread=unread+$3 WHERE id=$1", [id, now, role === "user" ? 1 : 0]);
  return m;
}

export const setStatus = (id: string, status: Status, reason = "") =>
  q("UPDATE conversations SET status=$2, handoff_reason=$3, updated_at=$4 WHERE id=$1", [id, status, reason, Date.now()]);

/** انتقال اتمیک به صف پشتیبانی؛ دوباره‌کاری ندارد */
export async function handoff(id: string, reason: string): Promise<Message[]> {
  const [c] = await q<{ contact: string }>(
    `UPDATE conversations SET status='waiting', handoff_reason=$2, updated_at=$3
     WHERE id=$1 AND status IN ('ai','closed') RETURNING contact`, [id, reason, Date.now()]);
  if (!c) return [];
  await bump("handoff");
  const s = await settings();
  const offline = !c.contact && !(await agentsOnline());
  return [await addMessage(id, "system", offline ? `${s.handoffMessage}\n${s.offlineMessage}` : s.handoffMessage)];
}

/** قفل هر گفتگو تا دو پاسخ هم‌زمان ساخته نشود (منقضی‌شونده) */
export async function lock(id: string) {
  const now = Date.now();
  const rows = await q("UPDATE conversations SET busy_until=$2 WHERE id=$1 AND busy_until<$3 RETURNING id", [id, now + 60_000, now]);
  return rows.length > 0;
}

/** منطق اصلی: سؤال متداول ← هوش مصنوعی ← پشتیبان انسانی. پیش از فراخوانی باید lock گرفته شود. */
export async function respond(id: string, text: string, emit: (event: string, data: unknown) => void) {
  try {
    if ((await conversation(id))?.status === "closed") await setStatus(id, "ai");
    emit("message", await addMessage(id, "user", text));
    const status = async () => (await conversation(id))?.status;
    if ((await status()) !== "ai") return;

    const toHuman = async (reason: string) => {
      (await handoff(id, reason)).forEach((m) => emit("message", m));
      emit("status", { status: await status(), online: await agentsOnline() });
    };
    if (wantsHuman(text)) return await toHuman("درخواست کاربر");

    const ready = await faqAnswer(text);
    if (ready) { await bump("direct"); emit("message", await addMessage(id, "ai", ready)); return; }

    const s = await settings();
    const reply = async (body: string) => emit("message", await addMessage(id, "ai", body));
    if (isAttack(text)) { await bump("blocked"); return await reply(s.refusalMessage); }
    if (!s.aiEnabled) return await toHuman("هوش مصنوعی خاموش است");
    if ((await usageToday("ai")) >= s.dailyAiLimit) return await toHuman("سقف روزانهٔ هوش مصنوعی");
    if (!(await allow(`ai:${id}`, s.perChatLimit, 86_400))) return await toHuman("سقف پیام هوشمند این گفتگو");

    const history = await q<Message>(
      "SELECT * FROM (SELECT * FROM messages WHERE conversation_id=$1 ORDER BY id DESC LIMIT 8) h ORDER BY id", [id]);
    // سؤال قبلی کاربر هم در جستجو لحاظ می‌شود تا پرسش‌های دنباله‌دار گم نشوند
    const query = history.filter((m) => m.role === "user").slice(-2).map((m) => m.text).join(" ");
    const ownSites = [...sitemapList(s.sitemapUrl), ...s.allowedOrigins.split(/[\s,]+/)].filter(Boolean);
    await bump("ai");
    try {
      const ai = await aiConfig();
      const found = await retrieve(query);
      const context = found.text;
      const deadline = Date.now() + 50_000;
      const key = s.webSearch ? (await searchKey()).key : "";
      const canSearch = !!key && (await usageToday("search")) < s.webDailyLimit;

      let streamed = false;
      const onText = safeStream(ownSites, (t) => { streamed = true; emit("delta", { t }); });

      // جستجوی وب: همین‌جا و بدون انتظار برای درخواست مدل، وقتی پایگاه دانش کافی نیست یا سؤال فنی است
      const found2: { web?: string } = {};
      const lookup = async (term: string) => {
        term = scrubQuery(term);
        if (!term) return false;
        emit("searching", {});
        await bump("search");
        const res = await webSearch(term, key).catch((e) => { console.error("[search]", e.message); return ""; });
        if (res) found2.web = res;
        return !!res;
      };
      // پرسش کوتاه و دنباله‌دار («چند وات است؟») با نام محصول پیدا شده کامل می‌شود
      const topic = (found.product && text.length < 40 && /(^|\s)(این|آن|اون|همین)(\s|$)/.test(normalize(text)) ? `${found.product} ` : "") + text;
      if (canSearch && shouldSearch(text, found.hits, context)) await lookup(topic);

      const ask = (extra = 0) => streamReply(s, ai, { context, canSearch: canSearch && found2.web === undefined, web: found2.web }, history, onText, deadline, extra);
      let result: AiResult = await ask();
      // مدل استدلالی گاهی همهٔ توکن‌ها را برای «فکر کردن» مصرف می‌کند؛ یک بار با سقف بیشتر دوباره
      if (result.action === "empty") result = await ask(1500);
      // مدل خودش جستجو خواست، یا قصد داشت به کارشناس بدهد ولی هنوز در وب نگشته‌ایم
      if (canSearch && found2.web === undefined && !streamed &&
          (result.action === "search" || ((result.action === "handoff" || result.action === "empty") && !isStoreOnly(text)))) {
        if (await lookup(result.action === "search" ? result.query : topic)) result = await ask();
      }
      const searched = found2.web !== undefined;
      // اگر در این فاصله پشتیبان وارد شد، پاسخ AI دور ریخته می‌شود
      if ((await status()) !== "ai") return emit("reset", {});
      const output = result.text ? checkOutput(result.text, ownSites) : "";
      if (result.action === "offtopic" || output === null) {
        await bump("blocked");
        emit("reset", {});
        return await reply(s.refusalMessage);
      }
      if (output) await reply(searched ? `${output}\n\nℹ️ توضیح فنی بر اساس جستجوی وب است.` : output);
      else emit("reset", {});
      // درخواست جستجوی اجرا نشده یا تکراری هم به کارشناس می‌رسد
      if (result.action) await toHuman(result.action === "empty" ? "پاسخی از مدل دریافت نشد" : "هوش مصنوعی پاسخ را نمی‌دانست");
    } catch (e) {
      console.error("[ai]", e instanceof Error ? e.message : e);
      emit("reset", {});
      if ((await status()) === "ai") await toHuman(aiError(e));
    }
  } finally {
    await q("UPDATE conversations SET busy_until=0 WHERE id=$1", [id]);
  }
}
