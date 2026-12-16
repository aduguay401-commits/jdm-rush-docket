import { guidance, readinessOf, readinessRank } from "./qualification";

export type DashboardDocketStatusHistoryItem = {
  old_status: string | null;
  new_status: string | null;
  changed_at?: string | null;
};

export type DashboardMarcusQuestionItem = {
  question_text: string | null;
  answer_text: string | null;
  answered_at: string | null;
  created_at: string | null;
};

export type DashboardCustomerQuestionItem = {
  question_text: string | null;
  created_at: string | null;
  read_at?: string | null;
};

export type DashboardEmailLogItem = {
  email_type: string | null;
  subject: string | null;
  body_snapshot?: string | null;
  sent_at: string | null;
};

export type DashboardDisplayDocket = {
  lead_source_detail?: Record<string, unknown> | null;
  id: string;
  created_at: string;
  status: string | null;
  docket_status_history?: DashboardDocketStatusHistoryItem[] | null;
  customer_first_name: string | null;
  customer_last_name: string | null;
  unreadCount?: number | null;
  marcus_questions?: DashboardMarcusQuestionItem[] | null;
  customer_questions?: DashboardCustomerQuestionItem[] | null;
  email_log?: DashboardEmailLogItem[] | null;
  sms_log?: DashboardSmsLogItem[] | null;
};

export type LatestActivityType = "customer_question" | "customer_answer" | "agent_question" | "agent_email" | "system_email" | "agent_sms";

export type DashboardSmsLogItem = {
  sms_type: string | null;
  status: string | null;
  to_last4: string | null;
  error_code: string | null;
  error_message: string | null;
  created_at: string | null;
};

const SMS_FAILURE_STATUSES = new Set(["failed", "undelivered", "send_error"]);

function formatSmsTypeLabel(smsType: string | null | undefined): string {
  if (smsType === "questions_sent") return "Questions SMS";
  return smsType ? smsType.replace(/_/g, " ") : "SMS";
}
export type LatestActivitySender = "agent" | "customer";

export type LatestActivity = {
  type: LatestActivityType;
  sender: LatestActivitySender;
  timestamp: string;
  subject: string | null;
  snippet: string | null;
  directionLabel: string;
  source_type: LatestActivityType;
  direction: LatestActivitySender;
  tone?: "failure";
};

export type StatusDisplay = {
  text: string;
  className: string;
  stripeColor: string;
  unreadCount: number;
};

export type ProgressBarStageState = {
  currentIndex: number;
  completedStages: number[];
  isDimmedCurrent: boolean;
  status: string;
  currentStageClassName: string;
  completedStageClassName: string;
  futureStageClassName: string;
  completedLineClassName: string;
  futureLineClassName: string;
};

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

const STATUS_LINE_CONTENT: Record<string, { text: string; className: string }> = {
  new: {
    text: "🏎️ New lead — send first questions",
    className: "font-semibold text-[#4ade80]",
  },
  questions_sent: {
    text: "⏳ Questions sent. Monitoring for answers.",
    className: "font-normal text-[#aaa]",
  },
  answers_received: {
    text: "🏎️ Customer answered — respond or pull research",
    className: "font-semibold text-[#4ade80]",
  },
  research_in_progress: {
    text: "🏎️ Research in progress",
    className: "font-semibold text-[#fb923c]",
  },
  report_sent: {
    text: "⏳ Report sent. Awaiting customer decision.",
    className: "font-normal text-[#aaa]",
  },
  decision_made: {
    text: "🏎️ Customer approved — handoff to Adam",
    className: "font-semibold text-[#4ade80]",
  },
  sold_in_delivery: {
    text: "🚚 Purchase complete — in delivery",
    className: "font-semibold text-[#38bdf8]",
  },
  cleared: {
    text: "✅ Deal cleared",
    className: "font-medium text-[#4ade80]",
  },
  unresponsive: {
    text: "⚠️ No response after follow-ups",
    className: "font-medium text-[#fbbf24]",
  },
  lost: {
    text: "✕ Lost",
    className: "font-normal text-[#666]",
  },
  paused: {
    text: "⏸ Paused",
    className: "font-normal text-[#666]",
  },
};

