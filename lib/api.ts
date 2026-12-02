import { one, q, today, type Conversation, type Faq, type Knowledge, type Product } from "./db";
import { isOnline, markOnline, saveSettings, settings } from "./settings";
import { sse } from "./sse";
import { COOKIE, configured, cookieValue, createSession, randomId, safeEqual, sha, validSession } from "./auth";
import { allow, allowLocal, clientIp } from "./ratelimit";
import { addMessage, conversation, handoff, lock, messagesAfter, pollState, publicConversation, respond, setStatus } from "./chat";
import { cronSync, discover, processBatch, savePage, syncStatus } from "./crawler";
import { normalize } from "./text";
import { clearFaqCache } from "./search";
import { aiConfig, aiError, checkBase, listModels, saveAiConfig } from "./aiconfig";
import { streamReply } from "./ai";
import { SEARCH_HOST, searchError, searchKey, webSearch } from "./websearch";
import { deleteSecret, writeSecret } from "./secrets";

type Body = Record<string, unknown>;
const json = (data: unknown, status = 200, headers: Record<string, string> = {}) =>
  Response.json(data, { status, headers: { "Cache-Control": "no-store", ...headers } });
const str = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
/** موبایل ایران: ارقام فارسی/عربی، +98 و 0098 پذیرفته و به 09xxxxxxxxx تبدیل می‌شود */
export function mobile(v: unknown) {
  const d = String(v ?? "").replace(/[۰-۹]/g, (c) => String(c.charCodeAt(0) - 0x06f0)).replace(/[٠-٩]/g, (c) => String(c.charCodeAt(0) - 0x0660)).replace(/[\s\-()]/g, "");
  const m = /^(?:\+98|0098|98|0)?(9\d{9})$/.exec(d);
  return m ? `0${m[1]}` : "";
}
const TOO_MANY = "درخواست‌ها زیاد است؛ کمی صبر کنید";

async function readBody(req: Request): Promise<Body> {
  if (Number(req.headers.get("content-length") || 0) > 200_000) return {};
  try {
    const text = await req.text();
    if (text.length > 200_000) return {};
    const v = JSON.parse(text);
    return v && typeof v === "object" ? v : {};
  } catch { return {}; }
}

/* ───────── API عمومی ویجت ───────── */

async function cors(req: Request): Promise<Record<string, string> | null> {
  const origin = req.headers.get("origin");
  if (!origin) return {};
  const list = (await settings()).allowedOrigins.split(/[\s,]+/).filter(Boolean).map((o) => o.replace(/\/+$/, ""));
  let own = false;
  try { own = new URL(origin).host === req.headers.get("host"); } catch { /* origin نامعتبر */ }
  if (list.length && !own && !list.includes(origin)) return null;
  return {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Headers": "Content-Type, Authorization",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Max-Age": "86400",
    Vary: "Origin",
  };
}

const bearer = (req: Request, body: Body) => str(body.token, 80) || (req.headers.get("authorization")?.replace(/^Bearer /, "") ?? "");

async function visitor(token: string, id: string): Promise<Conversation | null> {
  if (!id || !token) return null;
  const c = await conversation(id);
  return c && safeEqual(sha(token), c.token_hash) ? c : null;
}

