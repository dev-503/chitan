"use client";
import { useState } from "react";
import { api } from "./ui";

export default function Login() {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await api("login", { password: new FormData(e.currentTarget).get("password") });
      location.href = "/admin";
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }
  return (
    <main className="hero">
      <form className="glass hero-card" onSubmit={submit}>
        <div className="logo">✦</div>
        <h1>پنل مدیریت</h1>
        <p>برای ادامه رمز عبور را وارد کنید.</p>
        <input className="field center" type="password" name="password" placeholder="رمز عبور" aria-label="رمز عبور" autoComplete="current-password" required autoFocus />
        <button className="btn primary wide" disabled={busy}>{busy ? "در حال ورود…" : "ورود"}</button>
        <div className="error" role="alert">{error}</div>
      </form>
    </main>
  );
}
