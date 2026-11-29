import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { one, q } from "./db";

// کلیدهای API با AES-256-GCM رمز می‌شوند؛ کلید رمزنگاری از SESSION_SECRET ساخته می‌شود
const master = () => createHash("sha256").update(`ai-key:${process.env.SESSION_SECRET}`).digest();

function seal(text: string) {
  const iv = randomBytes(12), c = createCipheriv("aes-256-gcm", master(), iv);
  const data = Buffer.concat([c.update(text, "utf8"), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), data]).toString("base64");
}
function unseal(sealed: string) {
  try {
    const b = Buffer.from(sealed, "base64"), d = createDecipheriv("aes-256-gcm", master(), b.subarray(0, 12));
    d.setAuthTag(b.subarray(12, 28));
    return Buffer.concat([d.update(b.subarray(28)), d.final()]).toString("utf8");
  } catch { return ""; } // SESSION_SECRET عوض شده؛ کلید باید دوباره وارد شود
}

/** bind: کلید فقط برای همان مقصدی خوانده می‌شود که برایش ذخیره شده */
export async function readSecret(name: string, bind: string) {
  const row = await one<{ value: string }>("SELECT value FROM settings WHERE key=$1", [name]);
  if (!row) return "";
  const v = JSON.parse(row.value) as { base: string; data: string };
  return v.base === bind ? unseal(v.data) : "";
}
export const writeSecret = (name: string, bind: string, value: string) =>
  q("INSERT INTO settings(key,value) VALUES($1,$2) ON CONFLICT(key) DO UPDATE SET value=excluded.value",
    [name, JSON.stringify({ base: bind, data: seal(value) })]);
export const deleteSecret = (name: string) => q("DELETE FROM settings WHERE key=$1", [name]);
