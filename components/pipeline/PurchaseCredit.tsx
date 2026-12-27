"use client";

import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import type { FormEvent } from "react";
import type { Order, Role } from "@/lib/pipeline/types";
import { Icon } from "./Icons";

const ENDPOINT = "/api/premium/billing/order";
const TIMEOUT = 30_000;
const MAX_CENTS = 2147483647;
const FEE_INVOICES_ENABLED =
  process.env.NEXT_PUBLIC_PREMIUM_FEE_INVOICES_ENABLED === "true";

interface Credit {
  creditCents: number;
  securedCents: number;
  appliedCents: number;
  review: boolean;
}

const cad = new Intl.NumberFormat("en-CA", {
  style: "currency",
  currency: "CAD",
});
const money = (cents: number) => cad.format(cents / 100);

/** Requests on their way, so the same order is never read twice at once. */
const reads = new Map<string, Promise<Credit | null>>();

/** Null means there is nothing to show, such as a customer without Premium. */
function readCredit(docketId: string): Promise<Credit | null> {
  const current = reads.get(docketId);
  if (current) return current;
  const next = (async () => {
    const response = await fetch(
      `${ENDPOINT}?docketId=${encodeURIComponent(docketId)}`,
      { cache: "no-store", signal: AbortSignal.timeout(TIMEOUT) },
    );
    if (response.status === 404) return null;
    if (!response.ok) throw new Error("Credit unavailable");
    const body = await response.json();
    const { creditCents, securedCents, appliedCents } = body;
    if (![creditCents, securedCents, appliedCents].every(Number.isSafeInteger))
      throw new Error("Credit unavailable");
    return {
      creditCents,
      securedCents,
      appliedCents: Math.abs(appliedCents),
      review: Boolean(body.review),
    };
  })().finally(() => reads.delete(docketId));
  reads.set(docketId, next);
  return next;
}

/**
 * Invoice requests per docket. Held in module memory, so closing and reopening
 * the drawer cannot repeat a request that was sent or may have been stored.
 */
type Attempt = "sending" | "issued" | "unknown";
const attempts = new Map<string, Attempt>();
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function setAttempt(docketId: string, attempt: Attempt | null) {
  if (attempt) attempts.set(docketId, attempt);
  else attempts.delete(docketId);
  listeners.forEach((listener) => listener());
}

/** Resolves to an empty string, or the reason the server refused the invoice. */
async function issueInvoice(
  docketId: string,
  exportFeeCents: number,
): Promise<string> {
  if (attempts.has(docketId)) return "";
  setAttempt(docketId, "sending");
  try {
    const response = await fetch(ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ docketId, exportFeeCents }),
      cache: "no-store",
      signal: AbortSignal.timeout(TIMEOUT),
    });
    if (response.ok && (await response.json()).ok === true) {
      setAttempt(docketId, "issued");
      return "";
    }
    if (response.status >= 400 && response.status < 500) {
      setAttempt(docketId, null);
      return response.status === 403
        ? "Sign in as Adam to create this invoice."
        : response.status === 409
          ? "The invoice was not accepted. Check the order and credit before trying again."
          : "The invoice was not created.";
    }
  } catch {
    // The invoice may exist, so this ends as unknown below.
  }
  setAttempt(docketId, "unknown");
  return "";
}

/** Returns whole cents, or null when the amount is not a valid fee. */
function parseFee(value: string): number | null {
  const amount = value.trim().replace(/^\$\s*/, "");
  if (!/^(\d+|\d{1,3}(,\d{3})+)(\.\d{1,2})?$/.test(amount)) return null;
  const cents = Math.round(Number(amount.replaceAll(",", "")) * 100);
  return cents > 0 && cents <= MAX_CENTS ? cents : null;
}

interface InvoiceProps {
  docketId: string;
  name: string;
  securedCents: number;
  busy: boolean;
  onSettled: () => void;
}

