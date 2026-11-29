"use client";
import { useState } from "react";
import { api, fa, Icon } from "./ui";
import Inbox from "./Inbox";
import { Faqs, Knowledge } from "./Content";
import Products from "./Products";
import { Install, Settings } from "./Settings";

const TABS = [
  ["inbox", "گفتگوها", "inbox"],
  ["faqs", "سؤالات متداول", "faq"],
  ["knowledge", "دانش", "book"],
  ["products", "محصولات", "box"],
  ["settings", "تنظیمات", "gear"],
  ["install", "نصب ویجت", "code"],
] as const;

export default function Dashboard() {
  const [tab, setTab] = useState<(typeof TABS)[number][0]>("inbox");
  const [waiting, setWaiting] = useState(0);
  return (
    <div className="shell">
      <nav className="glass nav" aria-label="بخش‌های پنل">
        <div className="logo small">✦</div>
        {TABS.map(([id, label, icon]) => (
          <button key={id} className={tab === id ? "active" : ""} onClick={() => setTab(id)} aria-current={tab === id}>
            <Icon name={icon} />
            <span>{label}</span>
            {id === "inbox" && waiting > 0 && <em>{fa(waiting)}</em>}
          </button>
        ))}
        <button className="logout" onClick={() => api("logout", {}).then(() => (location.href = "/admin/login"))}>
          <Icon name="out" /><span>خروج</span>
        </button>
      </nav>
      <main className="content">
        {/* صندوق گفتگو همیشه فعال است تا اعلان و وضعیت آنلاین قطع نشود */}
        <div className="page" hidden={tab !== "inbox"}><Inbox visible={tab === "inbox"} onWaiting={setWaiting} /></div>
        {tab === "faqs" && <Faqs />}
        {tab === "knowledge" && <Knowledge />}
        {tab === "products" && <Products />}
        {tab === "settings" && <Settings />}
        {tab === "install" && <Install />}
      </main>
    </div>
  );
}
