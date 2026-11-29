import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";

export const COOKIE = "gc_admin";
const TTL = 7 * 24 * 3600;

export const sha = (s: string) => createHash("sha256").update(s).digest("hex");
export const randomId = (n = 18) => randomBytes(n).toString("base64url");
export const safeEqual = (a: string, b: string) => timingSafeEqual(Buffer.from(sha(a)), Buffer.from(sha(b)));

export function configured() {
  return (process.env.ADMIN_PASSWORD?.length ?? 0) >= 8 && (process.env.SESSION_SECRET?.length ?? 0) >= 32;
}
// رمز عبور هم در امضا دخیل است تا با تغییر آن همهٔ نشست‌ها باطل شوند
const sign = (v: string) =>
  createHmac("sha256", `${process.env.SESSION_SECRET}:${process.env.ADMIN_PASSWORD}`).update(v).digest("base64url");

export function createSession() {
  const exp = String(Math.floor(Date.now() / 1000) + TTL);
  return { value: `${exp}.${sign(exp)}`, maxAge: TTL };
}
export function validSession(value: string | undefined) {
  if (!value || !configured()) return false;
  const [exp, mac] = value.split(".");
  return !!mac && Number(exp) > Date.now() / 1000 && safeEqual(mac, sign(exp));
}
export const cookieValue = (req: Request, name: string) =>
  req.headers.get("cookie")?.split(/;\s*/).find((c) => c.startsWith(name + "="))?.slice(name.length + 1);
