"use client";
import { useCallback, useEffect, useState } from "react";

export async function api<T = any>(path: string, body?: unknown, method?: string): Promise<T> {
  const m = method ?? (body === undefined ? "GET" : "POST");
  const res = await fetch(`/api/admin/${path}`, {
    method: m,
    headers: m === "GET" ? undefined : { "Content-Type": "application/json" },
    body: m === "GET" ? undefined : JSON.stringify(body ?? {}),
  });
  if (res.status === 401 && path !== "login") { location.href = "/admin/login"; }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "خطا در ارتباط با سرور");
  return data as T;
}

export function useLoad<T>(path: string) {
  const [data, setData] = useState<T>();
  const [error, setError] = useState("");
  const reload = useCallback(
    () => api<T>(path).then((d) => { setData(d); setError(""); }).catch((e) => setError(e.message)), [path]);
  useEffect(() => { reload(); }, [reload]);
  return { data, error, reload };
}

export const fa = (n: number) => n.toLocaleString("fa-IR");
export const clock = (t: number) => new Date(t).toLocaleTimeString("fa-IR", { hour: "2-digit", minute: "2-digit" });
export const when = (t: number) =>
  new Date(t).toDateString() === new Date().toDateString() ? clock(t) : new Date(t).toLocaleDateString("fa-IR", { month: "short", day: "numeric" });

const PATHS = {
  inbox: "M4 13.5 6.2 5h11.6l2.2 8.5V19H4v-5.5Zm0 0h4.5l1 2.5h5l1-2.5H20",
  faq: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Zm-2.5-11.5a2.5 2.5 0 1 1 3.5 2.3c-.7.3-1 .9-1 1.7m0 3h.01",
  book: "M5 4.5h10a4 4 0 0 1 4 4v11H8a3 3 0 0 1-3-3v-12Zm0 12a3 3 0 0 1 3-3h11",
  box: "m12 3 8 4.5v9L12 21l-8-4.5v-9L12 3Zm-8 4.5 8 4.5 8-4.5M12 12v9",
  gear: "M4 7h9m4 0h3M4 17h3m4 0h9M15 4.5v5M9 14.5v5",
  code: "m8.5 8-4.5 4 4.5 4m7-8 4.5 4-4.5 4m-2-11-3 14",
  out: "M14 4.5H6v15h8M10.5 12H20m-3-3.5 3.5 3.5-3.5 3.5",
  send: "M12 19V5m-6 6 6-6 6 6",
  back: "m9.5 5.5 6.5 6.5-6.5 6.5",
  trash: "M5 7h14M10 4h4M7 7l1 13h8l1-13",
  sync: "M19 8a8 8 0 0 0-14.5 1.5M5 16a8 8 0 0 0 14.5-1.5M19 4v4h-4M5 20v-4h4",
};
export const Icon = ({ name }: { name: keyof typeof PATHS }) => (
  <svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={PATHS[name]} />
  </svg>
);