const PROGRESS_STAGE_INDEX_BY_STATUS: Record<string, number> = {
  new: 0,
  questions_sent: 1,
  answers_received: 1,
  research_in_progress: 2,
  report_sent: 3,
  decision_made: 4,
  sold_in_delivery: 5,
  cleared: 5,
};

const CURRENT_STAGE_STYLES: Record<string, string> = {
  new: "border-blue-300 bg-blue-400 shadow-[0_0_12px_rgba(96,165,250,0.6)]",
  questions_sent: "border-amber-200 bg-amber-300 shadow-[0_0_12px_rgba(252,211,77,0.55)]",
  answers_received: "border-[#86efac] bg-[#22c55e] shadow-[0_0_12px_rgba(34,197,94,0.55)]",
  research_in_progress: "border-[#ffb197] bg-[#E55125] shadow-[0_0_12px_rgba(229,81,37,0.6)]",
  report_sent: "border-blue-200 bg-blue-400 shadow-[0_0_12px_rgba(96,165,250,0.55)]",
  decision_made: "border-[#86efac] bg-[#22c55e] shadow-[0_0_12px_rgba(34,197,94,0.55)]",
  sold_in_delivery: "border-sky-200 bg-sky-400 shadow-[0_0_12px_rgba(56,189,248,0.6)]",
  cleared: "border-emerald-200 bg-emerald-400 shadow-[0_0_12px_rgba(52,211,153,0.65)]",
};

const DIMMED_STATUS_SET = new Set(["unresponsive", "lost", "paused"]);

const STATUS_STRIPE_COLORS: Record<string, string> = {
  new: "#4ade80",
  questions_sent: "rgba(168,162,158,0.5)",
  answers_received: "#4ade80",
  research_in_progress: "#fb923c",
  report_sent: "rgba(168,162,158,0.5)",
  decision_made: "#4ade80",
  sold_in_delivery: "#38bdf8",
  cleared: "#4ade80",
  unresponsive: "#fbbf24",
  lost: "#525252",
  paused: "#525252",
};

const ACTION_STRIPE_COLOR = "#4ade80";
const WAITING_STRIPE_COLOR = "rgba(168,162,158,0.5)";

const CLOSED_STATUS_PRIORITY: Record<string, number> = {
  cleared: 0,
  unresponsive: 1,
  lost: 2,
  paused: 2,
};

function formatStatus(status: string | null | undefined) {
  const normalized = status ?? "new";
  return STATUS_LABELS[normalized] ?? normalized;
}

function truncateSnippet(value: string | null | undefined, maxLength = 100) {
  const normalized = value?.replace(/\s+/g, " ").trim();
  if (!normalized) {
    return null;
  }

  return normalized.length > maxLength ? `${normalized.slice(0, maxLength).trimEnd()}...` : normalized;
}

