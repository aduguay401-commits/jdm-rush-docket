"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { ReadinessBadge } from "@/components/DashboardTools";
import { emptyFilters, matchesFilters, requestLine } from "@/lib/dockets/dashboardFilters";
import { getLeadSourceLabel } from "@/lib/dockets/leadSource";
import { priorities } from "@/lib/dockets/qualification";
import {
  inQueue,
  queues,
  stages,
  stage,
  stageSince,
  type Queue,
  type RecordRow,
  type Workspace,
  type Finance,
} from "@/lib/dockets/work";
import Performance from "./Performance";
import WorkPreview from "./WorkPreview";

const views = ["Today", "Pipeline", "Table", "Cards", "Performance"] as const;
type View = (typeof views)[number];
const initial: Workspace = { staff: [], me: "", enabled: false, work: [] };
const control =
  "min-w-0 rounded-lg border border-white/20 bg-[#131313] px-3 py-2.5 text-sm text-white hover:border-orange-400";
const chosen = "rounded-lg bg-[#e55125] px-3 py-2.5 text-sm font-semibold text-black";
const name = (d: RecordRow) =>
  [d.customer_first_name, d.customer_last_name].filter(Boolean).join(" ") || "Unnamed customer";
interface Props {
  records: RecordRow[];
  children: ReactNode;
  archived: boolean;
  openAdmin?: (id: string) => void;
  setLost?: (id: string, reason: string) => Promise<void>;
}

async function getData<T>(url: string, signal: AbortSignal): Promise<T> {
  const response = await fetch(url, { signal, cache: "no-store" });
  if (!response.ok) throw new Error("Dashboard data unavailable");
  return response.json();
}

