"use client";

import { briefSummary, guidance, readinessOf } from "@/lib/dockets/qualification";

import Link from "next/link";
import { use, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";

import CustomerCommunicationTimeline, {
  type TimelineCustomerQuestion,
  type TimelineMarcusQuestion,
} from "@/components/CustomerCommunicationTimeline";
import VehicleRequestEditor from "@/components/VehicleRequestEditor";
import { createBrowserSupabaseClient } from "@/lib/supabase/client";
import { InvoiceLedger } from "./InvoiceLedger";
import { ShipmentPanel } from "./ShipmentPanel";
import { resolveChosenPath } from "@/lib/agreements/templates";

type Docket = {
  id: string;
  status: string | null;
  chosen_path: string | null;
  selected_path: string | null;
  agreement_sent_at?: string | null;
  agreement_signed?: boolean | null;
  deposit_paid?: boolean | null;
  customer_first_name: string | null;
  customer_last_name: string | null;
  customer_email: string | null;
  customer_phone: string | null;
  lead_source_detail: Record<string, unknown> | null;
  vehicle_year: string | null;
  vehicle_make: string | null;
  vehicle_model: string | null;
  vehicle_description: string | null;
  budget_bracket: string | null;
  destination_city: string | null;
  destination_province: string | null;
  timeline: string | null;
  additional_notes: string | null;
  is_flagged?: boolean | null;
  is_archived?: boolean | null;
  archived_at?: string | null;
};

type SmsLogItem = {
  id: string;
  sms_type: string | null;
  status: string | null;
  to_last4: string | null;
  error_code: string | null;
  error_message: string | null;
  created_at: string | null;
};

type CustomerAnswer = {
  id: string;
  question_text: string;
  answer_text: string | null;
  answered_at: string | null;
};

type SentQuestion = {
  id: string;
  question_text: string;
  created_at: string;
};

type CustomerSubmittedQuestion = {
  id: string;
  question_text: string;
  created_at: string | null;
  read_at: string | null;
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
async function getUserRole(userId: string, supabase: ReturnType<typeof createBrowserSupabaseClient>) {
  const byId = await supabase
    .from("profiles")
    .select("role")
    .eq("id", userId)
    .maybeSingle();

  if (byId.data?.role) {
    return byId.data.role as string;
  }

  const byUserId = await supabase
    .from("profiles")
    .select("role")
    .eq("user_id", userId)
    .maybeSingle();

  if (byUserId.data?.role) {
    return byUserId.data.role as string;
  }

  return null;
}

function formatStatus(status: string | null | undefined) {
  const normalized = status ?? "new";
  return STATUS_LABELS[normalized] ?? normalized;
}

function formatChosenPath(path: string | null | undefined) {
  if (path === "private_dealer") {
    return "Private Dealer";
  }

  if (path === "auction") {
    return "Auction";
  }

  return path ? path.replace(/_/g, " ") : "Path not specified";
}

export default function AgentDocketDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  const router = useRouter();
  const supabase = useMemo(() => createBrowserSupabaseClient(), []);

  const [loading, setLoading] = useState(true);
  const [docket, setDocket] = useState<Docket | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [customerAnswers, setCustomerAnswers] = useState<CustomerAnswer[]>([]);
  const [sentQuestions, setSentQuestions] = useState<SentQuestion[]>([]);
  const [customerSubmittedQuestions, setCustomerSubmittedQuestions] = useState<CustomerSubmittedQuestion[]>([]);
  const [smsLog, setSmsLog] = useState<SmsLogItem[]>([]);
  const [isCustomerCommunicationExpanded, setIsCustomerCommunicationExpanded] = useState(true);

  const [sendingAgreement, setSendingAgreement] = useState(false);
  const [agreementConfirmation, setAgreementConfirmation] = useState<string | null>(null);
  const [archiveBusy, setArchiveBusy] = useState(false);
  const [pinBusy, setPinBusy] = useState(false);
  const [depositBusy, setDepositBusy] = useState(false);
  const [deliveryBusy, setDeliveryBusy] = useState(false);
  const [closeOutError, setCloseOutError] = useState<string | null>(null);

  const currentStatus = docket?.status ?? "new";
  const chosenPath = resolveChosenPath({ chosen_path: docket?.chosen_path, selected_path: docket?.selected_path });
  const agreementSentAt = docket?.agreement_sent_at ?? null;
  const agreementSigned = Boolean(docket?.agreement_signed);
  const canSendAgreement = Boolean(docket && chosenPath && !agreementSigned);
  const depositPaid = Boolean(docket?.deposit_paid);
  const showCloseOut =
    currentStatus === "decision_made" || currentStatus === "sold_in_delivery" || currentStatus === "cleared";
  const bothGatesGreen = agreementSigned && depositPaid;
  const inDelivery = currentStatus === "sold_in_delivery";
  const isCleared = currentStatus === "cleared";
  const canMoveToDelivery = currentStatus === "decision_made" && bothGatesGreen;
  const unreadCustomerQuestionsCount = customerSubmittedQuestions.filter((question) => question.read_at === null).length;
  const timelineMarcusQuestions = useMemo<TimelineMarcusQuestion[]>(() => {
    const answersById = new Map(customerAnswers.map((answer) => [answer.id, answer]));

    return sentQuestions.map((question) => {
      const answer = answersById.get(question.id);

      return {
        ...question,
        answer_text: answer?.answer_text ?? null,
        answered_at: answer?.answered_at ?? null,
      };
    });
  }, [customerAnswers, sentQuestions]);
  useEffect(() => {
    async function loadDocket() {
      const { data: userResponse } = await supabase.auth.getUser();
      const user = userResponse.user;

      if (!user) {
        router.replace("/agent/login");
        return;
      }

      const role = await getUserRole(user.id, supabase);

      if (role !== "agent" && role !== "admin") {
        await supabase.auth.signOut();
        router.replace("/agent/login");
        return;
      }

      const { data, error: docketError } = await supabase
        .from("dockets")
        .select(
          "id, status, chosen_path, selected_path, agreement_sent_at, agreement_signed, deposit_paid, customer_first_name, customer_last_name, customer_email, customer_phone, lead_source_detail, vehicle_year, vehicle_make, vehicle_model, vehicle_description, budget_bracket, destination_city, destination_province, timeline, additional_notes, is_flagged, is_archived, archived_at"
        )
        .eq("id", id)
        .maybeSingle();

      if (docketError || !data) {
        setError(docketError?.message ?? "Docket not found.");
        setLoading(false);
        return;
      }

      const loadedDocket = data as Docket;
      setDocket(loadedDocket);

      const [
        { data: sentQuestionsData, error: sentQuestionsError },
        { data: answersData, error: answersError },
        { data: customerQuestionsData, error: customerQuestionsError },
      ] =
        await Promise.all([
          supabase
            .from("marcus_questions")
            .select("id, question_text, created_at")
            .eq("docket_id", id)
            .order("created_at", { ascending: true }),
          supabase
            .from("marcus_questions")
            .select("id, question_text, answer_text, answered_at")
            .eq("docket_id", id)
            .not("answered_at", "is", null)
            .order("answered_at", { ascending: true }),
          supabase
            .from("customer_questions")
            .select("id, question_text, answer_text, created_at, read_at")
            .eq("docket_id", id)
            .order("created_at", { ascending: true }),
        ]);

      if (sentQuestionsError) {
        setError(sentQuestionsError.message);
        setLoading(false);
        return;
      }

      if (answersError) {
        setError(answersError.message);
        setLoading(false);
        return;
      }

      if (customerQuestionsError) {
        setError(customerQuestionsError.message);
        setLoading(false);
        return;
      }

      setSentQuestions((sentQuestionsData ?? []) as SentQuestion[]);
      setCustomerAnswers((answersData ?? []) as CustomerAnswer[]);
      setCustomerSubmittedQuestions((customerQuestionsData ?? []) as CustomerSubmittedQuestion[]);
      // SMS telemetry — FAIL-OPEN: skip silently if sms_log is absent (017 unrun).
      const { data: smsData, error: smsError } = await supabase
        .from("sms_log")
        .select("id, sms_type, status, to_last4, error_code, error_message, created_at")
        .eq("docket_id", id)
        .order("created_at", { ascending: false });
      if (!smsError) {
        setSmsLog((smsData ?? []) as SmsLogItem[]);
      }
      const unreadQuestions = (customerQuestionsData ?? []).filter((question) => question.read_at === null);
      if (unreadQuestions.length > 0) {
        await supabase
          .from("customer_questions")
          .update({ read_at: new Date().toISOString() })
          .eq("docket_id", id)
          .is("read_at", null);
      }

      setLoading(false);
    }

    void loadDocket();
  }, [id, router, supabase]);

  async function sendAgreement() {
    if (!docket || !canSendAgreement || sendingAgreement) {
      return;
    }

    setSendingAgreement(true);
    setAgreementConfirmation(null);
    setError(null);

    const response = await fetch("/api/agent/send-agreement", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ docketId: docket.id }),
    });
    const result = (await response.json()) as { success?: boolean; error?: string; agreementSentAt?: string };

    if (!response.ok || !result.success) {
      setError(result.error ?? "Failed to send agreement.");
      setSendingAgreement(false);
      return;
    }

    setDocket((prev) => (prev ? { ...prev, agreement_sent_at: result.agreementSentAt ?? new Date().toISOString() } : prev));
    setAgreementConfirmation("Agreement sent to customer.");
    setSendingAgreement(false);
  }

  async function patchDocketField(body: Record<string, unknown>) {
    const response = await fetch(`/api/agent/docket/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const result = (await response.json()) as { success?: boolean; error?: string };
    if (!response.ok || !result.success) {
      throw new Error(result.error ?? "Update failed.");
    }
  }

  async function handleToggleArchive() {
    if (!docket) {
      return;
    }
    const archiving = !docket.is_archived;
    if (archiving) {
      const confirmed = window.confirm(
        "Archive this docket? It will be hidden from the main dashboard. You can find it anytime under Show Archived.",
      );
      if (!confirmed) {
        return;
      }
    }
    setArchiveBusy(true);
    setError(null);
    try {
      await patchDocketField({ is_archived: archiving });
      if (archiving) {
        router.push("/agent/dashboard");
        return;
      }
      setDocket((previous) => (previous ? { ...previous, is_archived: false, archived_at: null } : previous));
    } catch (archiveError) {
      setError(archiveError instanceof Error ? archiveError.message : "Failed to update archive state.");
    } finally {
      setArchiveBusy(false);
    }
  }

  async function handleTogglePin() {
    if (!docket) {
      return;
    }
    const nextPinned = !docket.is_flagged;
    setPinBusy(true);
    setError(null);
    setDocket((previous) => (previous ? { ...previous, is_flagged: nextPinned } : previous));
    try {
      await patchDocketField({ is_flagged: nextPinned });
    } catch (pinError) {
      setDocket((previous) => (previous ? { ...previous, is_flagged: !nextPinned } : previous));
      setError(pinError instanceof Error ? pinError.message : "Failed to update pin.");
    } finally {
      setPinBusy(false);
    }
  }

  async function handleToggleDepositPaid() {
    if (!docket) {
      return;
    }
    const next = !Boolean(docket.deposit_paid);
    setDepositBusy(true);
    setCloseOutError(null);
    try {
      await patchDocketField({ deposit_paid: next });
      setDocket((previous) => (previous ? { ...previous, deposit_paid: next } : previous));
    } catch (depositError) {
      setCloseOutError(depositError instanceof Error ? depositError.message : "Failed to update deposit status.");
    } finally {
      setDepositBusy(false);
    }
  }

  async function handleMoveToDelivery() {
    if (!docket) {
      return;
    }
    setDeliveryBusy(true);
    setCloseOutError(null);
    try {
      const response = await fetch("/api/agent/move-to-delivery", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ docketId: id }),
      });
      const result = (await response.json()) as { success?: boolean; error?: string };
      if (!response.ok || !result.success) {
        throw new Error(result.error ?? "Failed to move to delivery.");
      }
      setDocket((previous) => (previous ? { ...previous, status: "sold_in_delivery" } : previous));
    } catch (deliveryError) {
      setCloseOutError(deliveryError instanceof Error ? deliveryError.message : "Failed to move to delivery.");
    } finally {
      setDeliveryBusy(false);
    }
  }

  return (
    <main className="min-h-screen bg-[#0d0d0d] px-6 py-8 text-white">
      <div className="mx-auto max-w-5xl space-y-8">
        <header className="border-b border-white/10 pb-5">
          <img
            src="https://scfezjqjbzqbtfsveedl.supabase.co/storage/v1/object/public/docket-files/Assets/JDMRUSH_Imports_RGB_Colour-white_png.png"
            alt="JDM Rush Imports"
            style={{ height: "36px", display: "block", marginBottom: "4px" }}
          />
          <h1 className="mt-2 text-3xl font-semibold">Docket Details</h1>
        </header>

        {loading ? <p className="text-white/75">Loading docket...</p> : null}
        {error ? <p className="whitespace-pre-line text-red-400">{error}</p> : null}
        {!loading && docket ? (
          <>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <Link
                className="inline-flex items-center rounded-md border border-white/15 bg-white/5 px-3 py-1.5 text-sm text-white/80 transition hover:bg-white/10 hover:text-white"
                href="/agent/dashboard"
              >
                ← Back to Dockets
              </Link>
              <div className="flex items-center gap-2">
                <button
                  aria-pressed={Boolean(docket.is_flagged)}
                  className={`inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-sm font-medium transition disabled:opacity-50 ${
                    docket.is_flagged
                      ? "border-[#E55125] bg-[#E55125]/15 text-[#E55125]"
                      : "border-white/15 bg-white/5 text-white/80 hover:bg-white/10 hover:text-white"
                  }`}
                  disabled={pinBusy}
                  onClick={handleTogglePin}
                  type="button"
                >
                  <span aria-hidden="true">{docket.is_flagged ? "★" : "☆"}</span>
                  {docket.is_flagged ? "Pinned" : "Pin"}
                </button>
                <button
                  className="inline-flex items-center rounded-md border border-white/15 bg-white/5 px-3 py-1.5 text-sm font-medium text-white/80 transition hover:bg-white/10 hover:text-white disabled:opacity-50"
                  disabled={archiveBusy}
                  onClick={handleToggleArchive}
                  type="button"
                >
                  {archiveBusy ? "Working…" : docket.is_archived ? "Unarchive" : "Archive"}
                </button>
              </div>
            </div>

            <section className="rounded-xl border border-white/12 bg-[#171717] p-5">
              <h2 className="mb-4 text-xl font-semibold">Sales Lead Information</h2>
              <div className="grid gap-2 text-sm text-white/85 sm:grid-cols-2">
                <VehicleRequestEditor
                  docketId={docket.id}
                  value={docket.vehicle_description}
                  onSaved={(vehicleDescription) =>
                    setDocket((previous) =>
                      previous ? { ...previous, vehicle_description: vehicleDescription } : previous
                    )
                  }
                />
                <p>
                  <span className="text-white">Name:</span> {docket.customer_first_name || ""} {docket.customer_last_name || ""}
                </p>
                <p>
                  <span className="text-white">Email:</span> {docket.customer_email || "N/A"}
                </p>
                <p>
                  <span className="text-white">Phone:</span> {docket.customer_phone || "N/A"}
                </p>
                <p>
                  <span className="text-white">Year:</span>{" "}
                  {[docket.vehicle_year, docket.vehicle_make, docket.vehicle_model].filter(Boolean).join(" ") || "N/A"}
                </p>
                <p>
                  <span className="text-white">Budget:</span> {docket.budget_bracket || "N/A"}
                </p>
                <p>
                  <span className="text-white">Destination:</span>{" "}
                  {[docket.destination_city, docket.destination_province].filter(Boolean).join(", ") || "N/A"}
                </p>
                <p>
                  <span className="text-white">Timeline:</span> {docket.timeline || "N/A"}
                </p>
                {readinessOf(docket) && (
                  <div className="break-words text-sm text-white/85">
                    <p className="font-semibold text-[#f47a55]">{briefSummary(docket)}</p>
                    <p>{guidance[readinessOf(docket)!]}</p>
                    <p>Permission covers this request only.</p>
                  </div>
                )}
                <p>
                  <span className="text-white">Current Status:</span> {formatStatus(docket.status)}
                </p>
                <p className="sm:col-span-2">
                  <span className="text-white">Additional Notes:</span> {docket.additional_notes || "N/A"}
                </p>
              </div>
            </section>

            <section className="rounded-xl border border-white/12 border-l-4 border-l-[#E55125] bg-[#171717] p-5">
              <button
                aria-expanded={isCustomerCommunicationExpanded}
                className="flex w-full items-center justify-between text-left"
                onClick={() => setIsCustomerCommunicationExpanded((prev) => !prev)}
                type="button"
              >
                <h2 className="text-xl font-semibold">
                  Customer Communication
                  {unreadCustomerQuestionsCount > 0 ? (
                    <span className="ml-2 inline-flex items-center rounded-full bg-[#E55125]/20 px-2 py-0.5 text-xs font-medium text-[#E55125]">
                      {unreadCustomerQuestionsCount}
                    </span>
                  ) : null}
                </h2>
                <span
                  aria-hidden="true"
                  className={`text-xl text-[#E55125] transition-transform ${isCustomerCommunicationExpanded ? "rotate-180" : ""}`}
                >
                  v
                </span>
              </button>

              {isCustomerCommunicationExpanded ? (
                <div className="mt-5 space-y-6">
                  <div className="rounded-lg border border-white/10 bg-black/20 p-4">
                    <CustomerCommunicationTimeline
                      customerQuestions={customerSubmittedQuestions as TimelineCustomerQuestion[]}
                      marcusQuestions={timelineMarcusQuestions}
                      readOnly
                    />

                  </div>
                </div>
              ) : null}
            </section>

            {smsLog.length > 0 ? (
              <section className="rounded-xl border border-white/12 bg-[#171717] p-5">
                <h2 className="text-lg font-semibold">SMS Notifications</h2>
                <p className="mt-1 text-sm text-white/60">Twilio send + delivery status. Failed sends are flagged.</p>
                <div className="mt-4 space-y-2">
                  {smsLog.map((sms) => {
                    const failed =
                      sms.status === "failed" || sms.status === "undelivered" || sms.status === "send_error";
                    return (
                      <div
                        className={`flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3 text-sm ${
                          failed ? "border-red-500/40 bg-red-500/10" : "border-white/10 bg-black/20"
                        }`}
                        key={sms.id}
                      >
                        <div className="min-w-0">
                          <p className={`font-medium ${failed ? "text-red-300" : "text-white/85"}`}>
                            {failed ? "📱 SMS FAILED" : "📱 SMS sent"}
                            <span className="ml-2 text-xs font-normal text-white/50">
                              {sms.sms_type ?? "sms"}
                              {sms.to_last4 ? ` · ••••${sms.to_last4}` : ""}
                              {` · ${sms.status ?? "sent"}`}
                            </span>
                          </p>
                          {failed && (sms.error_code || sms.error_message) ? (
                            <p className="mt-0.5 text-xs text-red-300/80">
                              {sms.error_code ? `[${sms.error_code}] ` : ""}
                              {sms.error_message ?? ""}
                            </p>
                          ) : null}
                        </div>
                        {sms.created_at ? (
                          <span className="shrink-0 text-xs text-white/40">
                            {new Date(sms.created_at).toLocaleString("en-CA", { dateStyle: "medium", timeStyle: "short" })}
                          </span>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              </section>
            ) : null}

            {currentStatus === "decision_made" ? (
              <section className="rounded-xl border border-white/12 border-l-4 border-l-[#22c55e] bg-[#22c55e]/10 p-5">
                <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
                  <div>
                    <p className="text-sm font-medium text-white">
                      Customer has approved - {formatChosenPath(chosenPath)}. {agreementSigned ? "Agreement signed." : agreementSentAt ? "Agreement sent; awaiting signature." : "Send the purchase agreement when ready."}
                    </p>
                    {agreementConfirmation ? <p className="mt-2 text-sm text-emerald-300">{agreementConfirmation}</p> : null}
                  </div>
                  <button
                    className="inline-flex rounded-lg bg-[#E55125] px-4 py-2 text-sm font-bold text-white transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-60"
                    disabled={!canSendAgreement || sendingAgreement}
                    onClick={sendAgreement}
                    type="button"
                  >
                    {sendingAgreement ? "Sending..." : agreementSentAt ? "Resend Agreement" : "Send Agreement"}
                  </button>
                </div>
              </section>
            ) : null}

            {showCloseOut ? (
              <section className="rounded-xl border border-white/12 bg-[#171717] p-5">
                <h2 className="text-xl font-semibold">Purchase Close-Out</h2>
                <p className="mt-1 text-sm text-white/60">Both must be confirmed before this deal can move to delivery.</p>
                <div className="mt-4 grid gap-3 sm:grid-cols-2">
                  <div
                    className={`flex items-center justify-between rounded-lg border p-4 ${
                      agreementSigned ? "border-[#22c55e]/40 bg-[#22c55e]/10" : "border-white/10 bg-black/20"
                    }`}
                  >
                    <div>
                      <p className="text-sm font-medium text-white">Agreement signed</p>
                      <p className="mt-0.5 text-xs text-white/55">
                        {agreementSigned
                          ? "Signed by the customer."
                          : agreementSentAt
                            ? "Sent; awaiting signature."
                            : "Not sent yet."}
                      </p>
                    </div>
                    <span className={`text-sm font-semibold ${agreementSigned ? "text-[#4ade80]" : "text-white/40"}`}>
                      {agreementSigned ? "✓ Done" : "Pending"}
                    </span>
                  </div>
                  <div
                    className={`flex items-center justify-between rounded-lg border p-4 ${
                      depositPaid ? "border-[#22c55e]/40 bg-[#22c55e]/10" : "border-white/10 bg-black/20"
                    }`}
                  >
                    <div>
                      <p className="text-sm font-medium text-white">Deposit paid</p>
                      <p className="mt-0.5 text-xs text-white/55">
                        {depositPaid ? "Payment confirmed." : "Mark once accounting confirms the deposit."}
                      </p>
                    </div>
                    <span className={`text-sm font-semibold ${depositPaid ? "text-[#4ade80]" : "text-white/40"}`}>
                      {depositPaid ? "✓ Done" : "Pending"}
                    </span>
                  </div>
                </div>
                <div className="mt-4 flex flex-wrap items-center gap-3">
                  {currentStatus === "decision_made" ? (
                    <button
                      className="inline-flex rounded-lg border border-white/15 px-4 py-2 text-sm font-medium text-white/80 transition hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-60"
                      disabled={depositBusy}
                      onClick={handleToggleDepositPaid}
                      type="button"
                    >
                      {depositBusy ? "Saving..." : depositPaid ? "Unmark Deposit Paid" : "Mark Deposit Paid"}
                    </button>
                  ) : null}
                  {inDelivery ? (
                    <span className="inline-flex items-center gap-2 rounded-lg border border-[#38bdf8]/40 bg-[#38bdf8]/10 px-4 py-2 text-sm font-semibold text-[#7dd3fc]">
                      🚚 In delivery
                    </span>
                  ) : isCleared ? (
                    <span className="inline-flex items-center gap-2 rounded-lg border border-[#22c55e]/40 bg-[#22c55e]/10 px-4 py-2 text-sm font-semibold text-[#4ade80]">
                      ✅ Purchase complete
                    </span>
                  ) : canMoveToDelivery ? (
                    <button
                      className="inline-flex rounded-lg bg-[#E55125] px-4 py-2 text-sm font-bold text-white transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-60"
                      disabled={deliveryBusy}
                      onClick={handleMoveToDelivery}
                      type="button"
                    >
                      {deliveryBusy ? "Moving..." : "Move to Delivery →"}
                    </button>
                  ) : (
                    <span className="text-xs text-white/45">Move to Delivery unlocks once both are green.</span>
                  )}
                </div>
                {closeOutError ? <p className="mt-3 text-sm text-red-300">{closeOutError}</p> : null}
              </section>
            ) : null}

            {showCloseOut ? (
              <InvoiceLedger
                docketId={id}
                onDepositSynced={() => setDocket((previous) => (previous ? { ...previous, deposit_paid: true } : previous))}
              />
            ) : null}

            {inDelivery ? <ShipmentPanel docketId={id} /> : null}

          </>
        ) : null}
      </div>
    </main>
  );
}
