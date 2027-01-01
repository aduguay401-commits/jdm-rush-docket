"use client";

import { useEffect, useState } from "react";
import type { StockHealth } from "@/lib/inventory/japanStock";
import type { Order } from "@/lib/pipeline/types";

type Report = { onDemand?: string | null; stock: StockHealth | null; delivery: boolean | null };

// Queue times come from PostgreSQL. Browser and database Winnipeg rules can differ.
function timestamp(ms: number) {
  return new Date(ms).toISOString().slice(0, 16).replace("T", " ") + " UTC";
}

function remaining(ms: number) {
  const mins = Math.max(1, Math.ceil(ms / 60000));
  const hours = Math.floor(mins / 60);
  return hours ? hours + "h " + mins % 60 + "m" : mins + "m";
}

function earliest(orders: Order[]) {
  let next = Infinity;
  for (const order of orders) {
    const t = order.weekly?.trial;
    if (t?.state !== "active" || !t.due_at) continue;
    const due = Math.max(Date.parse(t.due_at), t.retry_at ? Date.parse(t.retry_at) : 0);
    if (Number.isFinite(due)) next = Math.min(next, due);
  }
  return Number.isFinite(next) ? next : null;
}

export default function WeeklyStock({ orders, now }: { orders: Order[]; now: number }) {
  const [report, setReport] = useState<Report | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    let pending = false;
    async function check() {
      if (document.hidden || pending) return;
      pending = true;
      try {
        const res = await fetch("/api/agent/pipeline/weekly/stock", {
          cache: "no-store", signal: controller.signal,
        });
        if (!res.ok) throw Error();
        const data: Report = await res.json();
        if (!controller.signal.aborted) setReport(data);
      } catch {
        if (!controller.signal.aborted)
          setReport({ stock: { state: "unavailable" }, delivery: null });
      } finally {
        pending = false;
      }
    }
    void check();
    const timer = setInterval(check, 300000);
    document.addEventListener("visibilitychange", check);
    return () => {
      controller.abort();
      clearInterval(timer);
      document.removeEventListener("visibilitychange", check);
    };
  }, []);

  const due = earliest(orders);
  const stock = report?.stock;
  const checked = stock && "verifiedAt" in stock ? stock : null;
  const onDemand = report?.onDemand;
  const valid = checked && checked.state === "fresh" && checked.expiresAt >= now;
  const state = checked ? (valid ? "Fresh" : "Expired")
    : !stock ? (report ? "Configuration unavailable" : "Checking…") : stock.state === "unconfigured" ? "Not configured" : "Unavailable";
  const next = !report ? "Checking…" : report.delivery === null ? "Status unavailable"
    : !report.delivery ? "Delivery off"
    : due === null ? "No trials scheduled" : due <= now
      ? (valid || onDemand ? "Due now" : "Waiting for inventory") : "In " + remaining(due - now);
  return (
    <section className="weekly-stock" aria-label="Weekly Matches inventory" aria-live="polite">
      <div>
        <span>Weekly Matches inventory</span>
        {onDemand ? <>
          <b>{onDemand}</b>
          <span>Checked on demand at search time</span>
        </> : <strong className={valid ? "fresh" : ""}>{state}</strong>}
        {checked && <span>{checked.count.toLocaleString("en-CA")} listings · Verified {timestamp(checked.verifiedAt)}</span>}
      </div>
      {checked && <div>
        <span>{valid ? "Valid until" : "Expired on"}</span>
        <b>{timestamp(checked.expiresAt)}</b>
        {valid && <span>{remaining(checked.expiresAt - now)} remaining</span>}
      </div>}
      <div>
        <span>Next trial delivery</span>
        <b>{next}</b>
        <span>Recurring · Fridays at 9 a.m. Winnipeg time</span>
        {due !== null && <span>Queued · {timestamp(due)}</span>}
        {!onDemand && report?.delivery && due !== null && due > now && (!valid || due > checked.expiresAt) &&
          <span className="renew">Refresh needed before delivery</span>}
      </div>
    </section>
  );
}