function getCustomerFacingEmailCommunication(
  email: DashboardEmailLogItem
): Pick<LatestActivity, "directionLabel" | "snippet" | "subject"> | null {
  const emailType = email.email_type;

  if (!emailType) {
    return null;
  }

  const labelsByType: Record<string, Pick<LatestActivity, "directionLabel" | "snippet" | "subject">> = {
    email_1_customer_welcome: {
      directionLabel: "📤 Welcome email sent",
      subject: email.subject ?? null,
      snippet: "Welcome email sent to customer",
    },
    email_2_questions_sent: {
      directionLabel: "📤 Questions sent",
      subject: email.subject ?? null,
      snippet: truncateSnippet(email.subject) ?? "Research questions sent to customer",
    },
    email_4_report_ready: {
      directionLabel: "📤 Report sent",
      subject: email.subject ?? null,
      snippet: "Full research report sent to customer",
    },
    email_5_customer_approval_next_steps: {
      directionLabel: "📤 Approval next steps sent",
      subject: email.subject ?? null,
      snippet: "Deposit and agreement instructions sent",
    },
    manual_reminder: {
      directionLabel: "📤 Manual reminder sent",
      subject: email.subject ?? null,
      snippet: "Status reminder sent to customer",
    },
  };

  if (labelsByType[emailType]) {
    return labelsByType[emailType];
  }

  const sequenceMatch = /^sequence_([ABC])_step_([123])$/.exec(emailType);
  if (!sequenceMatch) {
    return null;
  }

  const [, sequenceType, step] = sequenceMatch;

  if (sequenceType === "A") {
    return {
      directionLabel: `📤 Follow-up #${step} sent`,
      subject: email.subject ?? null,
      snippet: "Questions follow-up sent to customer",
    };
  }

  if (sequenceType === "B") {
    return {
      directionLabel: `📤 Report follow-up #${step} sent`,
      subject: email.subject ?? null,
      snippet: "Report follow-up sent to customer",
    };
  }

  return {
    directionLabel: `📤 Approval follow-up #${step} sent`,
    subject: email.subject ?? null,
    snippet: "Approval follow-up sent to customer",
  };
}

export function getLatestActivity(docket: DashboardDisplayDocket): LatestActivity | null {
  const customerFirstName = docket.customer_first_name?.trim() || "Customer";
  type LatestActivityCandidate = LatestActivity & {
    email_type?: string | null;
  };

  const candidates: LatestActivityCandidate[] = [];

  for (const question of docket.marcus_questions ?? []) {
    if (question.question_text?.trim() && question.created_at) {
      candidates.push({
        direction: "agent",
        sender: "agent",
        source_type: "agent_question",
        type: "agent_question",
        directionLabel: "📤 You",
        subject: null,
        snippet: truncateSnippet(question.question_text),
        timestamp: question.created_at,
      });
    }

    if (question.answer_text?.trim() && question.answered_at) {
      candidates.push({
        direction: "customer",
        sender: "customer",
        source_type: "customer_answer",
        type: "customer_answer",
        directionLabel: `📥 ${customerFirstName}`,
        subject: null,
        snippet: truncateSnippet(question.answer_text),
        timestamp: question.answered_at,
      });
    }
  }

  for (const question of docket.customer_questions ?? []) {
    if (question.question_text?.trim() && question.created_at) {
      candidates.push({
        direction: "customer",
        sender: "customer",
        source_type: "customer_question",
        type: "customer_question",
        directionLabel: `📥 ${customerFirstName}`,
        subject: null,
        snippet: truncateSnippet(question.question_text),
        timestamp: question.created_at,
      });
    }
  }

  for (const email of docket.email_log ?? []) {
    if (email.sent_at) {
      const emailCommunication = getCustomerFacingEmailCommunication(email);

      if (!emailCommunication) {
        continue;
      }

      candidates.push({
        direction: "agent",
        sender: "agent",
        source_type: "agent_email",
        type: "agent_email",
        email_type: email.email_type,
        directionLabel: emailCommunication.directionLabel,
        subject: emailCommunication.subject,
        snippet: emailCommunication.snippet,
        timestamp: email.sent_at,
      });
    }
  }

  for (const sms of docket.sms_log ?? []) {
    if (!sms.created_at) {
      continue;
    }
    const failed = SMS_FAILURE_STATUSES.has(sms.status ?? "");
    const typeLabel = formatSmsTypeLabel(sms.sms_type);
    candidates.push({
      direction: "agent",
      sender: "agent",
      source_type: "agent_sms",
      type: "agent_sms",
      directionLabel: failed ? `📱 SMS FAILED — ${typeLabel}` : "📱 SMS sent",
      subject: null,
      snippet: failed
        ? `${sms.status}${sms.error_code ? " (" + sms.error_code + ")" : ""}${sms.error_message ? ": " + sms.error_message : ""}`
        : `${typeLabel}${sms.to_last4 ? " · ••••" + sms.to_last4 : ""} · ${sms.status ?? "sent"}`,
      timestamp: sms.created_at,
      ...(failed ? { tone: "failure" as const } : {}),
    });
  }

  const dedupedCandidates = candidates.filter((candidate) => {
    if (candidate.source_type !== "agent_email") {
      return true;
    }

    const isPairedAgentQuestionEmail = candidate.email_type === "email_2_questions_sent";
    const isPairedCustomerQuestionEmail =
      candidate.email_type?.startsWith("customer_followup_question_sent") ||
      candidate.email_type?.startsWith("report_question_sent");

    if (!isPairedAgentQuestionEmail && !isPairedCustomerQuestionEmail) {
      return true;
    }

    const pairedSourceType = isPairedAgentQuestionEmail ? "agent_question" : "customer_question";
    const emailTime = new Date(candidate.timestamp).getTime();

    return !candidates.some((otherCandidate) => {
      if (otherCandidate.source_type !== pairedSourceType) {
        return false;
      }

      const otherTime = new Date(otherCandidate.timestamp).getTime();
      return Math.abs(emailTime - otherTime) < 60_000;
    });
  });

  return dedupedCandidates.reduce<LatestActivity | null>((latest, candidate) => {
    if (!latest) {
      return candidate;
    }

    return new Date(candidate.timestamp).getTime() > new Date(latest.timestamp).getTime() ? candidate : latest;
  }, null);
}

