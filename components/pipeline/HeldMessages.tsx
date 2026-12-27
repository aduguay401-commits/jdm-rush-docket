"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { Role } from "@/lib/pipeline/types";
import { Icon } from "./Icons";

const ENDPOINT = "/api/agent/pipeline/holds";
const REFRESH = 30_000;
const TIMEOUT = 20_000;

interface Hold {
  id: string;
  channel: "Email" | "WhatsApp" | "SMS";
  contact: string;
  text: string;
  at: number;
  candidates: { docketId: string; name: string; vehicle: string }[];
}

const ICONS = { Email: "mail", WhatsApp: "wa", SMS: "sms" } as const;

const CSS = `
.pipeline .held{flex:none;border-top:0;border-bottom:1px solid var(--line)}
.pipeline .held summary{min-height:40px;padding:0 var(--gut);font-size:13px}
.pipeline .held summary .i:first-child{color:var(--warn)}
.pipeline .held ul{list-style:none;margin:0;padding:0 var(--gut) 8px;max-height:45dvh;overflow:auto}
.pipeline .held .meta{display:flex;flex-wrap:wrap;align-items:center;gap:4px 8px}
.pipeline .held .text{white-space:pre-wrap;overflow-wrap:anywhere;max-height:20dvh;overflow:auto;margin:4px 0}
.pipeline .held .pick{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin-top:6px}
.pipeline .held .pick select{flex:1 1 220px;width:auto;min-width:0;max-width:420px}
`;

async function request(init?: RequestInit) {
  const response = await fetch(ENDPOINT, {
    ...init,
    cache: "no-store",
    signal: AbortSignal.timeout(TIMEOUT),
  });
  const body = (await response.json().catch(() => null)) as {
    holds?: Hold[];
    ok?: boolean;
    error?: unknown;
  } | null;
  return { response, body };
}

/** Inbound messages that could not be matched to one order. Staff choose the order. */
export default function HeldMessages({
  role,
  onResolved,
}: {
  role: Role;
  onResolved: () => void;
}) {
  const [holds, setHolds] = useState<Hold[]>([]);
  const [choices, setChoices] = useState<Record<string, string>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState("");
  const [failed, setFailed] = useState(false);
  const [status, setStatus] = useState("");
  const latest = useRef(0);
  const summary = useRef<HTMLElement>(null);

  const load = useCallback(async () => {
    // Only the newest request counts, so an old list cannot bring back a resolved message.
    const turn = ++latest.current;
    let next: Hold[] | null = null;
    try {
      const { response, body } = await request();
      if (response.ok && Array.isArray(body?.holds)) next = body.holds;
    } catch {
      // Reported below. The last list and any choices stay in place.
    }
    if (turn !== latest.current) return;
    setFailed(!next);
    if (next) setHolds(next);
  }, []);

  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState === "visible") void load();
    };
    const first = window.setTimeout(refresh, 0);
    const timer = window.setInterval(refresh, REFRESH);
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(timer);
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [load]);

  const assign = async (hold: Hold, docketId: string) => {
    if (saving) return;
    setSaving(hold.id);
    setStatus("");
    setErrors((all) => ({ ...all, [hold.id]: "" }));
    let error =
      "Could not confirm the assignment. If this message is still listed, try again.";
    let saved = false;
    let uncertain = true;
    try {
      const { response, body } = await request({
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Pipeline-Role": role },
        body: JSON.stringify({ id: hold.id, docketId }),
      });
      saved = response.ok && body?.ok === true;
      uncertain = !saved && (response.ok || response.status >= 500);
      if (!saved && !uncertain)
        error =
          typeof body?.error === "string" && body.error
            ? body.error
            : "The message was not assigned.";
    } catch {
      // The request may have reached the server, so the outcome stays uncertain.
    }
    setSaving("");
    if (saved) {
      setHolds((all) => all.filter((item) => item.id !== hold.id));
      setStatus("Message assigned.");
      // Keep keyboard users in the list, but never pull focus from other work.
      const active = document.activeElement;
      if (
        !active ||
        active === document.body ||
        summary.current?.parentElement?.contains(active)
      )
        summary.current?.focus();
    } else {
      setErrors((all) => ({ ...all, [hold.id]: error }));
    }
    if (saved || uncertain) onResolved();
    void load();
  };

  return (
    <>
      <p className="vh" role="status">
        {status}
      </p>
      {failed && (
        <div className="notice" role="alert">
          <Icon name="alert" />
          <p>Could not check for unmatched messages.</p>
          <button type="button" onClick={() => void load()}>
            Try again
          </button>
        </div>
      )}
      {holds.length > 0 && (
        <details className="held">
          <summary ref={summary}>
            <Icon name="alert" />
            <span className="t">
              {holds.length === 1
                ? "1 message needs an order"
                : `${holds.length} messages need an order`}
            </span>
            <Icon name="chev" className="chev" />
          </summary>
          <style>{CSS}</style>
          <ul>
            {holds.map((hold) => {
              const { candidates } = hold;
              const picked = candidates.some(
                (item) => item.docketId === choices[hold.id],
              )
                ? choices[hold.id]
                : "";
              const field = hold.channel === "Email" ? "email" : "phone number";
              return (
                <li key={hold.id} className="flag">
                  <div>
                    <p className="meta">
                      <Icon name={ICONS[hold.channel]} />
                      <strong>{hold.contact}</strong>
                      <span className="mut">
                        {hold.channel},{" "}
                        {new Date(hold.at).toLocaleString("en-CA", {
                          dateStyle: "medium",
                          timeStyle: "short",
                        })}
                      </span>
                    </p>
                    <p className="text">{hold.text || "(No message text)"}</p>
                    <p className="mut">
                      {candidates.length
                        ? `Choose the order this message belongs to. If an order has the wrong ${field}, correct it there first.`
                        : `No verified match. Check the customer’s ${field} and the original thread before updating the order. If they conflict, leave this message here for review.`}
                    </p>
                    {candidates.length ? (
                      <div className="pick">
                        <select
                          aria-label={`Order for the message from ${hold.contact}`}
                          value={picked}
                          disabled={saving === hold.id}
                          onChange={(event) => {
                            const { value } = event.target;
                            setChoices((all) => ({ ...all, [hold.id]: value }));
                          }}
                        >
                          <option value="">Choose an order</option>
                          {candidates.map((item) => (
                            <option key={item.docketId} value={item.docketId}>
                              {[
                                item.name,
                                item.vehicle,
                                `#${item.docketId.slice(0, 8)}`,
                              ]
                                .filter(Boolean)
                                .join(" · ")}
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          className="primary"
                          disabled={!picked || saving !== ""}
                          onClick={() => void assign(hold, picked)}
                        >
                          {saving === hold.id ? "Assigning…" : "Assign message"}
                        </button>
                      </div>
                    ) : (
                      <div className="pick">
                        <button type="button" onClick={() => void load()}>
                          Check again
                        </button>
                      </div>
                    )}
                    {errors[hold.id] && (
                      <p className="warn" role="alert">
                        {errors[hold.id]}
                      </p>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </details>
      )}
    </>
  );
}
