type Send = (event: string, data: unknown) => void;

/** استریم پاسخ یک درخواست. حتی اگر کاربر صفحه را ببندد، کار تا انتها انجام و ذخیره می‌شود. */
export function sse(run: (send: Send) => Promise<void>, headers: Record<string, string> = {}) {
  const enc = new TextEncoder();
  let open = true;
  const body = new ReadableStream<Uint8Array>({
    async start(ctrl) {
      const write: Send = (event, data) => {
        if (open) try { ctrl.enqueue(enc.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)); } catch { open = false; }
      };
      try { await run(write); } catch (e) { console.error(e); }
      if (open) try { ctrl.close(); } catch { /* قبلاً بسته شده */ }
    },
    cancel() { open = false; },
  });
  return new Response(body, {
    headers: { "Content-Type": "text/event-stream; charset=utf-8", "Cache-Control": "no-cache, no-transform", "X-Accel-Buffering": "no", ...headers },
  });
}