export function getStripeColor(status: string | null | undefined) {
  return STATUS_STRIPE_COLORS[status ?? "new"] ?? WAITING_STRIPE_COLOR;
}

function isOutboundCommunication(sourceType: LatestActivity["source_type"] | undefined) {
  return sourceType === "agent_question" || sourceType === "agent_email" || sourceType === "system_email";
}

export function getUnreadCustomerMessageCount(docket: DashboardDisplayDocket) {
  if (typeof docket.unreadCount === "number" && Number.isFinite(docket.unreadCount)) {
    return Math.max(0, docket.unreadCount);
  }

  return (docket.customer_questions ?? []).filter((question) => question.read_at === null).length;
}

export function getStatusDisplay(
  docket: DashboardDisplayDocket,
  latestActivity: LatestActivity | null = getLatestActivity(docket)
): StatusDisplay {
  const normalizedStatus = docket.status ?? "new";
  const unreadCount = getUnreadCustomerMessageCount(docket);
  const defaultStatusLine = STATUS_LINE_CONTENT[normalizedStatus] ?? {
    text: formatStatus(normalizedStatus),
    className: "font-normal text-[#888]",
  };

  if (normalizedStatus === "new") {
    const priority = readinessOf(docket);
    if (unreadCount || latestActivity?.source_type === "customer_question") {
      return { text: "Reply to the customer’s question", className: "font-semibold text-green-300", stripeColor: ACTION_STRIPE_COLOR, unreadCount };
    }
    if (priority) {
      const waiting = waitingForResearcher(docket);
      return {
        text: waiting || priority !== "Researching" ? guidance[priority] : "Review the customer’s reply",
        className: waiting ? "text-white/75" : "font-semibold text-green-300",
        stripeColor: waiting ? WAITING_STRIPE_COLOR : ACTION_STRIPE_COLOR,
        unreadCount,
      };
    }
  }

  if (normalizedStatus === "report_sent" || normalizedStatus === "research_in_progress") {
    if (latestActivity?.source_type === "customer_question") {
      return {
        text: "🏎️ Customer asked a question — respond",
        className: "font-semibold text-[#4ade80]",
        stripeColor: ACTION_STRIPE_COLOR,
        unreadCount,
      };
    }

    return {
      ...defaultStatusLine,
      stripeColor: getStripeColor(normalizedStatus),
      unreadCount,
    };
  }

  if (normalizedStatus === "questions_sent") {
    if (latestActivity?.source_type === "customer_question") {
      return {
        text: "🏎️ Customer asked a question — respond",
        className: "font-semibold text-[#4ade80]",
        stripeColor: ACTION_STRIPE_COLOR,
        unreadCount,
      };
    }

    if (latestActivity?.source_type === "customer_answer") {
      return {
        text: "🏎️ Customer answered — respond or pull research",
        className: "font-semibold text-[#4ade80]",
        stripeColor: ACTION_STRIPE_COLOR,
        unreadCount,
      };
    }
  }

  if (normalizedStatus === "answers_received") {
    if (latestActivity?.source_type === "customer_question") {
      return {
        text: "🏎️ Customer asked a question — respond",
        className: "font-semibold text-[#4ade80]",
        stripeColor: ACTION_STRIPE_COLOR,
        unreadCount,
      };
    }

    if (latestActivity?.source_type === "customer_answer") {
      return {
        ...defaultStatusLine,
        stripeColor: getStripeColor(normalizedStatus),
        unreadCount,
      };
    }

    if (isOutboundCommunication(latestActivity?.source_type)) {
      return {
        text: "⏳ Follow-up sent. Awaiting customer response.",
        className: "font-normal text-[#aaa]",
        stripeColor: WAITING_STRIPE_COLOR,
        unreadCount,
      };
    }
  }

  return {
    ...defaultStatusLine,
    stripeColor: getStripeColor(normalizedStatus),
    unreadCount,
  };
}

