"use client";

import { useMemo, type ReactNode } from "react";
import { briefMetrics, metricLabels, type Metric } from "@/lib/dockets/briefMetrics";
import { emptyFilters, type DashboardFilters, type SearchableDocket } from "@/lib/dockets/dashboardFilters";
import { priorities, readinessOf, type Priority } from "@/lib/dockets/qualification";

const tones: Record<Priority, string> = {
  Hot: "bg-red-400/10 border-red-400/40 text-red-300",
  Warm: "bg-orange-400/10 border-orange-400/40 text-orange-300",
  Interested: "bg-yellow-400/10 border-yellow-400/40 text-yellow-200",
  "Future buyer": "bg-sky-400/10 border-sky-400/40 text-sky-300",
  Researching: "bg-slate-400/10 border-slate-400/40 text-slate-300",
};

export function ReadinessBadge({ docket }: { docket: Pick<SearchableDocket, "lead_source_detail"> }) {
  const rank = readinessOf(docket);
  const detail = docket.lead_source_detail;
  if (!rank || !detail) return null;
  const preferences = [detail.preferred_contact, detail.best_contact_time, detail.transmission, detail.desired_mileage]
    .filter(value => typeof value === "string" && value).join(" · ");
  return (
    <span className="inline-flex min-w-0 flex-wrap items-center gap-2">
      <span className={`rounded-full border px-2.5 py-1 text-xs font-semibold ${tones[rank]}`}>{rank}</span>
      {preferences && <span className="text-sm text-white/75 [overflow-wrap:anywhere]">{preferences}</span>}
    </span>
  );
}

interface ToolsProps {
  records: SearchableDocket[];
  now: number;
  archived: boolean;
  filters: DashboardFilters;
  onChange: (filters: DashboardFilters) => void;
  resetScope: () => void;
  count: number;
  flagLabel: string;
  children?: ReactNode;
}

export default function DashboardTools({ records, now, archived, filters, onChange, resetScope, count, flagLabel, children }: ToolsProps) {
  const metrics = useMemo(() => briefMetrics(records, now), [records, now]);
  function apply(next: DashboardFilters) {
    resetScope();
    onChange(next);
  }

  return (
    <section aria-label="Docket tools" className="mb-4 rounded-xl border border-white/10 bg-[#141414] p-3 sm:p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold">Find My JDM · last 30 days</h2>
        <span className="text-xs text-white/65">{archived ? "Archived" : "Non-archived"} · before filters</span>
      </div>
      <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
        {(Object.keys(metricLabels) as Metric[]).map(key => {
          const selected = filters.metric === key;
          return (
            <button type="button" key={key} aria-pressed={selected}
              className={`flex items-center justify-between gap-1 rounded-lg border px-2 py-2 sm:px-3 text-left transition hover:border-orange-400 ${selected ? "border-[#E55125] bg-[#E55125]/15" : "border-white/10 bg-white/[0.03]"}`}
              onClick={() => apply({ ...emptyFilters, metric: selected ? null : key })}>
              <span className="text-xs text-white/85 sm:text-sm">{metricLabels[key]}</span>
              <strong className="text-xl tabular-nums">{metrics[key]}</strong>
            </button>
          );
        })}
      </div>
      <p className="mt-2 hidden text-xs text-white/65 sm:block">Select a count to see requests. Replies include customer questions and answers in Docket.</p>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <input type="search" aria-label="Search dockets" placeholder="Name, email, phone, car or city"
          className="h-11 min-w-0 flex-[1_1_260px] rounded-lg border border-white/20 bg-[#0d0d0d] px-3 text-base placeholder:text-white/55"
          value={filters.query} onChange={event => onChange({ ...filters, query: event.target.value })} />
        {children}
        <select aria-label="Purchase readiness" value={filters.readiness}
          className="h-11 min-w-0 flex-auto rounded-lg border border-white/20 bg-[#0d0d0d] px-2 text-sm"
          onChange={event => onChange({ ...filters, readiness: event.target.value })}>
          <option value="">All readiness</option>
          {priorities.map(priority => <option key={priority}>{priority}</option>)}
        </select>
        <label className="inline-flex min-h-9 items-center gap-2 px-2 text-sm">
          <input className="size-4 accent-[#E55125]" type="checkbox" checked={filters.flagged}
            onChange={event => onChange({ ...filters, flagged: event.target.checked })} />
          {flagLabel}
        </label>
      </div>
      <div className="mt-1 flex flex-wrap items-center justify-between gap-2 text-sm">
        <span role="status" className="text-white/75">{count} matching docket{count === 1 ? "" : "s"}{filters.metric && ` · ${metricLabels[filters.metric]} in last 30 days`}</span>
        <button type="button" className="py-2 font-semibold text-orange-300 hover:underline" onClick={() => apply(emptyFilters)}>Clear filters</button>
      </div>
    </section>
  );
}
