"use client";

import { useState } from "react";
import { StatusPill } from "@/app/account/_components/garage-ui";
import {
  PRICE_CENTS,
  formatCents,
  formatDate,
  searchSummary,
  searchTitle,
  type PremiumSearch,
} from "./premium";
import {
  bodyText,
  card,
  primaryButton,
  quietButton,
  secondaryButton,
} from "./styles";

const price = formatCents(PRICE_CENTS);

function describe(search: PremiumSearch): {
  pill: string;
  tone: "accent" | "muted" | "good";
  detail: string;
} {
  const end = formatDate(search.period_end);
  const next = formatDate(search.next_run_at);

  if (search.status === "ended")
    return {
      pill: "Ended",
      tone: "muted",
      detail: end ? `Ended ${end}` : "No longer running",
    };
  if (search.status === "paused") {
    return {
      pill: "Paused",
      tone: "muted",
      detail:
        "No searches or charges while paused. Adjust it or resume when you're ready.",
    };
  }
  if (search.status === "pending") {
    return {
      pill: "Not started",
      tone: "accent",
      detail: "Add a payment method to start this search.",
    };
  }

  const dates = [
    next && `Next search ${next}`,
    end && `${search.cancel_at_end ? "Ends" : "Renews"} ${end}`,
  ]
    .filter(Boolean)
    .join(" · ");
  if (search.status === "attention") {
    return {
      pill: "Payment attention",
      tone: "accent",
      detail:
        dates || "Update your payment method to keep this search on track.",
    };
  }
  if (search.cancel_at_end)
    return { pill: "Cancellation scheduled", tone: "muted", detail: dates };
  return {
    pill: "Active",
    tone: "good",
    detail: dates || "Your next search is being scheduled.",
  };
}

function PaymentPanel({
  search,
  billingEnabled,
  busy,
  opening,
  onSetup,
}: {
  search: PremiumSearch;
  billingEnabled: boolean;
  busy: boolean;
  opening: boolean;
  onSetup: () => void;
}) {
  const [consent, setConsent] = useState(false);

  if (search.criteria.notes?.trim())
    return (
      <p className={bodyText}>
        Please confirm your notes with us and move requirements into the search
        fields before setting up payment. Your draft is saved.
      </p>
    );
  if (!billingEnabled) {
    return (
      <p className={bodyText}>
        Payment setup isn&apos;t open yet.
        {search.status === "pending" &&
          " Your search is saved and you won't be charged."}
      </p>
    );
  }

  return (
    <>
      <p className="text-[15px] font-black text-white">
        {price} per month, only when we find a match
      </p>
      <ul className={`${bodyText} mt-3 list-disc space-y-1.5 pl-4`}>
        <li>
          Nothing is charged today. Each search is billed at the end of its
          month, plus applicable tax.
        </li>
        <li>
          You pay once per month, however many matches we send. No qualifying
          match means no charge.
        </li>
        <li>
          Close matches count: up to two years outside your range, 10% over your
          preferred mileage, or another colour. We always show the differences.
        </li>
        <li>
          Two months in a row without a match pauses the search automatically.
          Your credit stays.
        </li>
        <li>
          Cancel anytime. The search runs to the end of its month, and a final
          fee applies only if we find a match.
        </li>
      </ul>
      <label className="mt-4 flex min-h-11 cursor-pointer items-start gap-3 text-[13px] leading-relaxed text-white/80">
        <input
          type="checkbox"
          checked={consent}
          onChange={(event) => setConsent(event.target.checked)}
          className="mt-0.5 h-5 w-5 shrink-0 accent-[#E55125]"
        />
        I agree to these terms and allow JDM Rush Imports to save my payment
        method and charge it for this search when a fee is due.
      </label>
      <button
        type="button"
        disabled={!consent || busy}
        onClick={onSetup}
        className={`${primaryButton} mt-4 w-full sm:w-auto`}
      >
        {opening ? "Opening Stripe…" : "Continue to Stripe"}
      </button>
    </>
  );
}