function sortStatusHistory(history: DashboardDocketStatusHistoryItem[] | null | undefined) {
  return Array.isArray(history)
    ? [...history].sort((a, b) => {
        const aTime = new Date(a.changed_at ?? 0).getTime();
        const bTime = new Date(b.changed_at ?? 0).getTime();
        return bTime - aTime;
      })
    : [];
}

function findPreviousPipelineStage(status: string, history: DashboardDocketStatusHistoryItem[] | null | undefined) {
  for (const item of sortStatusHistory(history)) {
    if (item.new_status === status && item.old_status && item.old_status in PROGRESS_STAGE_INDEX_BY_STATUS) {
      return PROGRESS_STAGE_INDEX_BY_STATUS[item.old_status];
    }

    if (item.new_status && item.new_status in PROGRESS_STAGE_INDEX_BY_STATUS) {
      return PROGRESS_STAGE_INDEX_BY_STATUS[item.new_status];
    }

    if (item.old_status && item.old_status in PROGRESS_STAGE_INDEX_BY_STATUS) {
      return PROGRESS_STAGE_INDEX_BY_STATUS[item.old_status];
    }
  }

  return 0;
}

export function getProgressBarStage(status: string | null | undefined, docket?: DashboardDisplayDocket): ProgressBarStageState {
  const normalizedStatus = status ?? "new";
  const currentIndex =
    normalizedStatus in PROGRESS_STAGE_INDEX_BY_STATUS
      ? PROGRESS_STAGE_INDEX_BY_STATUS[normalizedStatus]
      : DIMMED_STATUS_SET.has(normalizedStatus)
        ? findPreviousPipelineStage(normalizedStatus, docket?.docket_status_history)
        : 0;
  const isDimmedCurrent = !(normalizedStatus in PROGRESS_STAGE_INDEX_BY_STATUS) && DIMMED_STATUS_SET.has(normalizedStatus);

  return {
    currentIndex,
    completedStages: Array.from({ length: currentIndex }, (_, index) => index),
    isDimmedCurrent,
    status: normalizedStatus,
    currentStageClassName: isDimmedCurrent
      ? "border-zinc-500 bg-zinc-600"
      : (CURRENT_STAGE_STYLES[normalizedStatus] ?? "border-white/50 bg-white/60"),
    completedStageClassName: "border-white bg-white",
    futureStageClassName: "border-zinc-700 bg-zinc-800",
    completedLineClassName: "bg-white/65",
    futureLineClassName: "bg-zinc-800",
  };
}

type DocketWithLatestActivity = {
  docket: DashboardDisplayDocket;
  latestActivity: LatestActivity | null;
};

