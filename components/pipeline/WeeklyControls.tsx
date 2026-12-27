"use client";

import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import type { Search } from "@/lib/nurture/weeklyTypes";
import type { Action, Order } from "@/lib/pipeline/types";

/** Destination and budget are left out because the server takes them from the order. */
type Criteria = Omit<Search, "destination" | "targetCad" | "maxCad">;
type Weekly = NonNullable<Order["weekly"]>;

const KEYS = [
  "make",
  "model",
  "trim",
  "transmission",
  "colour",
  "preferredYear",
] as const satisfies readonly (keyof Criteria)[];
type Key = (typeof KEYS)[number];
type Values = Record<Key, string>;

/** Unsaved work per docket. Held in module memory only, so it survives close/reopen. */
interface Held {
  draft: Partial<Values>;
  /** The last request tried. The same request keeps its id, so a retry cannot repeat it. */
  request?: { id: string; key: string };
}

const held = new Map<string, Held>();

function toValues(search: Search | null): Values {
  return Object.fromEntries(
    KEYS.map((key) => [key, String(search?.[key] ?? "")]),
  ) as Values;
}

function toCriteria(values: Values): Criteria {
  const { make, model, trim, transmission, colour, preferredYear } = values;
  return {
    make,
    model,
    ...(trim ? { trim } : {}),
    ...(transmission ? { transmission } : {}),
    ...(colour ? { colour } : {}),
    ...(preferredYear ? { preferredYear: Number(preferredYear) } : {}),
  };
}

interface Props {
  order: Order;
  weekly: Weekly;
  docketId: string;
  now: number;
  busy: boolean;
  onAction: (action: Action) => void;
  onCancelled?: () => void;
}

export default function WeeklyControls({
  order,
  weekly,
  docketId,
  now,
  busy,
  onAction,
  onCancelled,
}: Props) {
  const [cancelStatus, setCancelStatus] = useState<"idle" | "saving" | "failed" | "done">("idle");
  const trial = weekly.trial;
  const due = trial?.retry_at ?? trial?.due_at;
  const scheduled = due && Number.isFinite(Date.parse(due)) ? new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Winnipeg", month: "short", day: "numeric", hour: "numeric", minute: "2-digit",
  }).format(new Date(due)) : null;

  async function cancelTrial() {
    if (!onCancelled || !window.confirm("Stop Weekly Matches for this email address across all leads?")) return;
    setCancelStatus("saving");
    try {
      const response = await fetch("/api/agent/pipeline/weekly/cancel", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Pipeline-Role": "Adam" },
        body: JSON.stringify({ docketId }),
      });
      if (!response.ok || !(await response.json()).success) throw new Error();
      setCancelStatus("done");
      onCancelled();
    } catch {
      setCancelStatus("failed");
    }
  }
  const [draft, setDraft] = useState(() => held.get(docketId)?.draft ?? {});
  const saved = toValues(weekly.search);
  const values: Values = { ...saved, ...draft };
  const changed = KEYS.some((key) => values[key] !== saved[key]);
  const place = [order.city, order.province].filter(Boolean).join(", ");
  // The server also reads a budget written as text, or the enquiry's budget range.
  const max = order.max.trim() || weekly.search?.maxCad;
  const limit = Number(max)
    ? `$${Number(max).toLocaleString("en-CA")} CAD`
    : max || "no maximum yet";

  // Saved values replace the draft, so a teammate's later change is shown.
  if (!changed && Object.keys(draft).length) setDraft({});
  useEffect(() => {
    const kept = held.get(docketId);
    if (!changed && kept) held.set(docketId, { ...kept, draft: {} });
  }, [changed, docketId]);

  function keep(next: Partial<Values>) {
    held.set(docketId, { ...held.get(docketId), draft: next });
    setDraft(next);
  }

  function submit(invite: boolean) {
    const trimmed: Partial<Values> = Object.fromEntries(
      Object.entries(draft).map(([key, value]) => [key, value.trim()]),
    );
    keep(trimmed);
    const search = toCriteria({ ...saved, ...trimmed });
    // An invitation already in the conversation was stored, so another one is a new request.
    const last = held.get(docketId)?.request;
    const stored = order.msgs.some((message) => message.messageId === last?.id);
    const key = JSON.stringify([invite, search, invite ? null : saved]);
    const request =
      last?.key === key && !stored ? last : { id: crypto.randomUUID(), key };
    held.set(docketId, { draft: trimmed, request });
    onAction({ type: "weekly", search, invite, requestId: request.id });
  }

  const input = (key: Key, label: string, required = false) => (
    <label>
      {label}
      <input
        value={values[key]}
        maxLength={100}
        required={required}
        // Rejects a value that is only spaces.
        pattern={required ? ".*\\S.*" : undefined}
        onChange={(event) => keep({ ...draft, [key]: event.target.value })}
      />
    </label>
  );

  return (
    <form
      className="fields wide weekly"
      onSubmit={(event: FormEvent) => {
        event.preventDefault();
        if (!busy && changed) submit(false);
      }}
    >
      {input("make", "Make", true)}
      {input("model", "Model", true)}
      {input("trim", "Required trim")}
      <label>
        Transmission
        <select
          value={values.transmission}
          onChange={(event) =>
            keep({ ...draft, transmission: event.target.value })
          }
        >
          <option value="">Any</option>
          {[...new Set(["Manual", "Automatic", saved.transmission])]
            .filter(Boolean)
            .map((name) => (
              <option key={name}>{name}</option>
            ))}
        </select>
      </label>
      {input("colour", "Preferred colour")}
      <label>
        Preferred year
        <input
          type="number"
          min={1950}
          max={new Date(now).getFullYear()}
          step={1}
          value={values.preferredYear}
          onChange={(event) =>
            keep({ ...draft, preferredYear: event.target.value })
          }
        />
      </label>
      <p className="mut">
        Delivery city and landed maximum come from this order:{" "}
        {place || "no city yet"}, {limit}.
      </p>
      {trial?.state === "active" && scheduled && (
        <p className="progress mut">{trial.retry_at ? "Retry after" : "Next search"} {scheduled} (Winnipeg time)</p>
      )}
      {cancelStatus === "failed" && <p className="progress" role="alert">Cancellation unconfirmed. Refresh to check.</p>}
      {cancelStatus === "done" && <p className="progress" role="status">Weekly Matches stopped.</p>}
      <div className="acts">
        {(trial?.state === "active" || trial?.state === "review") && onCancelled && (
          <button type="button" disabled={busy || cancelStatus === "saving" || cancelStatus === "done"} onClick={cancelTrial}>
            {cancelStatus === "saving" ? "Stopping…" : "Stop Weekly Matches"}
          </button>
        )}
        <button disabled={busy || !changed}>Save criteria</button>
        {!weekly.subscribed && !trial && (
          <button
            type="button"
            disabled={busy || !order.email.trim()}
            onClick={(event) => {
              if (event.currentTarget.form?.reportValidity()) submit(true);
            }}
          >
            Email opt-in link
          </button>
        )}
      </div>
      {!weekly.subscribed && !trial && (
        <p className="mut">
          {order.email.trim()
            ? "Send the link only when the customer asks for weekly matches. It also saves these criteria. Emails start after they confirm."
            : "Add the customer's email to send an opt-in link."}
        </p>
      )}
    </form>
  );
}
