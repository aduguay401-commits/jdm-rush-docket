"use client";

import SalesDesk from "@/components/work/SalesDesk";
import DashboardTools, { ReadinessBadge } from "@/components/DashboardTools";
import { emptyFilters, matchesFilters, requestLine } from "@/lib/dockets/dashboardFilters";
import { readinessOf } from "@/lib/dockets/qualification";
import type { SearchableDocket } from "@/lib/dockets/dashboardFilters";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";

import {
  getDocketTemperature,
  getDocketTriageBucket,
  getLatestActivity,
  getProgressBarStage,
  getStatusDisplay,
  groupDocketsForDisplay,
  isWorkingLead,
  sortDocketsByUrgency,
} from "@/lib/dockets/dashboardDisplay";
import type { DocketGroup, DocketTemperature, DocketTriageBucket } from "@/lib/dockets/dashboardDisplay";
import { getLeadOriginLabel } from "@/lib/dockets/leadSource";
import { createBrowserSupabaseClient } from "@/lib/supabase/client";

type Docket = SearchableDocket & {
  id: string;
  created_at: string;
  status: string | null;
  docket_status_history: DocketStatusHistoryItem[] | null;
  customer_first_name: string | null;
  customer_last_name: string | null;
  customer_id: string | null;
  customer_email: string | null;
  lead_source: string | null;
  lead_source_detail: Record<string, unknown> | null;
  is_flagged: boolean | null;
  archived_at?: string | null;
  unreadCount?: number | null;
  marcus_questions: MarcusQuestionItem[] | null;
  customer_questions: CustomerQuestionItem[] | null;
  email_log: EmailLogItem[] | null;
  sms_log?: SmsLogItem[] | null;
};

type DocketStatusHistoryItem = {
  old_status: string | null;
  new_status: string | null;
  changed_at: string | null;
};

type MarcusQuestionItem = {
  question_text: string | null;
  answer_text: string | null;
  answered_at: string | null;
  created_at: string | null;
};

type CustomerQuestionItem = {
  question_text: string | null;
  created_at: string | null;
  read_at?: string | null;
};

type EmailLogItem = {
  email_type: string | null;
  subject: string | null;
  body_snapshot: string | null;
  sent_at: string | null;
};

type SmsLogItem = {
  docket_id?: string | null;
  sms_type: string | null;
  status: string | null;
  to_last4: string | null;
  error_code: string | null;
  error_message: string | null;
  created_at: string | null;
};

type TriageChipId = DocketTriageBucket | "all";

const STATUS_LABELS: Record<string, string> = {
  new: "New",
  questions_sent: "Questions Sent",
  answers_received: "Answers Received",
  research_in_progress: "Research In Progress",
  report_sent: "Report Sent",
  decision_made: "Decision Made",
  sold_in_delivery: "In Delivery",
  cleared: "Cleared",
  lost: "Lost",
  paused: "Paused",
  unresponsive: "Unresponsive",
};

const PROGRESS_STAGES = [
  { label: "New", status: "new" },
  { label: "Communication", status: "communication" },
  { label: "Research", status: "research_in_progress" },
  { label: "Report Sent", status: "report_sent" },
  { label: "Decision", status: "decision_made" },
  { label: "Cleared", status: "cleared" },
] as const;

const TRIAGE_CHIPS: { id: TriageChipId; label: string }[] = [
  { id: "needs_you", label: "Needs You" },
  { id: "working", label: "Working" },
  { id: "cold", label: "Cold" },
  { id: "all", label: "All" },
];

const DOCKET_SELECT =
  "id, created_at, status, customer_first_name, customer_last_name, customer_id, customer_email, customer_phone, vehicle_year, vehicle_make, vehicle_model, vehicle_description, destination_city, destination_province, budget_bracket, deposit_paid, lead_source, lead_source_detail, is_flagged, archived_at, docket_status_history(old_status, new_status, changed_at), marcus_questions(question_text, answer_text, answered_at, created_at), customer_questions(question_text, created_at), email_log(email_type, subject, body_snapshot, sent_at)";

const CLEARED_STRIPE_COLOR = "rgba(168,162,158,0.5)";

const DASHBOARD_REFRESH_FLAG = "dashboard_needs_refresh";
const DASHBOARD_SUCCESS_MESSAGE_KEY = "dashboard_success_message";

function withAlpha(color: string, alpha: number) {
  if (color.startsWith("#") && color.length === 7) {
    const red = Number.parseInt(color.slice(1, 3), 16);
    const green = Number.parseInt(color.slice(3, 5), 16);
    const blue = Number.parseInt(color.slice(5, 7), 16);
    return `rgba(${red},${green},${blue},${alpha})`;
  }

  const rgbaMatch = color.match(/^rgba\((\d+),\s*(\d+),\s*(\d+),\s*[\d.]+\)$/);
  if (rgbaMatch) {
    return `rgba(${rgbaMatch[1]},${rgbaMatch[2]},${rgbaMatch[3]},${alpha})`;
  }

  return color;
}

function formatStatus(status: string | null | undefined) {
  const normalized = status ?? "new";
  return STATUS_LABELS[normalized] ?? normalized;
}