export function waitingForResearcher(docket: DashboardDisplayDocket) {
  return docket.status === "new" && readinessOf(docket) === "Researching" &&
    !getUnreadCustomerMessageCount(docket) && !hasCustomerEngagement(docket);
}

function getDocketUrgencyPriority({ docket, latestActivity }: DocketWithLatestActivity) {
  const status = docket.status ?? "new";
  const sourceType = latestActivity?.source_type;

  if (sourceType === "customer_question") {
    return 0;
  }

  if ((status === "answers_received" || status === "questions_sent") && sourceType === "customer_answer") {
    return 1;
  }

  if (status === "new") {
    if (getUnreadCustomerMessageCount(docket)) return 0;
    if (waitingForResearcher(docket)) return 5;
    return 2;
  }

  if (status === "research_in_progress") {
    return 3;
  }

  if (status === "decision_made") {
    return 4;
  }

  if (status === "sold_in_delivery") {
    return 5;
  }

  if (status === "questions_sent" || status === "report_sent" || status === "answers_received") {
    return 5;
  }

  if (status in CLOSED_STATUS_PRIORITY) {
    return 6;
  }

  return 6;
}

function getDocketSortTimestamp({ docket, latestActivity }: DocketWithLatestActivity) {
  const timestamp = latestActivity?.timestamp ?? docket.created_at;
  const time = new Date(timestamp).getTime();

  return Number.isFinite(time) ? time : 0;
}

function compareDocketsByUrgency(a: DocketWithLatestActivity, b: DocketWithLatestActivity) {
  const aPriority = getDocketUrgencyPriority(a);
  const bPriority = getDocketUrgencyPriority(b);

  if (aPriority !== bPriority) {
    return aPriority - bPriority;
  }

  // Keep inbound questions and customer replies ahead of new searches.
  if (aPriority === 2) {
    const difference = readinessRank(a.docket) - readinessRank(b.docket);
    if (difference) return difference;
  }

  if (aPriority === 6) {
    const aStatusPriority = CLOSED_STATUS_PRIORITY[a.docket.status ?? ""] ?? Number.MAX_SAFE_INTEGER;
    const bStatusPriority = CLOSED_STATUS_PRIORITY[b.docket.status ?? ""] ?? Number.MAX_SAFE_INTEGER;

    if (aStatusPriority !== bStatusPriority) {
      return aStatusPriority - bStatusPriority;
    }
  }

  return getDocketSortTimestamp(b) - getDocketSortTimestamp(a);
}

export function sortDocketsByUrgency<TDocket extends DashboardDisplayDocket>(dockets: TDocket[]) {
  return dockets
    .map((docket) => ({
      docket,
      latestActivity: getLatestActivity(docket),
    }))
    .sort(compareDocketsByUrgency)
    .map(({ docket }) => docket);
}

export type DocketTriageBucket = "needs_you" | "working" | "cold";

// Triage buckets reuse the existing urgency priority so chip filtering and the
// within-bucket urgency sort never disagree:
//   0 customer_question, 1 answers_received+answer, 2 new, 4 decision_made -> Needs You
//   3 research_in_progress, 5 questions_sent/report_sent/answers_received(await) -> Working
//   6 unresponsive/lost/paused/cleared -> Cold
export function getDocketTriageBucket(
  docket: DashboardDisplayDocket,
  latestActivity: LatestActivity | null = getLatestActivity(docket),
): DocketTriageBucket {
  const priority = getDocketUrgencyPriority({ docket, latestActivity });

  if (priority === 6) {
    return "cold";
  }

  if (priority === 3 || priority === 5) {
    return "working";
  }

  return "needs_you";
}

export type DocketTemperature = "hot" | "warm" | "cold";

export type DocketTemperatureInput = {
  customer_id?: string | null;
  marcus_questions?: Array<Pick<DashboardMarcusQuestionItem, "answer_text" | "answered_at">> | null;
  customer_questions?: Array<Pick<DashboardCustomerQuestionItem, "question_text">> | null;
};