function InvoiceForm({
  docketId,
  name,
  securedCents,
  busy,
  onSettled,
}: InvoiceProps) {
  const attempt = useSyncExternalStore(
    subscribe,
    () => attempts.get(docketId),
    () => undefined,
  );
  const [fee, setFee] = useState("");
  const [review, setReview] = useState<number | null>(null);
  const [problem, setProblem] = useState("");
  const reviewedAt = useRef(0);
  const reviewed = useRef(false);
  const feeRef = useRef<HTMLInputElement>(null);
  const reviewRef = useRef<HTMLDivElement>(null);
  const sending = attempt === "sending";

  useLayoutEffect(() => {
    if (review !== null) {
      reviewed.current = true;
      reviewRef.current?.focus();
    } else if (reviewed.current) feeRef.current?.focus();
  }, [review]);

  function submit(event: FormEvent) {
    event.preventDefault();
    if (review !== null || busy || attempt) return;
    const cents = parseFee(fee);
    if (cents === null)
      return setProblem("Enter the Export Agent Fee in dollars and cents.");
    setProblem("");
    reviewedAt.current = event.timeStamp;
    setReview(cents);
  }

  async function confirm(cents: number) {
    const refused = await issueInvoice(docketId, cents);
    setProblem(refused);
    setReview(null);
    onSettled();
  }

  if (attempt === "issued")
    return (
      <p className="mut" role="status">
        Export Agent Fee invoice created.
      </p>
    );
  if (attempt === "unknown")
    return (
      <p className="warn" role="alert">
        <Icon name="alert" />
        Could not confirm whether the invoice was created. Check existing
        invoices, then reload this page before trying again.
      </p>
    );

  return (
    <form className="offer-review" noValidate onSubmit={submit}>
      {review !== null ? (
        <>
          <div
            ref={reviewRef}
            tabIndex={-1}
            role="group"
            aria-label="Export Agent Fee invoice to create"
            className="offer-review"
          >
            <strong>Create this invoice?</strong>
            <dl className="terms">
              <dt>Customer</dt>
              <dd>{name}</dd>
              <dt>Export Agent Fee</dt>
              <dd>
                <strong>{money(review)}</strong>
              </dd>
              <dt>Secured credit</dt>
              <dd>{money(securedCents)}</dd>
            </dl>
            <p className="mut">
              This creates the invoice and uses the credit secured for this
              order.
            </p>
          </div>
          <div className="acts">
            <button
              key="edit"
              type="button"
              disabled={sending}
              onClick={() => setReview(null)}
            >
              Edit
            </button>
            <button
              key="create"
              type="button"
              className="primary"
              disabled={busy || sending}
              onClick={(event) => {
                // The second click of a double click on Review must not create it.
                if (event.timeStamp - reviewedAt.current > 600)
                  void confirm(review);
              }}
            >
              {sending ? "Creating…" : "Create invoice"}
            </button>
          </div>
        </>
      ) : (
        <>
          <label>
            Export Agent Fee (CAD)
            <input
              ref={feeRef}
              inputMode="decimal"
              autoComplete="off"
              maxLength={20}
              value={fee}
              disabled={sending}
              onChange={(event) => {
                setProblem("");
                setFee(event.target.value);
              }}
            />
          </label>
          <div className="acts">
            <button key="review" disabled={busy || sending || !fee.trim()}>
              {sending ? "Creating…" : "Review invoice"}
            </button>
          </div>
        </>
      )}
      {problem && (
        <p className="warn" role="alert">
          <Icon name="alert" />
          {problem}
        </p>
      )}
    </form>
  );
}

interface Props {
  docketId: string;
  order: Order;
  role: Role;
  busy: boolean;
}

/** Premium purchase credit for a live order. Mount it only for signed-in staff. */
export default function PurchaseCredit({ docketId, order, role, busy }: Props) {
  const [credit, setCredit] = useState<Credit | null>(null);
  const [settled, setSettled] = useState(0);
  const { stage } = order;

  // Read once per opening, and again when the stage or an invoice can change it.
  useEffect(() => {
    let current = true;
    readCredit(docketId).then(
      (next) => {
        if (current) setCredit(next);
      },
      () => {
        // Without an answer the account may not be Premium, so nothing is added.
      },
    );
    return () => {
      current = false;
    };
  }, [docketId, stage, settled]);

  if (!credit || credit.review) return null;
  const { creditCents, securedCents, appliedCents } = credit;
  const used = appliedCents > 0;
  const secured = securedCents > 0 && !used;
  const canInvoice =
    FEE_INVOICES_ENABLED &&
    role === "Adam" &&
    (stage === 3 || stage === 4) &&
    order.archived === null;

  return (
    <div className="step">
      <div className="line">
        <strong>Purchase credit</strong>
        <span className={`state ${used || secured ? "ok" : "wait"}`}>
          {(used || secured) && <Icon name="check" />}
          {used
            ? `${money(appliedCents)} applied`
            : secured
              ? `${money(securedCents)} secured`
              : "Not secured"}
        </span>
      </div>
      <p className="mut">Premium account balance: {money(creditCents)}</p>
      {canInvoice && secured && (
        <InvoiceForm
          docketId={docketId}
          name={order.name}
          securedCents={securedCents}
          busy={busy}
          onSettled={() => setSettled((count) => count + 1)}
        />
      )}
    </div>
  );
}