function getCustomerName(docket: Pick<Docket, "customer_first_name" | "customer_last_name">) {
  return `${docket.customer_first_name ?? ""} ${docket.customer_last_name ?? ""}`.trim() || "Unnamed Customer";
}

function getStripeColor(docket: Docket, statusStripe: string) {
  return docket.status === "cleared" ? CLEARED_STRIPE_COLOR : statusStripe;
}

function deriveDisplayNameFromEmail(email?: string | null) {
  if (!email) {
    return null;
  }

  const localPart = email.split("@")[0]?.trim();
  if (!localPart) {
    return null;
  }

  const firstToken = localPart.split(/[._-]+/)[0]?.trim();
  if (!firstToken) {
    return null;
  }

  return firstToken.charAt(0).toUpperCase() + firstToken.slice(1).toLowerCase();
}

function formatRelativeTime(timestamp: string) {
  const time = new Date(timestamp).getTime();
  if (!Number.isFinite(time)) {
    return "just now";
  }

  const diffMs = Date.now() - time;
  if (diffMs < 60_000) {
    return "just now";
  }

  const minutes = Math.floor(diffMs / 60_000);
  if (minutes < 60) {
    return `${minutes} minute${minutes === 1 ? "" : "s"} ago`;
  }

  const hours = Math.floor(minutes / 60);
  if (hours < 24) {
    return `${hours} hour${hours === 1 ? "" : "s"} ago`;
  }

  if (hours < 48) {
    return "yesterday";
  }

  const days = Math.floor(hours / 24);
  return `${days} day${days === 1 ? "" : "s"} ago`;
}

function getNewMessageBadgeLabel(unreadCount: number) {
  if (unreadCount === 1) {
    return "NEW MESSAGE";
  }

  return `NEW MESSAGES (${unreadCount})`;
}

function getGroupTemperature(members: Docket[]): DocketTemperature {
  if (members.some((member) => getDocketTemperature(member) === "hot")) {
    return "hot";
  }
  if (members.some((member) => getDocketTemperature(member) === "warm")) {
    return "warm";
  }
  return "cold";
}

// pinned first, then urgency order — the flat-list convention, reused for the
// working list, the quote pool, and within a group.
function orderDocketsPinnedFirst(list: Docket[]) {
  const byUrgency = sortDocketsByUrgency(list);
  return [...byUrgency.filter((docket) => docket.is_flagged), ...byUrgency.filter((docket) => !docket.is_flagged)];
}

function LeadOriginBadge({ docket }: { docket: Pick<Docket, "customer_id" | "lead_source"> }) {
  return (
    <span className="inline-flex h-6 items-center whitespace-nowrap rounded-full border border-[#E55125]/35 bg-[#E55125]/10 px-2.5 text-[11px] font-semibold uppercase tracking-wide text-[#f47a55]">
      {getLeadOriginLabel(docket)}
    </span>
  );
}

function TemperatureBadge({ temperature }: { temperature: DocketTemperature }) {
  if (temperature === "hot") {
    return (
      <span className="inline-flex h-6 items-center gap-1 whitespace-nowrap rounded-full border border-[#E55125]/40 bg-[#E55125]/15 px-2.5 text-[11px] font-semibold uppercase tracking-wide text-[#f47a55]">
        Account created
      </span>
    );
  }

  if (temperature === "warm") {
    return (
      <span className="inline-flex h-6 items-center gap-1 whitespace-nowrap rounded-full border border-[#fbbf24]/40 bg-[#fbbf24]/15 px-2.5 text-[11px] font-semibold uppercase tracking-wide text-[#fbbf24]">
        Engaged
      </span>
    );
  }

  return (
    <span className="inline-flex h-6 items-center gap-1 whitespace-nowrap rounded-full border border-white/15 bg-white/5 px-2.5 text-[11px] font-semibold uppercase tracking-wide text-white/55">
      No replies
    </span>
  );
}

function UnreadBadge({ unreadCount }: { unreadCount: number }) {
  return (
    <span className="inline-flex h-6 items-center whitespace-nowrap rounded-full border border-[#4ade80]/40 bg-[#4ade80]/15 px-2.5 text-[11px] font-semibold uppercase tracking-wide text-[#4ade80]">
      {getNewMessageBadgeLabel(unreadCount)}
    </span>
  );
}