export default function SalesDesk({ records, archived, children, openAdmin, setLost }: Props) {
  const router = useRouter();
  const admin = !!openAdmin;
  const [view, setView] = useState<View>(archived ? "Table" : "Today");
  const [queue, setQueue] = useState<Queue | null>(null);
  const [team, setTeam] = useState(initial);
  const [finance, setFinance] = useState<Finance | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const [selection, setSelection] = useState("");
  const [showFilters, setShowFilters] = useState(false);
  const [query, setQuery] = useState("");
  const [ready, setReady] = useState("");
  const [owner, setOwner] = useState("");
  const [source, setSource] = useState("");
  const [phase, setPhase] = useState("");
  const [sort, setSort] = useState("Priority");
  const [completing, setCompleting] = useState("");
  const [taskMessage, setTaskMessage] = useState("");
  const [saved, setSaved] = useState(false);
  const key = team.me ? "docket-filter-v1-" + team.me + (archived ? "-archive" : "") : "";
  const tasks = useMemo(() => new Map(team.work.map((w) => [w.docket_id, w])), [team]);
  const selected = records.find((d) => d.id === selection);

  useEffect(() => {
    const controller = new AbortController();
    const signal = controller.signal;
    async function load() {
      setLoading(true);
      setError(false);
      try {
        const next = await getData<Workspace>("/api/agent/work", signal);
        setTeam(next);
        if (admin) setFinance(await getData<Finance>("/api/admin/deal-totals", signal));
      } catch {
        if (!signal.aborted) setError(true);
      } finally {
        if (!signal.aborted) setLoading(false);
      }
    }
    void load();
    return () => controller.abort();
  }, [refresh, admin]);
  useEffect(() => {
    const tick = window.setInterval(() => setNow(Date.now()), 60000);
    const update = () => {
      if (!selection) setRefresh((r) => r + 1);
    };
    window.addEventListener("focus", update);
    return () => {
      clearInterval(tick);
      window.removeEventListener("focus", update);
    };
  }, [selection]);
  useEffect(() => {
    function shortcut(e: KeyboardEvent) {
      if (
        e.altKey ||
        e.ctrlKey ||
        e.metaKey ||
        selection ||
        document.querySelector('[role="dialog"],dialog[open]') ||
        (e.target instanceof HTMLElement &&
          (e.target.isContentEditable || e.target.closest("input,textarea,select")))
      )
        return;
      if (e.key === "/" && view !== "Performance") {
        e.preventDefault();
        document.querySelector<HTMLInputElement>("main input[type=search]")?.focus();
      }
      if (e.key === "Escape" && view !== "Cards") setQuery("");
    }
    document.addEventListener("keydown", shortcut);
    return () => document.removeEventListener("keydown", shortcut);
  }, [view, selection]);

  function reset() {
    setQuery("");
    setReady("");
    setOwner("");
    setSource("");
    setPhase("");
    setSort("Priority");
    setQueue(null);
    setSaved(false);
    setStorageError("");
  }
  function switchView(v: View) {
    setView(v);
    setQueue(null);
    setSaved(false);
    setStorageError("");
  }
  const [storageError, setStorageError] = useState("");
  function saveFilters() {
    try {
      localStorage.setItem(key, JSON.stringify({ view, ready, owner, source, phase, sort, queue }));
      setSaved(true);
      setStorageError("Saved on this browser without customer search text.");
    } catch {
      setStorageError("Browser storage unavailable.");
    }
  }
  function restore() {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) {
        setStorageError("Save a filter combination on this browser first.");
        return;
      }
      const f = JSON.parse(raw);
      if (
        !["Table", "Pipeline", "Today"].includes(f.view) ||
        ![f.ready, f.owner, f.source, f.phase, f.sort].every((v) => typeof v === "string") ||
        (f.queue !== null && !queues.includes(f.queue))
      )
        throw new Error();
      setShowFilters(true);
      setView(f.view);
      setReady(f.ready);
      setSource(f.source);
      setOwner(f.owner);
      setPhase(f.phase);
      setSort(f.sort);
      setQueue(f.queue);
      setQuery("");
      setStorageError("");
      setSaved(false);
    } catch {
      setStorageError("This saved filter is unavailable.");
    }
  }
  const actionable = useMemo(
    () =>
      records.map((d) => {
        const w = tasks.get(d.id);
        const actions = archived ? [] : queues.filter((q) => inQueue(d, w, q, now, team.me));
        return {
          d,
          w,
          actions,
          stage: stage(d, w),
          since: stageSince(d, w),
          owner: team.staff.find((t) => t.id === w?.owner_id)?.email,
        };
      }),
    [records, tasks, archived, now, team],
  );
  const counts = queues.map((q) => actionable.filter((a) => a.actions.includes(q)).length);
  const visible = useMemo(() => {
    const result = actionable.filter((a) => {
      if (
        view === "Today" &&
        (queue ? !a.actions.includes(queue) : !a.actions.some((q) => q !== "Upcoming" && q !== "My tasks"))
      )
        return false;
      if (ready || query) {
        if (!matchesFilters(a.d, { ...emptyFilters, query, readiness: ready }, now)) return false;
      }
      if (source && source !== getLeadSourceLabel(a.d.lead_source)) return false;
      if (owner && owner !== (a.w?.owner_id || "unassigned")) return false;
      return !phase || phase === a.stage;
    });
    const due = (w: (typeof result)[number]["w"]) => (w?.due_at ? Date.parse(w.due_at) : Infinity);
    if (sort === "Name") result.sort((a, b) => name(a.d).localeCompare(name(b.d)));
    else if (sort === "Oldest stage") result.sort((a, b) => (a.since ?? Infinity) - (b.since ?? Infinity));
    else if (
      sort === "Due first" ||
      (sort === "Priority" && (queue === "Overdue" || queue === "Due today" || queue === "Upcoming"))
    )
      result.sort((a, b) => due(a.w) - due(b.w));
    else if (sort === "Newest")
      result.sort((a, b) => Date.parse(b.d.created_at) - Date.parse(a.d.created_at));
    else if (view === "Today")
      result.sort(
        (a, b) =>
          Number(b.actions.includes("Unread messages")) - Number(a.actions.includes("Unread messages")) ||
          Number(b.actions.includes("Overdue")) - Number(a.actions.includes("Overdue")) ||
          Number(b.actions.includes("Hot leads to contact")) -
            Number(a.actions.includes("Hot leads to contact")) ||
          due(a.w) - due(b.w),
      );
    return result;
  }, [actionable, view, query, ready, source, owner, phase, queue, sort, now]);
  async function completeTask(w: Workspace["work"][number]) {
    if (
      !window.confirm("Complete “" + w.action + "”? This closes the task without logging a customer contact.")
    )
      return;
    setCompleting(w.docket_id);
    setTaskMessage("");
    try {
      const response = await fetch("/api/agent/work", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          docket_id: w.docket_id,
          revision: w.revision,
          action: w.action,
          state: "Done",
          note: "",
          channel: "Internal",
          outcome: "",
        }),
      });
      const result = await response.json();
      if (!response.ok || !result.success) throw new Error(result.error || "Could not complete the task.");
      setTaskMessage("Task completed. No message sent.");
      setRefresh((r) => r + 1);
    } catch (e) {
      setTaskMessage(e instanceof Error ? e.message : "Task update unavailable.");
    } finally {
      setCompleting("");
    }
  }
  function row(a: (typeof actionable)[number], board = false) {
    const { d, w, owner } = a;
    const age = a.since === null ? null : Math.max(0, Math.floor((now - a.since) / 86400000));
    return (
      <div key={d.id} className="min-w-0">
        <button
          type="button"
          className={`grid w-full gap-2 rounded-lg border border-white/10 bg-[#171717] p-3 text-left text-sm transition hover:border-orange-400 focus-visible:outline-orange-300 ${board ? "" : "md:grid-cols-[1.25fr_1fr_0.8fr_1.2fr] md:items-center"}`}
          onClick={() => setSelection(d.id)}
          aria-label={"Preview " + name(d)}
        >
          <span className="min-w-0 [overflow-wrap:anywhere]">
            <strong className="block text-base">{name(d)}</strong>
            <span className="text-white/75">{requestLine(d) || getLeadSourceLabel(d.lead_source)}</span>
          </span>
          <span className="min-w-0">
            <ReadinessBadge docket={d} />
            <span className="block text-xs text-white/60">{getLeadSourceLabel(d.lead_source)}</span>
          </span>
          <span>
            {a.stage}
            <span className="block text-xs text-white/65">
              {age === null ? "Stage date unknown" : age === 0 ? "Under 1 day" : age + "d in stage"}
            </span>
          </span>
          <span className="min-w-0 [overflow-wrap:anywhere]">
            <span className="block font-semibold text-orange-300">
              {a.actions.filter((q) => q !== "Upcoming" && q !== "My tasks").join(" · ")}
            </span>
            {w && w.state !== "Done" ? (
              <>
                <span className="block">
                  {w.state === "Snoozed" ? "Snoozed · " : ""}
                  {w.action}
                </span>
                <span className="text-xs text-white/75">
                  {owner ?? "Unknown owner"} · {w.due_at && new Date(w.due_at).toLocaleString()}
                </span>
              </>
            ) : (
              <span className="text-xs text-white/65">
                {w ? "Task completed" : team.enabled ? "Unassigned" : "View history"} →
              </span>
            )}
          </span>
        </button>
        {!archived && w && w.owner_id === team.me && w.state !== "Done" && (
          <div className="flex justify-end px-2">
            <button
              type="button"
              className="py-2 text-sm text-orange-300 hover:underline disabled:opacity-60"
              disabled={loading || !!completing}
              onClick={() => void completeTask(w)}
            >
              {completing === d.id ? "Saving…" : "Complete task"}
            </button>
          </div>
        )}
      </div>
    );
  }

  return (
    <>
      <nav className="mb-4 flex flex-wrap gap-2" aria-label="Docket view">
        {views
          .filter((v) => (v !== "Performance" || admin) && (!archived || v !== "Today"))
          .map((v) => (
            <button
              type="button"
              key={v}
              className={view === v ? chosen : control}
              aria-pressed={view === v}
              onClick={() => switchView(v)}
            >
              {v}
            </button>
          ))}
      </nav>
      {view === "Cards" ? (
        children
      ) : (
        <>
          {taskMessage && (
            <p className="mb-2 text-sm text-orange-200" role="status">
              {taskMessage}
            </p>
          )}
          {error && (
            <p role="alert" className="mb-3 text-orange-200">
              Some dashboard data could not load.{" "}
              <button type="button" className="underline" onClick={() => setRefresh((r) => r + 1)}>
                Retry
              </button>
            </p>
          )}
          {!loading && !error && !team.enabled && (
            <p className="mb-3 text-xs text-white/70">
              Shared follow-ups unavailable.{" "}
              {admin ? "Check Supabase migration 020." : "Ask an administrator to enable staff storage."}
            </p>
          )}
          {view === "Performance" ? (
            <Performance records={records} team={team} tasks={tasks} finance={finance} now={now} />
          ) : (
            <>
              {view === "Today" && (
                <section className="mb-4">
                  <div className="mb-3 flex items-center justify-between gap-3">
                    <h2 className="text-xl font-semibold">Today’s priorities</h2>
                    <button
                      type="button"
                      className="text-sm text-orange-300"
                      onClick={() => window.location.reload()}
                    >
                      Refresh
                    </button>
                  </div>
                  <div className="grid grid-cols-2 gap-2 md:grid-cols-5">
                    {queues.map((q, index) => {
                      const unavailable =
                        !team.enabled && ["Upcoming", "Due today", "Overdue", "My tasks"].includes(q);
                      if (unavailable && !loading) return null;
                      return (
                        <button
                          key={q}
                          type="button"
                          disabled={unavailable || loading}
                          aria-pressed={queue === q}
                          onClick={() => {
                            reset();
                            setQueue(queue === q ? null : q);
                          }}
                          className={`flex items-center justify-between gap-2 rounded-lg border px-2 py-1.5 text-left text-xs sm:p-3 sm:text-sm transition disabled:opacity-50 ${queue === q ? "border-orange-500 bg-orange-500/15" : "border-white/10 bg-[#171717] enabled:hover:border-orange-400"}`}
                        >
                          {q}
                          <strong
                            className={`text-xl tabular-nums ${q === "Overdue" ? "text-red-300" : "text-orange-300"}`}
                          >
                            {unavailable || loading ? "—" : counts[index]}
                          </strong>
                        </button>
                      );
                    })}
                  </div>
                  <p className="mt-2 text-xs text-white/65">
                    Counts cover non-archived dockets before filtering. A buyer can appear in multiple queues.
                    Times use your device’s time zone.
                  </p>
                </section>
              )}
              <div
                className="mb-3 flex flex-wrap items-center gap-2"
                onChange={() => {
                  setSaved(false);
                  setStorageError("");
                }}
              >
                <input
                  className={control + " flex-[1_1_245px]"}
                  type="search"
                  aria-label="Search dockets"
                  value={query}
                  placeholder="Name, phone, email, car or city  /"
                  onChange={(e) => setQuery(e.target.value)}
                />
                <button
                  type="button"
                  className={control + " sm:hidden"}
                  aria-expanded={showFilters}
                  onClick={() => setShowFilters(!showFilters)}
                >
                  {showFilters ? "Hide filters" : "Filters"}
                </button>
                <div className={showFilters ? "contents" : "hidden sm:contents"}>
                  <select
                    aria-label="Purchase readiness"
                    className={control + " flex-auto"}
                    value={ready}
                    onChange={(e) => setReady(e.target.value)}
                  >
                    <option value="">All readiness</option>
                    {priorities.map((v) => (
                      <option key={v}>{v}</option>
                    ))}
                  </select>
                  <select
                    aria-label="Pipeline stage"
                    className={control + " flex-auto"}
                    value={phase}
                    onChange={(e) => setPhase(e.target.value)}
                  >
                    <option value="">All stages</option>
                    {stages.map((v) => (
                      <option key={v}>{v}</option>
                    ))}
                  </select>
                  <select
                    aria-label="Source"
                    className={control + " flex-auto"}
                    value={source}
                    onChange={(e) => setSource(e.target.value)}
                  >
                    <option value="">All sources</option>
                    {Array.from(new Set(records.map((d) => getLeadSourceLabel(d.lead_source)))).map((v) => (
                      <option key={v}>{v}</option>
                    ))}
                  </select>
                  {team.enabled && (
                    <select
                      aria-label="Owner"
                      className={control + " max-w-full flex-auto"}
                      value={owner}
                      onChange={(e) => setOwner(e.target.value)}
                    >
                      <option value="">All owners</option>
                      <option value="unassigned">Unassigned</option>
                      {team.staff.map((t) => (
                        <option value={t.id} key={t.id}>
                          {t.email}
                        </option>
                      ))}
                    </select>
                  )}
                  <select
                    aria-label="Sort dockets"
                    className={control + " flex-auto"}
                    value={sort}
                    onChange={(e) => setSort(e.target.value)}
                  >
                    {["Priority", "Due first", "Oldest stage", "Newest", "Name"].map((v) => (
                      <option key={v}>{v}</option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
                <span role="status" className="mr-auto">
                  {visible.length} matching docket{visible.length === 1 ? "" : "s"} ·{" "}
                  {view === "Today" ? (queue ?? "Today") : view}
                </span>
                {key && (
                  <div className={showFilters ? "contents" : "hidden sm:contents"}>
                    <button
                      type="button"
                      className="text-orange-300"
                      title="Save this view on this browser without the search text"
                      onClick={saveFilters}
                    >
                      {saved ? "Filters saved" : "Save filters"}
                    </button>
                    <button type="button" className="text-orange-300" onClick={restore}>
                      Restore filters
                    </button>
                  </div>
                )}
                <button type="button" onClick={reset} className="text-orange-300">
                  Clear filters
                </button>
              </div>
              {storageError && <p role="status">{storageError}</p>}
              {view === "Pipeline" ? (
                <div className="flex snap-x gap-3 overflow-x-auto pb-6">
                  {stages
                    .filter((s) => !phase || phase === s)
                    .map((s) => {
                      const list = visible.filter((a) => a.stage === s);
                      return (
                        <section
                          key={s}
                          className="w-[min(85vw,280px)] shrink-0 snap-start space-y-2 rounded-xl border border-white/10 bg-white/[0.02] p-2"
                        >
                          <h3 className="flex justify-between p-2 font-semibold">
                            {s}
                            <span className="text-orange-300">{list.length}</span>
                          </h3>
                          {list.map((a) => row(a, true))}
                        </section>
                      );
                    })}
                </div>
              ) : (
                <div className="grid gap-2">
                  <div className="hidden grid-cols-[1.25fr_1fr_0.8fr_1.2fr] gap-2 px-3 text-xs uppercase tracking-wide text-white/60 md:grid">
                    <span>Customer & vehicle</span>
                    <span>Readiness & source</span>
                    <span>Stage</span>
                    <span>Follow-up</span>
                  </div>
                  {visible.map((a) => row(a))}
                </div>
              )}
              {!visible.length && (
                <div className="rounded-xl border border-dashed border-white/20 p-6 text-center text-white/75">
                  No dockets in this view.{" "}
                  <button
                    type="button"
                    className="text-orange-300"
                    onClick={() => {
                      reset();
                      switchView("Table");
                    }}
                  >
                    Show all dockets
                  </button>
                </div>
              )}
            </>
          )}
        </>
      )}
      {selected && (
        <WorkPreview
          key={selection}
          docket={selected}
          work={tasks.get(selection)}
          team={team}
          admin={admin}
          finance={finance}
          archived={archived}
          close={() => setSelection("")}
          reload={() => setRefresh((r) => r + 1)}
          setLost={setLost}
          open={() => {
            setSelection("");
            if (openAdmin) openAdmin(selected.id);
            else router.push("/agent/docket/" + selected.id);
          }}
        />
      )}
    </>
  );
}