// Buy-signal temperature, derived entirely from data the dashboard already loads.
//   Hot  = claimed a My Garage account (customer_id set)
//   Warm = no account but has ever answered a question or asked one
//   Cold = zero customer activity
export function getDocketTemperature(docket: DocketTemperatureInput): DocketTemperature {
  if (docket.customer_id) {
    return "hot";
  }

  if (hasCustomerEngagement(docket)) {
    return "warm";
  }

  return "cold";
}

export type DocketGroupKeyInput = {
  customer_id?: string | null;
  customer_email?: string | null;
};

// One person, one group. Prefer the authenticated customer_id; fall back to the
// normalized (trim + lowercase) email. A docket with neither is never grouped.
export function getDocketGroupKey(docket: DocketGroupKeyInput): string | null {
  if (docket.customer_id) {
    return `id:${docket.customer_id}`;
  }

  const email = docket.customer_email?.trim().toLowerCase();
  if (email) {
    return `email:${email}`;
  }

  return null;
}

export type DocketGroup<TDocket> = {
  key: string;
  dockets: TDocket[];
};

// Group an ALREADY-ORDERED docket list by grouping key, preserving
// first-appearance order: each group lands at the position of its first-seen
// (most urgent / pinned-first) member, and members keep the input order. Callers
// pass the filtered + urgency-sorted + pinned-first list so group placement and
// within-group order follow the existing dashboard ordering for free. Dockets
// with no grouping key become singleton groups keyed by id.
export function groupDocketsForDisplay<TDocket extends DocketGroupKeyInput & { id: string }>(
  dockets: TDocket[],
): DocketGroup<TDocket>[] {
  const groups: DocketGroup<TDocket>[] = [];
  const indexByKey = new Map<string, number>();

  for (const docket of dockets) {
    const groupKey = getDocketGroupKey(docket);

    if (groupKey === null) {
      groups.push({ key: `single:${docket.id}`, dockets: [docket] });
      continue;
    }

    const existing = indexByKey.get(groupKey);
    if (existing === undefined) {
      indexByKey.set(groupKey, groups.length);
      groups.push({ key: groupKey, dockets: [docket] });
    } else {
      groups[existing].dockets.push(docket);
    }
  }

  return groups;
}

// Any customer-initiated engagement ever: a customer answer to a marcus question,
// or a customer-submitted question. Same signal that makes a docket "warm".
export function hasCustomerEngagement(docket: DocketTemperatureInput): boolean {
  const hasCustomerAnswer = (docket.marcus_questions ?? []).some(
    (question) => Boolean(question.answer_text?.trim()) && Boolean(question.answered_at),
  );
  const hasCustomerQuestion = (docket.customer_questions ?? []).some(
    (question) => Boolean(question.question_text?.trim()),
  );
  return hasCustomerAnswer || hasCustomerQuestion;
}

export type WorkingLeadInput = DocketTemperatureInput & {
  lead_source?: string | null;
  is_flagged?: boolean | null;
  status?: string | null;
};

// WORKING LEAD (the sales funnel) vs QUOTE POOL (the nurture audience). A docket is
// a working lead if the customer has a My Garage account, came via Find My JDM, has
// ever engaged, is pinned, or has moved past status "new" (an agent already worked
// it). Everything else — quote-origin/legacy, status new, no account, no engagement,
// unpinned — is the quote pool. Promotion is automatic: the instant a pool docket
// gains any of these signals it is a working lead on the next computation.
export function isWorkingLead(docket: WorkingLeadInput): boolean {
  if (docket.customer_id) {
    return true;
  }
  if (docket.lead_source === "find_my_jdm") {
    return true;
  }
  // Someone who talked to Rush and asked to be handed to Adam is at least as
  // warm as a form fill — it belongs in the funnel, not the nurture pool.
  if (docket.lead_source === "rush_whatsapp") {
    return true;
  }
  if (docket.is_flagged) {
    return true;
  }
  if ((docket.status ?? "new") !== "new") {
    return true;
  }
  return hasCustomerEngagement(docket);
}