function PinButton({ pinned, busy, onToggle }: { pinned: boolean; busy: boolean; onToggle: () => void }) {
  return (
    <button
      aria-label={pinned ? "Unpin docket" : "Pin docket"}
      aria-pressed={pinned}
      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border text-lg leading-none transition disabled:opacity-50 ${
        pinned
          ? "border-[#E55125] bg-[#E55125]/15 text-[#E55125]"
          : "border-white/15 text-white/50 hover:border-white/30 hover:text-white"
      }`}
      disabled={busy}
      onClick={onToggle}
      title={pinned ? "Pinned — click to unpin" : "Pin to top"}
      type="button"
    >
      <span aria-hidden="true">{pinned ? "★" : "☆"}</span>
    </button>
  );
}

function DocketProgressBar({ docket }: { docket: Docket }) {
  const progressState = getProgressBarStage(docket.status, docket);
  const { currentIndex, status } = progressState;

  return (
    <div aria-label={`Pipeline progress: ${formatStatus(status)}`} className="w-full py-3">
      <div className="grid grid-cols-6 items-start">
        {PROGRESS_STAGES.map((stage, index) => {
          const isCompleted = index < currentIndex;
          const isCurrent = index === currentIndex;
          const isFuture = index > currentIndex;
          const dotClass = isCurrent
            ? progressState.currentStageClassName
            : isCompleted
              ? progressState.completedStageClassName
              : progressState.futureStageClassName;
          const leftLineClass =
            isCompleted || isCurrent ? progressState.completedLineClassName : progressState.futureLineClassName;
          const rightLineClass = isCompleted ? progressState.completedLineClassName : progressState.futureLineClassName;

          return (
            <div className="min-w-0" key={stage.status}>
              <div className="flex items-center">
                <div className={`h-0.5 flex-1 ${index === 0 ? "bg-transparent" : leftLineClass}`} />
                <span
                  aria-current={isCurrent ? "step" : undefined}
                  className={`h-3 w-3 shrink-0 rounded-full border ${dotClass}`}
                  title={stage.label}
                />
                <div
                  className={`h-0.5 flex-1 ${index === PROGRESS_STAGES.length - 1 ? "bg-transparent" : rightLineClass}`}
                />
              </div>
              <p
                className={`mt-2 truncate text-center text-[10px] font-medium sm:text-xs ${
                  isCurrent ? "text-white" : isFuture ? "text-[#666]" : "text-[#888]"
                }`}
              >
                {stage.label}
              </p>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function DocketCard({
  docket,
  isPending,
  onTogglePin,
  onArchive,
}: {
  docket: Docket;
  isPending: boolean;
  onTogglePin: (docketId: string, nextPinned: boolean) => void;
  onArchive: (docketId: string) => void;
}) {
  const lastCommunication = getLatestActivity(docket);
  const statusDisplay = getStatusDisplay(docket, lastCommunication);
  const unreadCount = statusDisplay.unreadCount;
  const isCleared = docket.status === "cleared";
  const stripeColor = getStripeColor(docket, statusDisplay.stripeColor);

  return (
    <article
      className={`overflow-hidden rounded-xl border border-white/12 bg-[#171717] shadow-lg ${
        isCleared ? "opacity-60" : ""
      }`}
    >
      <div className="p-5">
        <div className="mb-4 flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
          <div className="min-w-0">
            <h2 className="truncate text-xl font-semibold text-white">{getCustomerName(docket)}</h2>
            <p className="mt-1 text-sm text-white/80 [overflow-wrap:anywhere]">{requestLine(docket)}</p>
            <div className="mt-2 flex flex-wrap gap-2">
              <LeadOriginBadge docket={docket} />
              {readinessOf(docket) ? <ReadinessBadge docket={docket} /> : <TemperatureBadge temperature={getDocketTemperature(docket)} />}
            </div>
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            <PinButton
              busy={isPending}
              onToggle={() => onTogglePin(docket.id, !docket.is_flagged)}
              pinned={Boolean(docket.is_flagged)}
            />
            <button
              className="rounded-lg border border-white/15 px-3 py-2 text-sm font-medium text-white/70 transition hover:border-white/30 hover:text-white disabled:opacity-50"
              disabled={isPending}
              onClick={() => onArchive(docket.id)}
              type="button"
            >
              Archive
            </button>
            <Link
              className="rounded-lg bg-[#E55125] px-4 py-2 text-sm font-semibold text-black transition hover:brightness-110"
              href={`/agent/docket/${docket.id}`}
            >
              Open Docket
            </Link>
          </div>
        </div>
        <div className="mb-2 h-[3px] w-full rounded-[2px]" style={{ backgroundColor: stripeColor }} />
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <p className={`text-sm ${statusDisplay.className}`}>{statusDisplay.text}</p>
          {unreadCount > 0 ? <UnreadBadge unreadCount={unreadCount} /> : null}
        </div>
        <div
          className="rounded bg-white/[0.03] px-[14px] py-2.5"
          style={{ borderLeft: `2px solid ${withAlpha(stripeColor, 0.4)}` }}
        >
          {lastCommunication ? (
            <>
              <p
                className={`text-xs ${lastCommunication.tone === "failure" ? "text-red-400" : "text-[#888]"}`}
              >
                {lastCommunication.directionLabel} · {formatRelativeTime(lastCommunication.timestamp)}
              </p>
              {lastCommunication.snippet ? (
                <p className="mt-1 text-[13px] leading-6 text-[#ccc]">{lastCommunication.snippet}</p>
              ) : null}
            </>
          ) : (
            <p className="text-sm text-[#888]">🎌 New lead — no communication yet</p>
          )}
        </div>
      </div>
      <div className="rounded-b-xl border-t border-white/10 bg-white/[0.02] px-5 pb-5 pt-3">
        <DocketProgressBar docket={docket} />
      </div>
    </article>
  );
}

function ArchivedDocketCard({
  docket,
  isPending,
  onUnarchive,
}: {
  docket: Docket;
  isPending: boolean;
  onUnarchive: (docketId: string) => void;
}) {
  const lastCommunication = getLatestActivity(docket);
  const statusDisplay = getStatusDisplay(docket, lastCommunication);

  return (
    <article className="overflow-hidden rounded-xl border border-white/12 bg-[#141414] p-5 opacity-90">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
        <div className="min-w-0">
          <h2 className="truncate text-lg font-semibold text-white">{getCustomerName(docket)}</h2>
          <p className="mt-1 text-sm text-white/80 [overflow-wrap:anywhere]">{requestLine(docket)}</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <LeadOriginBadge docket={docket} />
            {readinessOf(docket) ? <ReadinessBadge docket={docket} /> : <TemperatureBadge temperature={getDocketTemperature(docket)} />}
          </div>
          <p className={`mt-2 text-sm ${statusDisplay.className}`}>{statusDisplay.text}</p>
          {docket.archived_at ? (
            <p className="mt-1 text-xs text-white/45">Archived {formatRelativeTime(docket.archived_at)}</p>
          ) : null}
        </div>
        <div className="flex shrink-0 flex-wrap items-end gap-2 sm:flex-col">
          <button
            className="rounded-lg border border-white/20 px-4 py-2 text-sm font-medium text-white transition hover:bg-white/10 disabled:opacity-50"
            disabled={isPending}
            onClick={() => onUnarchive(docket.id)}
            type="button"
          >
            {isPending ? "Working…" : "Unarchive"}
          </button>
          <Link
            className="rounded-lg bg-[#E55125] px-4 py-2 text-sm font-semibold text-black transition hover:brightness-110"
            href={`/agent/docket/${docket.id}`}
          >
            Open Docket
          </Link>
        </div>
      </div>
    </article>
  );
}

// One stacked, collapsible card for 2+ dockets from the same person. Collapsed,
// it surfaces the single most-urgent member so nothing urgent is hidden; expanded,
// each member renders as its full normal card via renderMember.
function GroupCard({ members, renderMember }: { members: Docket[]; renderMember: (docket: Docket) => ReactNode }) {
  const [expanded, setExpanded] = useState(false);

  const orderedMembers = orderDocketsPinnedFirst(members);
  const summaryMember = sortDocketsByUrgency(members)[0];
  const summaryActivity = getLatestActivity(summaryMember);
  const summaryStatus = getStatusDisplay(summaryMember, summaryActivity);
  const stripeColor = getStripeColor(summaryMember, summaryStatus.stripeColor);
  const groupUnread = members.reduce((sum, member) => sum + getStatusDisplay(member).unreadCount, 0);
  const hasPinned = members.some((member) => member.is_flagged);

  return (
    <article className="overflow-hidden rounded-xl border border-white/12 bg-[#171717] shadow-lg">
      <button
        aria-expanded={expanded}
        className="w-full p-5 text-left transition hover:bg-white/[0.02]"
        onClick={() => setExpanded((previous) => !previous)}
        type="button"
      >
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              {hasPinned ? (
                <span aria-label="Pinned" className="text-[#E55125]" title="Contains a pinned docket">
                  ★
                </span>
              ) : null}
              <h2 className="truncate text-xl font-semibold text-white">{getCustomerName(summaryMember)}</h2>
            </div>
            <p className="mt-1 text-sm text-white/80 [overflow-wrap:anywhere]">{requestLine(summaryMember)}</p>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <span className="inline-flex h-6 items-center whitespace-nowrap rounded-full border border-white/20 bg-white/10 px-2.5 text-[11px] font-semibold uppercase tracking-wide text-white/80">
                {members.length} dockets
              </span>
              {readinessOf(summaryMember) ? <ReadinessBadge docket={summaryMember} /> : <TemperatureBadge temperature={getGroupTemperature(members)} />}
              {groupUnread > 0 ? <UnreadBadge unreadCount={groupUnread} /> : null}
            </div>
          </div>
          <span
            aria-hidden="true"
            className={`shrink-0 text-xl text-[#E55125] transition-transform ${expanded ? "rotate-180" : ""}`}
          >
            v
          </span>
        </div>
        {expanded ? null : (
          <div className="mt-3">
            <div className="mb-2 h-[3px] w-full rounded-[2px]" style={{ backgroundColor: stripeColor }} />
            <p className={`text-sm ${summaryStatus.className}`}>{summaryStatus.text}</p>
            <div
              className="mt-2 rounded bg-white/[0.03] px-[14px] py-2.5"
              style={{ borderLeft: `2px solid ${withAlpha(stripeColor, 0.4)}` }}
            >
              {summaryActivity ? (
                <>
                  <p className="text-xs text-[#888]">
                    Most urgent · {summaryActivity.directionLabel} · {formatRelativeTime(summaryActivity.timestamp)}
                  </p>
                  {summaryActivity.snippet ? (
                    <p className="mt-1 text-[13px] leading-6 text-[#ccc]">{summaryActivity.snippet}</p>
                  ) : null}
                </>
              ) : (
                <p className="text-sm text-[#888]">🎌 New lead — no communication yet</p>
              )}
            </div>
            <p className="mt-3 text-xs font-medium text-[#E55125]">Show all {members.length} dockets ▾</p>
          </div>
        )}
      </button>
      {expanded ? (
        <div className="space-y-3 border-t border-white/10 bg-white/[0.02] p-4">
          {orderedMembers.map((member) => renderMember(member))}
        </div>
      ) : null}
    </article>
  );
}

// The quote pool — a single, visually quieter collapsed band below the working
// list. Collapsed on every load; expanded, it renders the pool dockets with the
// exact same card + grouping as the working list (pin/archive still work, which
// is how a pool docket promotes itself into the working funnel).
function QuotePoolBand({
  stats,
  groups,
  expanded,
  onToggle,
  renderMember,
}: {
  stats: { poolCount: number; conversions: number; last30: number };
  groups: DocketGroup<Docket>[];
  expanded: boolean;
  onToggle: () => void;
  renderMember: (docket: Docket) => ReactNode;
}) {
  return (
    <section className="mt-8 overflow-hidden rounded-xl border border-white/10 bg-[#101010]">
      <button
        aria-expanded={expanded}
        className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left transition hover:bg-white/[0.02]"
        onClick={onToggle}
        type="button"
      >
        <div className="min-w-0">
          <h3 className="text-sm font-semibold uppercase tracking-wide text-white/70">Quote Pool</h3>
          <p className="mt-1 text-xs text-white/45">
            {stats.poolCount} lead{stats.poolCount === 1 ? "" : "s"} · {stats.conversions} became account
            {stats.conversions === 1 ? "" : "s"} · {stats.last30} in the last 30 days
          </p>
          <p className="mt-1 text-[11px] text-white/30">
            Unengaged quote leads, nurtured automatically. They promote into your working list the moment they engage.
          </p>
        </div>
        <span
          aria-hidden="true"
          className={`shrink-0 text-lg text-white/40 transition-transform ${expanded ? "rotate-180" : ""}`}
        >
          v
        </span>
      </button>
      {expanded ? (
        groups.length === 0 ? (
          <div className="border-t border-white/10 p-5 text-center text-sm text-white/45">The quote pool is empty.</div>
        ) : (
          <div className="grid gap-4 border-t border-white/10 bg-white/[0.01] p-4">
            {groups.map((group) =>
              group.dockets.length >= 2 ? (
                <GroupCard key={group.key} members={group.dockets} renderMember={renderMember} />
              ) : (
                renderMember(group.dockets[0])
              ),
            )}
          </div>
        )
      ) : null}
    </section>
  );
}

async function getAgentProfile(userId: string, supabase: ReturnType<typeof createBrowserSupabaseClient>) {
  const byId = await supabase
    .from("profiles")
    .select("role")
    .eq("id", userId)
    .maybeSingle();

  if (byId.data?.role) {
    return {
      role: byId.data.role as string,
    };
  }

  return {
    role: null,
  };
}

export default function AgentDashboardPage() {
  const router = useRouter();
  const supabase = useMemo(() => createBrowserSupabaseClient(), []);

  const [loading, setLoading] = useState(true);
  const [dockets, setDockets] = useState<Docket[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [role, setRole] = useState<string | null>(null);
  const [agentDisplayName, setAgentDisplayName] = useState("there");
  const [activeTriage, setActiveTriage] = useState<TriageChipId>("needs_you");
  const [filters, setFilters] = useState(emptyFilters);
  const [reviewTime, setReviewTime] = useState(() => Date.now());
  const [poolExpanded, setPoolExpanded] = useState(false);
  const [dashboardSuccessMessage, setDashboardSuccessMessage] = useState<string | null>(null);
  const [lastRefreshedAt, setLastRefreshedAt] = useState<string | null>(null);
  const [showArchived, setShowArchived] = useState(false);
  const [archivedDockets, setArchivedDockets] = useState<Docket[]>([]);
  const [archivedLoading, setArchivedLoading] = useState(false);
  const [pendingActionId, setPendingActionId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const fetchDockets = useCallback(
    async (archived: boolean): Promise<Docket[]> => {
      const { data, error: docketError } = await supabase
        .from("dockets")
        .select(DOCKET_SELECT)
        .eq("is_archived", archived)
        .order(archived ? "archived_at" : "created_at", { ascending: false });

      if (docketError) {
        throw new Error(docketError.message);
      }

      const loadedDockets = ((data as Docket[]) ?? []).map((docket) => ({ ...docket, unreadCount: 0 }));
      const docketIds = loadedDockets.map((docket) => docket.id);

      if (docketIds.length > 0) {
        const { data: unreadRows, error: unreadError } = await supabase
          .from("customer_questions")
          .select("docket_id")
          .in("docket_id", docketIds)
          .is("read_at", null);

        if (unreadError) {
          throw new Error(unreadError.message);
        }

        const unreadCountByDocketId = new Map<string, number>();
        for (const row of unreadRows ?? []) {
          const docketId = typeof row.docket_id === "string" ? row.docket_id : null;
          if (!docketId) {
            continue;
          }

          unreadCountByDocketId.set(docketId, (unreadCountByDocketId.get(docketId) ?? 0) + 1);
        }

        for (const docket of loadedDockets) {
          docket.unreadCount = unreadCountByDocketId.get(docket.id) ?? 0;
        }

        // SMS telemetry — separate FAIL-OPEN query so a missing sms_log table
        // (migration 017 unrun) never breaks the dockets load.
        const { data: smsRows, error: smsError } = await supabase
          .from("sms_log")
          .select("docket_id, sms_type, status, to_last4, error_code, error_message, created_at")
          .in("docket_id", docketIds)
          .order("created_at", { ascending: false });

        if (!smsError) {
          const smsByDocketId = new Map<string, SmsLogItem[]>();
          for (const row of smsRows ?? []) {
            const smsDocketId = typeof row.docket_id === "string" ? row.docket_id : null;
            if (!smsDocketId) {
              continue;
            }
            const list = smsByDocketId.get(smsDocketId) ?? [];
            list.push(row as SmsLogItem);
            smsByDocketId.set(smsDocketId, list);
          }
          for (const docket of loadedDockets) {
            docket.sms_log = smsByDocketId.get(docket.id) ?? [];
          }
        }
      }

      return loadedDockets;
    },
    [supabase],
  );

  const loadDashboard = useCallback(async () => {
    const { data: userResponse } = await supabase.auth.getUser();
    const user = userResponse.user;

    if (!user) {
      router.replace("/agent/login");
      return;
    }

    const profile = await getAgentProfile(user.id, supabase);
    const role = profile.role;

    if (role !== "agent" && role !== "admin") {
      await supabase.auth.signOut();
      router.replace("/agent/login");
      return;
    }

    setRole(role);
    setAgentDisplayName(deriveDisplayNameFromEmail(user.email) ?? "there");

    if (role === "admin") {
      router.replace("/admin/dashboard");
      return;
    }

    try {
      const loadedDockets = await fetchDockets(false);
      setError(null);
      setDockets(sortDocketsByUrgency(loadedDockets));
      setReviewTime(Date.now());
      setLastRefreshedAt(new Date().toISOString());
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Failed to load dockets.");
    } finally {
      setLoading(false);
    }
  }, [fetchDockets, router, supabase]);

  const loadArchived = useCallback(async () => {
    setArchivedLoading(true);
    setActionError(null);
    try {
      const loaded = await fetchDockets(true);
      setReviewTime(Date.now());
      setArchivedDockets(sortDocketsByUrgency(loaded));
      setShowArchived(true);
    } catch (loadError) {
      setActionError(loadError instanceof Error ? loadError.message : "Failed to load archived dockets.");
    } finally {
      setArchivedLoading(false);
    }
  }, [fetchDockets]);

  useEffect(() => {
    if (window.sessionStorage.getItem(DASHBOARD_REFRESH_FLAG)) {
      window.sessionStorage.removeItem(DASHBOARD_REFRESH_FLAG);
    }

    const timeoutId = window.setTimeout(() => {
      const successMessage = window.sessionStorage.getItem(DASHBOARD_SUCCESS_MESSAGE_KEY);
      if (successMessage) {
        window.sessionStorage.removeItem(DASHBOARD_SUCCESS_MESSAGE_KEY);
        setDashboardSuccessMessage(successMessage);
      }

      void loadDashboard();
    }, 0);

    return () => {
      window.clearTimeout(timeoutId);
    };
  }, [loadDashboard]);

  useEffect(() => {
    function handleVisibilityChange() {
      if (document.visibilityState === "visible") {
        if (window.sessionStorage.getItem(DASHBOARD_REFRESH_FLAG)) {
          window.sessionStorage.removeItem(DASHBOARD_REFRESH_FLAG);
        }

        void loadDashboard();
      }
    }

    function handleDashboardRefresh() {
      if (window.sessionStorage.getItem(DASHBOARD_REFRESH_FLAG)) {
        window.sessionStorage.removeItem(DASHBOARD_REFRESH_FLAG);
      }

      void loadDashboard();
    }

    window.addEventListener("focus", handleDashboardRefresh);
    window.addEventListener("pageshow", handleDashboardRefresh);
    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      window.removeEventListener("focus", handleDashboardRefresh);
      window.removeEventListener("pageshow", handleDashboardRefresh);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [loadDashboard]);

  const records = showArchived ? archivedDockets : dockets;
  const matching = useMemo(() => records.filter(d => matchesFilters(d, filters, reviewTime)), [records, filters, reviewTime]);
  const workingDockets = useMemo(() => matching.filter(isWorkingLead), [matching]);
  const poolDockets = useMemo(() => matching.filter(d => !isWorkingLead(d)), [matching]);

  // Triage chip counts scope to WORKING leads only — the pool is a separate funnel.
  const triageCounts = useMemo(() => {
    const counts: Record<TriageChipId, number> = {
      all: workingDockets.length,
      needs_you: 0,
      working: 0,
      cold: 0,
    };

    for (const docket of workingDockets) {
      counts[getDocketTriageBucket(docket)] += 1;
    }

    return counts;
  }, [workingDockets]);

  const visibleWorkingGroups = useMemo(() => {
    const scoped =
      activeTriage === "all"
        ? workingDockets
        : workingDockets.filter((docket) => getDocketTriageBucket(docket) === activeTriage);
    return groupDocketsForDisplay(orderDocketsPinnedFirst(scoped));
  }, [activeTriage, workingDockets]);

  const poolGroups = useMemo(() => groupDocketsForDisplay(orderDocketsPinnedFirst(poolDockets)), [poolDockets]);

  const poolStats = useMemo(() => {
    const now = Date.now();
    const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;
    // Conversions: quote-origin (non-Find-My-JDM) dockets that claimed an account.
    // They are working leads now, but they are the pool's success metric.
    const conversions = matching.filter(
      (docket) => docket.lead_source === "exact_quote" && Boolean(docket.customer_id),
    ).length;
    const last30 = poolDockets.filter((docket) => {
      const created = new Date(docket.created_at).getTime();
      return Number.isFinite(created) && now - created <= THIRTY_DAYS_MS;
    }).length;
    return { poolCount: poolDockets.length, conversions, last30 };
  }, [matching, poolDockets]);

  const archivedGroups = useMemo(() => groupDocketsForDisplay(matching), [matching]);

  async function patchDocket(docketId: string, body: Record<string, unknown>) {
    const response = await fetch(`/api/agent/docket/${docketId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });

    const result = (await response.json()) as { success?: boolean; error?: string };

    if (!response.ok || !result.success) {
      throw new Error(result.error ?? "Update failed.");
    }
  }

  function handleToggleShowArchived() {
    const next = !showArchived;
    setFilters(emptyFilters);
    if (next) void loadArchived();
    else setShowArchived(false);
  }

  async function handleArchive(docketId: string) {
    const confirmed = window.confirm(
      "Archive this docket? It will be hidden from your main view. You can find it anytime under Show Archived.",
    );
    if (!confirmed) {
      return;
    }

    setActionError(null);
    setPendingActionId(docketId);
    try {
      await patchDocket(docketId, { is_archived: true });
      setDockets((prev) => prev.filter((docket) => docket.id !== docketId));
    } catch (archiveError) {
      setActionError(archiveError instanceof Error ? archiveError.message : "Failed to archive docket.");
    } finally {
      setPendingActionId(null);
    }
  }

  async function handleUnarchive(docketId: string) {
    setActionError(null);
    setPendingActionId(docketId);
    try {
      await patchDocket(docketId, { is_archived: false });
      setArchivedDockets((prev) => prev.filter((docket) => docket.id !== docketId));
      void loadDashboard();
    } catch (unarchiveError) {
      setActionError(unarchiveError instanceof Error ? unarchiveError.message : "Failed to unarchive docket.");
    } finally {
      setPendingActionId(null);
    }
  }

  async function handleTogglePin(docketId: string, nextPinned: boolean) {
    setActionError(null);
    setPendingActionId(docketId);
    setDockets((prev) =>
      prev.map((docket) => (docket.id === docketId ? { ...docket, is_flagged: nextPinned } : docket)),
    );
    try {
      await patchDocket(docketId, { is_flagged: nextPinned });
    } catch (pinError) {
      setDockets((prev) =>
        prev.map((docket) => (docket.id === docketId ? { ...docket, is_flagged: !nextPinned } : docket)),
      );
      setActionError(pinError instanceof Error ? pinError.message : "Failed to update pin.");
    } finally {
      setPendingActionId(null);
    }
  }

  async function handleSignOut() {
    await supabase.auth.signOut();
    router.push("/agent/login");
  }

  const renderActiveMember = (docket: Docket) => (
    <DocketCard
      docket={docket}
      isPending={pendingActionId === docket.id}
      key={docket.id}
      onArchive={handleArchive}
      onTogglePin={handleTogglePin}
    />
  );

  const renderArchivedMember = (docket: Docket) => (
    <ArchivedDocketCard
      docket={docket}
      isPending={pendingActionId === docket.id}
      key={docket.id}
      onUnarchive={handleUnarchive}
    />
  );

  return (
    <main className="min-h-screen bg-[#0d0d0d] px-4 py-5 text-white sm:px-6">
      <div className="mx-auto w-full max-w-[1400px]">
        <header className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-4">
          <div className="text-left">
            <img
              src="https://scfezjqjbzqbtfsveedl.supabase.co/storage/v1/object/public/docket-files/Assets/JDMRUSH_Imports_RGB_Colour-white_png.png"
              alt="JDM Rush Imports"
              style={{ height: "36px", display: "block", marginBottom: "4px" }}
            />
            <h1 className="mt-2 text-xl font-semibold sm:text-2xl">Export Agent Dashboard</h1>
          </div>
          <div className="flex justify-center">
            <div className="flex items-center gap-2">
              {role === "admin" ? (
                <Link
                  className="rounded-lg border border-white/20 px-4 py-2 text-sm font-medium text-white transition hover:bg-white/10"
                  href="/admin/dashboard"
                >
                  Admin Dashboard
                </Link>
              ) : null}
              <button
                className="rounded-lg border border-[#E55125] px-4 py-2 text-sm font-medium text-[#E55125] transition hover:bg-[#E55125] hover:text-white"
                onClick={handleSignOut}
                type="button"
              >
                Sign Out
              </button>
            </div>
          </div>
        </header>

        {loading ? <p className="text-white/75">Loading dockets...</p> : null}
        {dashboardSuccessMessage ? (
          <div className="mb-4 rounded-lg border border-[#22c55e]/30 bg-[#22c55e]/10 px-4 py-3 text-sm font-medium text-[#4ade80]">
            {dashboardSuccessMessage}
          </div>
        ) : null}
        {error ? <p className="text-red-400">{error}</p> : null}
        {actionError ? <p className="mb-4 text-red-400">{actionError}</p> : null}

        {!loading && !error ? (
          <>
            <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm text-white/60">
                {showArchived
                  ? "Archived dockets"
                  : `${dockets.length} active docket${dockets.length === 1 ? "" : "s"}`}
              </p>
              <button
                disabled={archivedLoading}
                aria-pressed={showArchived}
                className={`rounded-lg border px-4 py-2 text-sm font-medium transition ${
                  showArchived
                    ? "border-[#E55125] bg-[#E55125]/15 text-[#f47a55]"
                    : "border-white/20 text-white/80 hover:bg-white/10 hover:text-white"
                }`}
                onClick={handleToggleShowArchived}
                type="button"
              >
                {archivedLoading ? "Loading…" : showArchived ? "← Back to Active" : "Show Archived"}
              </button>
            </div>

            <SalesDesk key={String(showArchived)} records={records} archived={showArchived}>
            <DashboardTools flagLabel="Pinned only" records={records} now={reviewTime} archived={showArchived}
                filters={filters} count={showArchived ? matching.length : triageCounts[activeTriage] + poolDockets.length}
                resetScope={() => setActiveTriage("all")}
                onChange={next => {
                  setFilters(next);
                  if (next.query !== filters.query || next.readiness !== filters.readiness || next.flagged !== filters.flagged) {
                    setActiveTriage("all");
                  }
                  setPoolExpanded(Boolean(next.query.trim()));
                }} />
            {showArchived ? (
              archivedGroups.length === 0 ? (
                <div className="rounded-xl border border-dashed border-white/20 bg-white/[0.03] p-8 text-center text-white/70">
                  {archivedDockets.length ? "No archived dockets match these filters." : "No archived dockets."}
                </div>
              ) : (
                <div className="grid gap-4">
                  {archivedGroups.map((group) =>
                    group.dockets.length >= 2 ? (
                      <GroupCard key={group.key} members={group.dockets} renderMember={renderArchivedMember} />
                    ) : (
                      renderArchivedMember(group.dockets[0])
                    ),
                  )}
                </div>
              )
            ) : dockets.length === 0 ? (
              <div className="rounded-xl border border-dashed border-white/20 bg-white/[0.03] p-8 text-center text-white/70">
                No dockets yet.
              </div>
            ) : (
              <>
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                  <h2 className="font-semibold">Working leads</h2>
                  {lastRefreshedAt && <p className="text-xs text-white/65">{agentDisplayName} · Updated {formatRelativeTime(lastRefreshedAt)}</p>}
                </div>
                <section className="mb-4 flex flex-wrap gap-2">
                  {TRIAGE_CHIPS.map((chip) => {
                    const isActiveChip = activeTriage === chip.id;
                    return (
                      <button
                        aria-pressed={isActiveChip}
                        className={`inline-flex items-center gap-2 rounded-full border px-4 py-2 text-sm font-semibold transition ${
                          isActiveChip
                            ? "border-[#E55125] bg-[#E55125] text-black"
                            : "border-white/15 bg-[#141414] text-white/70 hover:border-white/30 hover:text-white"
                        }`}
                        key={chip.id}
                        onClick={() => setActiveTriage(chip.id)}
                        type="button"
                      >
                        {chip.label}
                        <span
                          className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
                            isActiveChip ? "bg-white/25" : "bg-white/10"
                          }`}
                        >
                          {triageCounts[chip.id]}
                        </span>
                      </button>
                    );
                  })}
                </section>

                <div className="grid gap-4">
                  {visibleWorkingGroups.map((group) =>
                    group.dockets.length >= 2 ? (
                      <GroupCard key={group.key} members={group.dockets} renderMember={renderActiveMember} />
                    ) : (
                      renderActiveMember(group.dockets[0])
                    ),
                  )}
                  {visibleWorkingGroups.length === 0 ? (
                    <div className="rounded-xl border border-white/10 bg-[#131313] p-6 text-center text-sm text-white/60">
                      No working leads match these filters.
                    </div>
                  ) : null}
                </div>

                {poolStats.poolCount > 0 ? (
                  <QuotePoolBand
                    expanded={poolExpanded}
                    groups={poolGroups}
                    onToggle={() => setPoolExpanded((previous) => !previous)}
                    renderMember={renderActiveMember}
                    stats={poolStats}
                  />
                ) : null}
              </>
            )}
            </SalesDesk>
          </>
        ) : null}
      </div>
    </main>
  );
}