async function chatApi(req: Request, action: string, url: URL): Promise<Response> {
  const ip = clientIp(req);
  if (!allowLocal(`ip:${ip}`, 120)) return json({ error: TOO_MANY }, 429, { "Access-Control-Allow-Origin": "*" });
  if (action === "logo" && req.method === "GET") {
    const row = await one<{ value: string }>("SELECT value FROM settings WHERE key='_logo'");
    const m = row && /^data:(image\/(?:png|jpeg|webp));base64,(.+)$/.exec(row.value);
    if (!m) return json({ error: "پیدا نشد" }, 404);
    return new Response(Buffer.from(m[2], "base64"), { headers: {
      "Content-Type": m[1], "X-Content-Type-Options": "nosniff", "Cross-Origin-Resource-Policy": "cross-origin",
      "Cache-Control": "public, max-age=86400", "Vercel-CDN-Cache-Control": "max-age=604800" } });
  }
  const h = await cors(req);
  if (!h) return json({ error: "این دامنه مجاز نیست" }, 403);
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: h });

  if (action === "config" && req.method === "GET") {
    const s = await settings();
    // پاسخ عمومی است و در CDN ورسل کش می‌شود؛ بیشتر بازدیدها به تابع سرور نمی‌رسند
    const [faqs, logo] = await Promise.all([
      q<{ question: string }>("SELECT question FROM faqs WHERE active ORDER BY sort, id LIMIT 6"),
      one<{ v: string }>("SELECT left(md5(value),8) AS v FROM settings WHERE key='_logo'"),
    ]);
    return json({
      botName: s.botName, welcome: s.welcome, theme: s.theme, position: s.position,
      offsetBottom: s.offsetBottom, offsetSide: s.offsetSide, prechat: s.prechat, prechatIntro: s.prechatIntro,
      logo: logo ? `/api/chat/logo?v=${logo.v}` : "",
      suggestions: s.suggestions.split("\n").map((x) => x.trim()).filter(Boolean).slice(0, 5),
      faqs: faqs.map((f) => f.question),
    }, 200, {
      ...h, Vary: "Origin",
      "Cache-Control": "public, max-age=60",
      "Vercel-CDN-Cache-Control": "max-age=300, stale-while-revalidate=600",
    });
  }

  if (action === "session" && req.method === "POST") {
    if (!(await allow(`new:${ip}`, 10, 600))) return json({ error: TOO_MANY }, 429, h);
    const body = await readBody(req);
    const name = str(body.name, 80).replace(/\s+/g, " "), phone = mobile(body.phone);
    if ((await settings()).prechat) {
      if (name.length < 2) return json({ error: "نام و نام خانوادگی را وارد کنید" }, 400, h);
      if (!phone) return json({ error: "شمارهٔ موبایل معتبر نیست (مثل ۰۹۱۲۱۲۳۴۵۶۷)" }, 400, h);
    }
    const id = randomId(12), token = randomId(24), now = Date.now();
    await q("INSERT INTO conversations(id,token_hash,page,name,contact,created_at,updated_at) VALUES($1,$2,$3,$4,$5,$6,$6)",
      [id, sha(token), str(body.page, 500), name, phone, now]);
    return json({ id, token }, 201, h);
  }

  const body = req.method === "POST" ? await readBody(req) : {};
  const id = str(body.id, 40) || url.searchParams.get("id") || "";
  const token = bearer(req, body);
  const denied = () => json({ error: "گفتگو پیدا نشد" }, 401, h);

  // پرتکرارترین درخواست: احراز هویت، پیام‌ها و حضور پشتیبان با یک پرس‌وجو
  if (action === "poll") {
    if (!id || !token) return denied();
    if (!allowLocal(`poll:${id}`, 60)) return json({ error: TOO_MANY }, 429, h);
    const after = Math.floor(Number(body.after ?? url.searchParams.get("after"))) || 0;
    const r = await pollState(id, after);
    if (!r || !safeEqual(sha(token), r.token_hash)) return denied();
    const live = r.status === "waiting" || r.status === "human";
    return json({ messages: r.messages, status: r.status, online: live ? isOnline(r.seen) : true }, 200, h);
  }
  const c = await visitor(token, id);
  if (!c) return denied();

  if (req.method !== "POST") return json({ error: "نامعتبر" }, 405, h);

  if (action === "message") {
    const text = str(body.text, 1000);
    if (!text) return json({ error: "پیام خالی است" }, 400, h);
    const [today, perChat, perIp] = await Promise.all([
      allow(`day:${ip}`, 300, 86_400), allow(`msg:${c.id}`, 15), allow(`msgip:${ip}`, 40)]);
    if (!today) return json({ error: "سقف پیام امروز پر شده است" }, 429, h);
    if (!perChat || !perIp)
      return json({ error: "خیلی سریع پیام می‌دهید؛ کمی صبر کنید" }, 429, h);
    if (!(await lock(c.id))) return json({ error: "پاسخ قبلی هنوز در حال آماده‌شدن است" }, 409, h);
    return sse((send) => respond(c.id, text, send), h);
  }
  if (action === "handoff") {
    await handoff(c.id, "درخواست کاربر");
    return json({ ok: true }, 200, h);
  }
  if (action === "resume") {
    if (c.status === "waiting") {
      await setStatus(c.id, "ai");
      await addMessage(c.id, "system", "گفتگو با دستیار هوشمند ادامه پیدا کرد.");
    }
    return json({ ok: true }, 200, h);
  }
  if (action === "contact") {
    const contact = str(body.contact, 120);
    if (contact.length < 5 || !(await allow(`contact:${c.id}`, 3, 600))) return json({ error: "اطلاعات تماس نامعتبر است" }, 400, h);
    await q("UPDATE conversations SET contact=$2 WHERE id=$1", [c.id, contact]);
    await addMessage(c.id, "system", "اطلاعات تماس شما ثبت شد ✓");
    return json({ ok: true }, 200, h);
  }
  return json({ error: "پیدا نشد" }, 404, h);
}

