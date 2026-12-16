import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  channels,
  history,
  outcomes,
  states,
  type Entry,
  type HistoryEvent,
  type Finance,
  type RecordRow,
  type Work,
  type Workspace,
} from "@/lib/dockets/work";
import { requestLine } from "@/lib/dockets/dashboardFilters";
import { ReadinessBadge } from "@/components/DashboardTools";

const input =
  "mt-1 block w-full min-w-0 rounded-lg border border-white/20 bg-[#101010] p-2.5 text-base text-white";
const button =
  "rounded-lg border border-white/20 px-3 py-2 text-sm font-semibold hover:border-orange-400 disabled:opacity-50";
const primary = button + " bg-[#e55125] text-black";
function localDate(iso?: string | null) {
  if (!iso) return "";
  const date = new Date(iso);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

interface Props {
  docket: RecordRow;
  work?: Work;
  team: Workspace;
  finance: Finance | null;
  admin: boolean;
  archived: boolean;
  close: () => void;
  open: () => void;
  reload: () => void;
  setLost?: (id: string, reason: string) => Promise<void>;
}

export default function WorkPreview({
  docket: d,
  work,
  team,
  finance,
  admin,
  archived,
  close,
  open,
  reload,
  setLost,
}: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [log, setLog] = useState<Entry[]>([]);
  const [events, setEvents] = useState<HistoryEvent[]>([]);
  const [locked, setLocked] = useState(true);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [state, setState] = useState(work?.state ?? "Open");
  const [channel, setChannel] = useState("Internal");
  const [owner, setOwner] = useState(work?.owner_id ?? team.me);
  const [due, setDue] = useState(localDate(work?.due_at));
  const totals = finance?.totals?.find((t) => t.docket_id === d.id);
  const invoices = finance?.invoices?.filter((i) => i.docket_id === d.id) ?? [];
  useEffect(() => {
    const el = dialog.current;
    el?.showModal();
    const controller = new AbortController();
    fetch("/api/agent/work?id=" + d.id, { signal: controller.signal })
      .then(async (res) => {
        if (!res.ok) throw new Error();
        const json = await res.json();
        setEvents(json.events);
        setLog(json.log ?? []);
        if (json.partial) setError("Some research or reply history is unavailable.");
        if (team.enabled && (!json.log || (json.log.at(-1)?.revision ?? 0) !== (work?.revision ?? 0))) {
          setError("This plan may have changed. Close and refresh before editing.");
          return;
        }
        setLocked(false);
      })
      .catch(() => {
        if (!controller.signal.aborted) setError("Could not load staff history. Refresh before editing.");
      });
    return () => {
      controller.abort();
      el?.close();
    };
  }, [d.id, team.enabled, work?.revision]);

  async function save(event: FormEvent<HTMLFormElement>, kind: "work" | "totals" | "lost") {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const amount = (name: string) => Number(data.get(name));
    if (kind === "lost" && !window.confirm("Mark this docket lost? It will leave the active queues.")) return;
    setBusy(true);
    setError("");
    try {
      if (kind === "lost" && setLost) await setLost(d.id, String(data.get("reason")).trim());
      else {
        const payload =
          kind === "work"
            ? {
                revision: work?.revision ?? 0,
                owner_id: owner,
                state,
                due_at: due ? new Date(due).toISOString() : null,
                action: data.get("action"),
                note: data.get("note"),
                channel,
                outcome: data.get("outcome") ?? "",
              }
            : { revision: totals?.revision ?? 0, revenue_cad: amount("revenue"), cost_cad: amount("cost") };
        const response = await fetch(kind === "work" ? "/api/agent/work" : "/api/admin/deal-totals", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ...payload, docket_id: d.id }),
        });
        const result = await response.json();
        if (!response.ok || !result.success) throw new Error(result.error || "Save failed.");
      }
      reload();
      close();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save changes.");
    } finally {
      setBusy(false);
    }
  }
  const currentOwner = team.staff.find((s) => s.id === work?.owner_id);
  return (
    <dialog
      ref={dialog}
      aria-label="Customer preview"
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close();
      }}
      className="fixed inset-y-0 right-0 left-auto m-0 h-dvh max-h-dvh w-full max-w-xl overflow-auto border-l border-white/10 bg-[#151515] px-5 pb-8 text-white backdrop:bg-black/70"
    >
      <div className="sticky top-0 z-10 mb-4 flex items-center justify-between gap-2 border-b border-white/15 bg-[#151515] py-3">
        <button type="button" disabled={busy} className={button} onClick={close}>
          Close
        </button>
        <button type="button" disabled={busy} className={primary} onClick={open}>
          Open full docket
        </button>
      </div>
      <h2 className="text-xl font-bold">
        {d.customer_first_name} {d.customer_last_name}
      </h2>
      <p className="my-2 text-white/80 [overflow-wrap:anywhere]">{requestLine(d)}</p>
      <ReadinessBadge docket={d} />
      <p className="my-3 text-sm [overflow-wrap:anywhere]">
        {[d.customer_email, d.customer_phone].filter(Boolean).join(" · ")}
      </p>
      {d.deposit_paid && <p className="text-sm text-green-300">Deposit marked paid</p>}
      {!archived && team.enabled && (
        <form
          onSubmit={(e) => save(e, "work")}
          className="my-5 space-y-3 rounded-xl border border-white/15 p-3 text-sm"
        >
          <h3 className="text-lg font-semibold">Follow-up</h3>
          {currentOwner && currentOwner.id !== team.me && (
            <p className="text-amber-300">
              Assigned to {currentOwner.email}. Coordinate before contacting this buyer.
            </p>
          )}
          {currentOwner && currentOwner.id !== team.me && (
            <label className="block">
              <input type="checkbox" required /> I coordinated with the current owner.
            </label>
          )}
          <label className="block">
            Next action
            <input
              name="action"
              maxLength={160}
              required={state !== "Done"}
              defaultValue={work?.action}
              className={input}
              placeholder="Confirm landed budget"
            />
          </label>
          <div className="grid gap-2 sm:grid-cols-2">
            <label>
              Status
              <select className={input} value={state} onChange={(e) => setState(e.target.value)}>
                {states.map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
            </label>
            {state !== "Done" && (
              <label>
                Owner
                <select className={input} required value={owner} onChange={(e) => setOwner(e.target.value)}>
                  <option value="">Choose owner</option>
                  {team.staff.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.email}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>
          {state !== "Done" && (
            <label className="block">
              Due in {Intl.DateTimeFormat().resolvedOptions().timeZone}
              <input
                className={input}
                required
                type="datetime-local"
                value={due}
                onChange={(e) => setDue(e.target.value)}
              />
            </label>
          )}
          <div className="grid gap-2 sm:grid-cols-2">
            <label>
              Log contact
              <select className={input} value={channel} onChange={(e) => setChannel(e.target.value)}>
                {channels.map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
            </label>
            {channel !== "Internal" && (
              <label>
                Outcome
                <select name="outcome" className={input} required>
                  {outcomes.map((s) => (
                    <option value={s} key={s}>
                      {s || "Select outcome"}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>
          <label className="block">
            Private staff note
            <textarea
              name="note"
              className={input}
              rows={2}
              maxLength={2000}
              placeholder="Call notes, WhatsApp summary or reason for no response"
            />
          </label>
          <p className="text-white/70">
            Snooze affects the daily queues only. No messages are sent and scheduled emails stay unchanged.
          </p>
          <button disabled={busy || locked} className={primary}>
            Save follow-up
          </button>
        </form>
      )}
      {admin && !archived && finance?.totals && (
        <details className="my-3 rounded-lg border border-white/15 p-3">
          <summary className="cursor-pointer">Record deal financials · Admin only</summary>
          <form className="mt-2 space-y-3" onSubmit={(e) => save(e, "totals")}>
            <label className="block">
              Revenue (CAD)
              <input
                type="number"
                min="0"
                step="0.01"
                required
                name="revenue"
                className={input}
                defaultValue={totals?.revenue_cad}
              />
            </label>
            <label className="block">
              Direct costs (CAD)
              <input
                type="number"
                min="0"
                step="0.01"
                required
                name="cost"
                className={input}
                defaultValue={totals?.cost_cad}
              />
            </label>
            <button disabled={busy} className={button}>
              Save totals
            </button>
          </form>
        </details>
      )}
      {admin &&
        !archived &&
        setLost &&
        !d.deposit_paid &&
        !["lost", "sold_in_delivery", "cleared"].includes(d.status ?? "") && (
          <details className="my-3">
            <summary className="cursor-pointer">Close as lost</summary>
            <form onSubmit={(e) => save(e, "lost")} className="my-3 flex flex-wrap items-end gap-2">
              <label>
                Loss reason
                <input className={input} name="reason" maxLength={120} pattern=".*\S.*" required />
              </label>
              <button className={button} disabled={busy}>
                Mark lost
              </button>
            </form>
          </details>
        )}
      {error && (
        <p className="sticky bottom-0 bg-[#361717] p-3 text-red-200" role="alert">
          {error}
        </p>
      )}
      <h3 className="mt-5 text-lg font-semibold">Customer history</h3>
      <p className="my-2 text-xs text-white/65">
        Calls and WhatsApp appear when logged by staff. Open the full docket for vehicle recommendations and
        reports.
      </p>
      {history(d, log, team.staff, invoices, events).map((item, i) => (
        <div key={i} className="border-t border-white/10 py-3 text-sm [overflow-wrap:anywhere]">
          <p className="text-xs text-white/60">{new Date(item.at).toLocaleString()}</p>
          <strong>{item.label}</strong>
          <p className="whitespace-pre-wrap text-white/75">{item.body}</p>
        </div>
      ))}
    </dialog>
  );
}
