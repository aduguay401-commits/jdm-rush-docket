import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";

// No inherited Marketplace keys. A live release must explicitly identify the
// approved merchant and pass a fresh provider check before accessing payments.
function liveMode() {
  return process.env.WEEKLY_STRIPE_MODE === "live";
}

function validMode() {
  const key = process.env.WEEKLY_STRIPE_SECRET_KEY ?? "";
  if (liveMode()) {
    return (
      process.env.VERCEL_ENV === "production" &&
      process.env.DEV_MODE === "false" &&
      process.env.WEEKLY_LIVE_BILLING_APPROVED === "true" &&
      process.env.WEEKLY_MATCHES_TAX_MODE === "none" &&
      /^acct_[a-zA-Z0-9]+$/.test(process.env.WEEKLY_STRIPE_ACCOUNT ?? "") &&
      /^sk_live_[a-zA-Z0-9]+$/.test(key)
    );
  }
  return (
    (process.env.WEEKLY_STRIPE_MODE ?? "test") === "test" &&
    process.env.VERCEL_ENV !== "production" &&
    /^sk_test_[a-zA-Z0-9]+$/.test(key)
  );
}

export function stripeEnabled() {
  return (
    process.env.PREMIUM_BILLING_ENABLED === "true" &&
    validMode() &&
    /^whsec_.+/.test(process.env.WEEKLY_STRIPE_WEBHOOK_SECRET ?? "") &&
    (process.env.WEEKLY_MATCHES_TAX_MODE ?? "none") === "none"
  );
}

// Verify the original raw request before parsing. During secret rotation Stripe
// can send multiple signatures for a single timestamp.
export function signedEvent(
  raw: string,
  header: string,
  secret: string,
  now = Date.now(),
) {
  const parts = header.split(",").map((p) => p.trim());
  const timestamp = parts.find((p) => p.startsWith("t="))?.slice(2);
  if (
    !secret ||
    !timestamp ||
    !/^\d+$/.test(timestamp) ||
    Math.abs(now / 1000 - Number(timestamp)) > 300
  )
    return null;
  const expected = createHmac("sha256", secret)
    .update(timestamp + "." + raw)
    .digest();
  if (
    !parts.some(
      (p) =>
        /^v1=[a-f0-9]{64}$/i.test(p) &&
        timingSafeEqual(expected, Buffer.from(p.slice(3), "hex")),
    )
  )
    return null;
  try {
    const event = JSON.parse(raw);
    return event?.livemode === liveMode() &&
      typeof event.type === "string" &&
      typeof event.id === "string" &&
      /^evt_\w+$/.test(event.id) &&
      typeof event.data?.object?.id === "string"
      ? event
      : null;
  } catch {
    return null;
  }
}

type StripeObject = {
  id: string;
  livemode: boolean;
  status?: string;
  url?: string;
  customer?: string;
  payment_method?: string;
  setup_intent?: string;
  payment_intent?: string;
  amount_received?: number;
  currency?: string;
  metadata?: Record<string, string>;
  mode?: string;
  usage?: string;
  refunded?: boolean;
  amount_refunded?: number;
  disputed?: boolean;
  latest_charge?: string;
};

export async function stripe(
  path: string,
  body?: Record<string, string>,
  key?: string,
): Promise<StripeObject> {
  if (
    !stripeEnabled() ||
    !/^[a-z_]+(\/[\w]+){0,2}$/.test(path) ||
    (body && !key)
  )
    throw Error("Billing unavailable");
  const authorization = "Bearer " + process.env.WEEKLY_STRIPE_SECRET_KEY;
  if (liveMode()) {
    const account = await fetch("https://api.stripe.com/v1/account", {
      headers: { Authorization: authorization },
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(5000),
    });
    if (!account.ok) throw Error("Merchant check failed");
    const merchant = await account.json();
    if (
      merchant?.id !== process.env.WEEKLY_STRIPE_ACCOUNT ||
      merchant.country !== "CA" ||
      merchant.charges_enabled !== true ||
      merchant.payouts_enabled !== true
    )
      throw Error("Merchant unavailable");
  }
  const response = await fetch("https://api.stripe.com/v1/" + path, {
    method: body ? "POST" : "GET",
    redirect: "error",
    cache: "no-store",
    signal: AbortSignal.timeout(10000),
    headers: {
      Authorization: authorization,
      ...(key ? { "Idempotency-Key": key } : {}),
      ...(body ? { "Content-Type": "application/x-www-form-urlencoded" } : {}),
    },
    body: body ? new URLSearchParams(body) : undefined,
  });
  if (!response.ok) throw Error("Payment requires reconciliation");
  const result = await response.json();
  if (result?.livemode !== liveMode() || typeof result.id !== "string")
    throw Error("Invalid payment response");
  return result;
}

export async function setupSession(
  customer: string,
  attempt: string,
  origin: string,
) {
  const back = origin + "/account/weekly-matches";
  const session = await stripe(
    "checkout/sessions",
    {
      mode: "setup",
      customer,
      currency: "cad",
      "payment_method_types[0]": "card",
      "metadata[attempt]": attempt,
      "setup_intent_data[metadata][attempt]": attempt,
      success_url: back + "?setup=returned",
      cancel_url: back,
    },
    "weekly-setup-" + attempt,
  );
  if (
    !session.url ||
    new URL(session.url).origin !== "https://checkout.stripe.com"
  )
    throw Error("Invalid checkout");
  return session.url;
}

export function collect(settlement: string, customer: string, method: string) {
  return stripe(
    "payment_intents",
    {
      amount: "799",
      currency: "cad",
      customer,
      payment_method: method,
      confirm: "true",
      off_session: "true",
      "payment_method_types[0]": "card",
      "metadata[settlement]": settlement,
    },
    "weekly-close-" + settlement,
  );
}