/* ───────── API پنل مدیریت ───────── */

async function readThread(id: string, after: number) {
  const c = await conversation(id);
  if (!c) return null;
  if (c.unread) await q("UPDATE conversations SET unread=0 WHERE id=$1", [id]);
  return { conversation: publicConversation({ ...c, unread: 0 }), messages: await messagesAfter(id, Math.floor(after) || 0) };
}

/** کلید هرگز به مرورگر برنمی‌گردد؛ فقط چند نویسهٔ آخر آن */
async function aiStatus() {
  const s = await settings(true), c = await aiConfig();
  return {
    baseUrl: s.aiBaseUrl, model: s.model, activeBase: c.base, activeModel: c.model, source: c.source,
    keyHint: c.key ? `••••${c.key.length > 8 ? c.key.slice(-4) : ""}` : "",
  };
}

const sessionCookie = (req: Request, value: string, maxAge: number) => {
  const secure = new URL(req.url).protocol === "https:" || req.headers.get("x-forwarded-proto") === "https";
  return `${COOKIE}=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${secure ? "; Secure" : ""}`;
};

async function adminApi(req: Request, parts: string[], url: URL): Promise<Response> {
  const [res, id, sub] = parts;
  const method = req.method;
  // دفاع CSRF: درخواست‌های تغییردهنده باید JSON باشند
  if (method !== "GET" && !req.headers.get("content-type")?.startsWith("application/json"))
    return json({ error: "نامعتبر" }, 415);

  if (res === "login" && method === "POST") {
    if (!configured()) return json({ error: "ADMIN_PASSWORD و SESSION_SECRET را در متغیرهای محیطی تنظیم کنید" }, 500);
    if (!(await allow(`login:${clientIp(req)}`, 5, 300)) || !(await allow("login:*", 50, 300)))
      return json({ error: "تلاش زیاد؛ چند دقیقه بعد امتحان کنید" }, 429);
    const { password } = await readBody(req);
    if (!safeEqual(str(password, 200), process.env.ADMIN_PASSWORD!)) return json({ error: "رمز عبور اشتباه است" }, 401);
    const s = createSession();
    return json({ ok: true }, 200, { "Set-Cookie": sessionCookie(req, s.value, s.maxAge) });
  }
  if (!validSession(cookieValue(req, COOKIE))) return json({ error: "وارد شوید" }, 401);

  if (res === "logout" && method === "POST") {
    await q("DELETE FROM settings WHERE key='_seen'");
    return json({ ok: true }, 200, { "Set-Cookie": sessionCookie(req, "", 0) });
  }

  if (res === "conversations") {
    if (!id) {
      await markOnline();
      const openId = str(url.searchParams.get("open"), 40);
      const thread = openId ? await readThread(openId, Number(url.searchParams.get("after"))) : null;
      // اگر چیزی تغییر نکرده، فهرست و آمار دوباره خوانده و فرستاده نمی‌شوند
      const v = (await one<{ v: string }>(
        "SELECT concat(count(*), ':', max(updated_at), ':', sum(unread)) AS v FROM conversations"))!.v;
      if (v === url.searchParams.get("v")) return json({ v, thread });
      const list = await q<Conversation & { last: string }>(
        `SELECT c.*, m.last FROM conversations c
         LEFT JOIN LATERAL (SELECT left(text,90) AS last FROM messages WHERE conversation_id=c.id ORDER BY id DESC LIMIT 1) m ON TRUE
         ORDER BY (c.status='waiting') DESC, c.updated_at DESC LIMIT 100`);
      const used = Object.fromEntries((await q<{ kind: string; count: number }>(
        "SELECT kind, count FROM usage WHERE day=$1", [today()])).map((r) => [r.kind, r.count]));
      const stats = {
        waiting: list.filter((c) => c.status === "waiting").length,
        ai: used.ai ?? 0, direct: used.direct ?? 0, handoff: used.handoff ?? 0, search: used.search ?? 0, blocked: used.blocked ?? 0,
      };
      return json({ v, thread, list: list.map(publicConversation), stats });
    }
    if (!sub && method === "GET") {
      const thread = await readThread(id, Number(url.searchParams.get("after")));
      return thread ? json(thread) : json({ error: "پیدا نشد" }, 404);
    }
    const c = await conversation(id);
    if (!c) return json({ error: "پیدا نشد" }, 404);
    if (!sub && method === "DELETE") { await q("DELETE FROM conversations WHERE id=$1", [id]); return json({ ok: true }); }
    const body = await readBody(req);
    if (sub === "reply" && method === "POST") {
      const text = str(body.text, 4000);
      if (!text) return json({ error: "پیام خالی است" }, 400);
      if (c.status !== "human") await setStatus(id, "human", c.handoff_reason);
      const message = await addMessage(id, "agent", text);
      return json({ message });
    }
    if (sub === "status" && method === "POST") {
      const status = body.status;
      if (status !== "ai" && status !== "human" && status !== "closed") return json({ error: "نامعتبر" }, 400);
      await setStatus(id, status);
      return json({ ok: true });
    }
  }

  if (res === "faqs") {
    if (method === "GET") return json({ list: await q<Faq>("SELECT id,question,answer,sort,active,knowledge_id FROM faqs ORDER BY sort, id") });
    if (method === "DELETE" && id) { await q("DELETE FROM faqs WHERE id=$1", [Number(id) || 0]); clearFaqCache(); return json({ ok: true }); }
    if (method === "POST") {
      const b = await readBody(req);
      const question = str(b.question, 300), answer = str(b.answer, 4000);
      const kid = Math.floor(Number(b.knowledge_id)) || null;
      if (kid && !(await one("SELECT 1 FROM knowledge WHERE id=$1", [kid]))) return json({ error: "مطلب انتخاب‌شده پیدا نشد" }, 400);
      if (!question || (!answer && !kid)) return json({ error: "پرسش و پاسخ (یا یک مطلب از پایگاه دانش) لازم است" }, 400);
      const p = [question, answer, normalize(`${question} ${answer}`), Math.floor(Number(b.sort)) || 0, b.active !== false, kid];
      if (id) await q("UPDATE faqs SET question=$1,answer=$2,search=$3,sort=$4,active=$5,knowledge_id=$6 WHERE id=$7", [...p, Number(id) || 0]);
      else await q("INSERT INTO faqs(question,answer,search,sort,active,knowledge_id) VALUES($1,$2,$3,$4,$5,$6)", p);
      clearFaqCache();
      return json({ ok: true });
    }
  }

  if (res === "knowledge") {
    if (method === "GET") return json({ list: await q<Knowledge>("SELECT id,title,content,source_url,fetched_at FROM knowledge ORDER BY id DESC") });
    if (method === "DELETE" && id) {
      await q("DELETE FROM knowledge WHERE id=$1", [Number(id) || 0]);
      clearFaqCache();
      return json({ ok: true });
    }
    // ایمپورت گروهی (فایل‌های Markdown که مرورگر خوانده)
    if (method === "POST" && id === "import") {
      const b = await readBody(req);
      const items = (Array.isArray(b.items) ? b.items : []).slice(0, 200)
        .map((i: Body) => ({ title: str(i?.title, 200), content: str(i?.content, 50_000) })).filter((i) => i.title && i.content);
      if (!items.length) return json({ error: "مطلب معتبری در فایل‌ها پیدا نشد" }, 400);
      for (const i of items)
        await q("INSERT INTO knowledge(title,content,search) VALUES($1,$2,$3)", [i.title, i.content, normalize(`${i.title} ${i.content}`)]);
      return json({ imported: items.length });
    }
    // افزودن از نشانی صفحه‌های سایت، و به‌روزرسانی یک مطلب صفحه‌ای
    if (method === "POST" && id === "pages") {
      const b = await readBody(req);
      const urls = [...new Set((Array.isArray(b.urls) ? b.urls : String(b.urls ?? "").split(/[\s,]+/)).map((u: unknown) => str(u, 500)).filter((u: string) => /^https?:\/\//i.test(u)))].slice(0, 10) as string[];
      if (!urls.length) return json({ error: "نشانی معتبر (با http یا https) وارد کنید" }, 400);
      const selector = str(b.selector, 100);
      const results = await Promise.all(urls.map((u) => savePage(u, selector).then((r) => ({ ok: true as const, ...r }), (e: Error) => ({ ok: false as const, url: u, error: e.message }))));
      return json({ results });
    }
    if (method === "POST" && sub === "refresh" && id) {
      const row = await one<{ source_url: string }>("SELECT source_url FROM knowledge WHERE id=$1", [Number(id) || 0]);
      if (!row?.source_url) return json({ error: "این مطلب از صفحه ساخته نشده" }, 400);
      try { return json(await savePage(row.source_url)); } catch (e) { return json({ error: (e as Error).message }, 400); }
    }
    if (method === "POST") {
      const b = await readBody(req);
      const title = str(b.title, 200), content = str(b.content, 50_000);
      if (!title || !content) return json({ error: "عنوان و متن لازم است" }, 400);
      const p = [title, content, normalize(`${title} ${content}`)];
      clearFaqCache();
      if (id) await q("UPDATE knowledge SET title=$1,content=$2,search=$3 WHERE id=$4", [...p, Number(id) || 0]);
      else await q("INSERT INTO knowledge(title,content,search) VALUES($1,$2,$3)", p);
      return json({ ok: true });
    }
  }

  if (res === "products" && method === "GET") {
    const term = `%${normalize(url.searchParams.get("q") || "").slice(0, 80)}%`;
    const page = Math.max(0, Math.floor(Number(url.searchParams.get("page"))) || 0);
    const list = await q<Product>(
      `SELECT url,name,price,currency,availability,brand,updated_at,description FROM products WHERE search LIKE $1
       ORDER BY updated_at DESC, url LIMIT 31 OFFSET ${page * 30}`, [term]);
    const errors = await q<{ url: string; status: string; note: string }>(
      "SELECT url,status,note FROM crawl_pages WHERE status IN ('error','skip') ORDER BY fetched_at DESC LIMIT 8");
    return json({ list: list.slice(0, 30), more: list.length > 30, errors, sync: await syncStatus() });
  }
  if (res === "sync" && method === "POST") {
    try {
      if (id === "discover") return json({ ...(await discover(true)), sync: await syncStatus() });
      if (id === "batch") return json({ processed: await processBatch(), sync: await syncStatus() });
    } catch (e) {
      return json({ error: (e as Error).message }, 400);
    }
  }

  if (res === "logo" && method === "POST") {
    const b = await readBody(req);
    if (b.remove === true) { await q("DELETE FROM settings WHERE key='_logo'"); return json({ ok: true }); }
    const data = str(b.data, 400_000), m = /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/=]+)$/.exec(data);
    const head = m ? Buffer.from(m[2].slice(0, 24), "base64") : Buffer.alloc(0);
    const magic = m?.[1] === "png" ? head.subarray(0, 4).toString("hex") === "89504e47" : m?.[1] === "jpeg" ? head[0] === 0xff && head[1] === 0xd8 : head.subarray(0, 4).toString() === "RIFF";
    if (!m || !magic || data.length > 300_000) return json({ error: "فقط تصویر PNG، JPG یا WebP تا حدود ۲۰۰ کیلوبایت" }, 400);
    await q("INSERT INTO settings(key,value) VALUES('_logo',$1) ON CONFLICT(key) DO UPDATE SET value=excluded.value", [data]);
    return json({ ok: true });
  }

  if (res === "ai") {
    if (method === "GET") return json(await aiStatus());
    if (method !== "POST") return json({ error: "نامعتبر" }, 405);
    const b = await readBody(req);
    const input = { baseUrl: str(b.baseUrl, 500), apiKey: str(b.apiKey, 500), model: str(b.model, 200) };
    if (/[^\x21-\x7e]/.test(input.apiKey)) return json({ error: "کلید API نباید فاصله یا حروف فارسی داشته باشد" }, 400);
    try {
      if (!id) {
        await saveAiConfig({ ...input, clearKey: b.clearKey === true });
        return json(await aiStatus());
      }
      // تست و فهرست مدل با مقادیر فرم، پیش از ذخیره
      const config = await aiConfig(input);
      await checkBase(config.base);
      try {
        if (id === "models") return json({ models: await listModels(config) });
        if (id === "test") {
          const s = await settings();
          const start = Date.now();
          const hello = { id: 0, conversation_id: "", role: "user" as const, text: "سلام! در یک جملهٔ کوتاه خودت را معرفی کن.", created_at: start };
          const result = await streamReply(s, config, { context: "" }, [hello], () => {});
          if (!result.text) return json({ error: "اتصال برقرار شد ولی پاسخ متنی نیامد؛ حداکثر توکن را بیشتر کنید یا مدل دیگری انتخاب کنید" }, 400);
          return json({ reply: result.text.slice(0, 500), ms: Date.now() - start, model: config.model });
        }
      } catch (e) {
        console.error("[ai]", (e as Error).message);
        return json({ error: aiError(e) }, 400);
      }
    } catch (e) {
      return json({ error: (e as Error).message }, 400);
    }
  }

  if (res === "search") {
    const status = async () => {
      const c = await searchKey();
      return { source: c.source, keyHint: c.key ? `••••${c.key.length > 8 ? c.key.slice(-4) : ""}` : "", enabled: (await settings(true)).webSearch };
    };
    if (method === "GET") return json(await status());
    if (method !== "POST") return json({ error: "نامعتبر" }, 405);
    const b = await readBody(req);
    const apiKey = str(b.apiKey, 500);
    if (/[^\x21-\x7e]/.test(apiKey)) return json({ error: "توکن نباید فاصله یا حروف فارسی داشته باشد" }, 400);
    if (id === "test") {
      const { key } = await searchKey(apiKey);
      if (!key) return json({ error: "ابتدا توکن را وارد کنید" }, 400);
      try {
        const found = await webSearch("USB Power Delivery fast charging standard", key);
        return json({ ok: true, preview: found.slice(0, 200) });
      } catch (e) { return json({ error: searchError(e) }, 400); }
    }
    if (b.clearKey === true) await deleteSecret("_searchKey");
    else if (apiKey) await writeSecret("_searchKey", SEARCH_HOST, apiKey);
    if (typeof b.enabled === "boolean") await saveSettings({ webSearch: b.enabled });
    return json(await status());
  }

  if (res === "settings") {
    if (method === "POST") await saveSettings(await readBody(req));
    return json({
      settings: await settings(true),
      cron: (process.env.CRON_SECRET?.length ?? 0) >= 16,
    });
  }
  return json({ error: "پیدا نشد" }, 404);
}

export async function handle(req: Request): Promise<Response> {
  try {
    const url = new URL(req.url);
    const parts = url.pathname.replace(/^\/api\//, "").split("/").filter(Boolean);
    if (parts[0] === "chat") return await chatApi(req, parts[1] || "", url);
    if (parts[0] === "admin") return await adminApi(req, parts.slice(1), url);
    if (parts[0] === "cron" && parts[1] === "sync") {
      const secret = process.env.CRON_SECRET ?? "";
      if (secret.length < 16 || !safeEqual(req.headers.get("authorization") ?? "", `Bearer ${secret}`))
        return json({ error: "غیرمجاز" }, 401);
      await q("DELETE FROM ratelimits WHERE reset < $1", [Date.now()]);
      await q("DELETE FROM usage WHERE day < $1", [new Date(Date.now() - 90 * 86_400_000).toISOString().slice(0, 10)]);
      return json(await cronSync());
    }
    return json({ error: "پیدا نشد" }, 404);
  } catch (e) {
    console.error(e);
    return json({ error: "خطای داخلی سرور" }, 500, { "Access-Control-Allow-Origin": "*" });
  }
}