export function SearchCard({
  search,
  billingEnabled,
  creditCents,
  busy,
  onEdit,
  onCancel,
  onResume,
  onSetup,
}: {
  search: PremiumSearch;
  billingEnabled: boolean;
  creditCents: number;
  busy: string | null;
  onEdit: () => void;
  onCancel: () => Promise<boolean>;
  onResume: () => void;
  onSetup: () => void;
}) {
  const [panel, setPanel] = useState<"payment" | "cancel" | null>(
    search.status === "pending" ? "payment" : null,
  );
  const { pill, tone, detail } = describe(search);
  const locked = busy !== null;
  const end = formatDate(search.period_end);
  const title = searchTitle(search.criteria);
  const ended = search.status === "ended";
  const canCancel = !ended && !search.cancel_at_end;
  const canResume =
    search.status === "paused" || (search.cancel_at_end && !ended);
  const hasPayment = search.status !== "paused" && !ended;
  const billed = search.status === "active" || search.status === "attention";

  const toggle = (next: "payment" | "cancel") =>
    setPanel((current) => (current === next ? null : next));

  return (
    <article className={card} aria-label={title}>
      <div className="p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-3">
          <h3 className="min-w-0 break-words text-[18px] font-black leading-tight text-white">
            {title}
          </h3>
          <StatusPill tone={tone}>{pill}</StatusPill>
        </div>
        <p className={`${bodyText} mt-2 break-words`}>
          {searchSummary(search.criteria)}
        </p>
        <p className="mt-3 text-[13px] font-bold leading-relaxed text-white/80">
          {detail}
        </p>
        {billed && (
          <p className={`${bodyText} mt-1`}>
            Up to {price} this month, only if we find a match
          </p>
        )}

        {!ended && (
          <div className="mt-3 flex flex-wrap items-center gap-x-5">
            {canResume && (
              <button
                type="button"
                disabled={locked}
                onClick={onResume}
                className={`${secondaryButton} my-2`}
              >
                {busy === `resume:${search.id}`
                  ? "Saving…"
                  : search.status === "paused"
                    ? "Resume search"
                    : "Keep this search"}
              </button>
            )}
            <button
              type="button"
              disabled={locked}
              onClick={onEdit}
              className={quietButton}
            >
              Edit
            </button>
            {hasPayment && (
              <button
                type="button"
                aria-expanded={panel === "payment"}
                onClick={() => toggle("payment")}
                className={quietButton}
              >
                {search.status === "pending"
                  ? "Set up payment"
                  : "Payment method"}
              </button>
            )}
            {canCancel && (
              <button
                type="button"
                aria-expanded={panel === "cancel"}
                onClick={() => toggle("cancel")}
                className={quietButton}
              >
                Cancel
              </button>
            )}
          </div>
        )}
      </div>

      {panel === "payment" && hasPayment && (
        <div className="border-t border-white/[0.08] p-5 sm:p-6">
          <PaymentPanel
            search={search}
            billingEnabled={billingEnabled}
            busy={locked}
            opening={busy === `setup:${search.id}`}
            onSetup={onSetup}
          />
        </div>
      )}

      {panel === "cancel" && canCancel && (
        <div className="border-t border-white/[0.08] p-5 sm:p-6">
          <p className="text-[15px] font-black text-white">
            Cancel this search?
          </p>
          <p className={`${bodyText} mt-2`}>
            {billed
              ? `It keeps running until ${end ?? "the end of its current month"}, then stops and won't renew. A final ${price} fee, plus applicable tax, applies only if we find a match before then.`
              : "It isn't running right now, so cancelling adds no new fee."}
          </p>
          {creditCents > 0 && (
            <p className={`${bodyText} mt-2`}>
              You have {formatCents(creditCents)} in credit. Unused credit
              expires when your last Premium search ends by choice. An automatic
              pause preserves it.
            </p>
          )}
          <div className="mt-4 flex flex-col gap-3 sm:flex-row">
            <button
              type="button"
              disabled={locked}
              onClick={async () => {
                if (await onCancel()) setPanel(null);
              }}
              className={primaryButton}
            >
              {busy === `cancel:${search.id}` ? "Cancelling…" : "Cancel search"}
            </button>
            <button
              type="button"
              disabled={locked}
              onClick={() => setPanel(null)}
              className={secondaryButton}
            >
              Keep it
            </button>
          </div>
        </div>
      )}
    </article>
  );
}
