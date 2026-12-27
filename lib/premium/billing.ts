import "server-only";
import { createServerClient } from "@/lib/supabase/server";
import { stripe, collect, setupSession } from "./stripe";

export async function billingSummary(customerId: string) {
  const db = createServerClient();
  const [account, bills] = await Promise.all([
    db
      .from("premium_billing_accounts")
      .select("balance,method,review")
      .eq("customer_id", customerId)
      .maybeSingle(),
    db
      .from("premium_settlements")
      .select("search_id,period_start,period_end,amount,status")
      .eq("customer_id", customerId)
      .order("period_end", { ascending: false })
      .limit(100),
  ]);
  if (account.error || bills.error) throw Error("Billing summary unavailable");
  return {
    creditCents: account.data?.balance ?? 0,
    ready: !!account.data?.method && !account.data.review,
    statements: bills.data.map((row) => ({
      searchId: String(row.search_id),
      periodStart: String(row.period_start),
      periodEnd: String(row.period_end),
      amountCents: Number(row.amount),
      status: String(row.status),
    })),
  };
}

export async function startSetup(
  user: { id: string; email: string },
  search: string,
  origin: string,
) {
  const db = createServerClient();
  const owned = await db
    .from("premium_searches")
    .select("id,criteria")
    .eq("id", search)
    .eq("recipient_email", user.email)
    .eq("customer_id", user.id)
    .in("status", ["pending", "active", "attention", "paused"])
    .maybeSingle();
  if (!owned.data || owned.error || owned.data.criteria?.notes?.trim()) return null;
  const account = await db
    .from("premium_billing_accounts")
    .select("stripe_customer")
    .eq("customer_id", user.id)
    .maybeSingle();
  if (account.error) throw Error("Billing account unavailable");
  let customer = account.data?.stripe_customer;
  if (!customer) {
    customer = (
      await stripe(
        "customers",
        { email: user.email, "metadata[account]": user.id },
        "weekly-account-" + user.id,
      )
    ).id;
    const created = await db
      .from("premium_billing_accounts")
      .insert({ stripe_customer: customer, customer_id: user.id });
    if (created.error) throw Error("Account creation failed");
  }
  const attempt = await db
    .from("premium_setups")
    .insert({
      customer_id: user.id,
      search_id: search,
      consent_version: "premium-v1-799-cad",
    })
    .select("id")
    .single();
  if (!attempt.data || attempt.error) throw Error("Missing authorization");
  return setupSession(customer, attempt.data.id, origin);
}

export async function closeDue() {
  const db = createServerClient();
  const due = await db
    .from("premium_searches")
    .select("id")
    .eq("status", "active")
    .lte("period_end", new Date().toISOString())
    .order("period_end")
    .limit(6);
  if (due.error) throw Error("Load failed");
  let submitted = 0,
    held = 0;
  for (const row of due.data) {
    const { data, error } = await db.rpc("premium_close_period", {
      p_search: row.id,
    });
    if (error) {
      held++;
      continue;
    }
    if (!data) continue;
    try {
      const intent = await collect(data.id, data.customer, data.method);
      // Only a signed event can settle this pending row or issue credit.
      if (
        intent.customer !== data.customer ||
        intent.metadata?.settlement !== data.id
      )
        throw Error("Mismatched payment");
      submitted++;
    } catch {
      // Keep the unique settlement pending. Provider timeouts can still settle.
      held++;
    }
  }
  return { examined: due.data.length, submitted, held };
}

type Payload = {
  id: string;
  metadata?: Record<string, string>;
  payment_intent?: string;
};
export async function reconcile(event: string, type: string, payload: Payload) {
  if (type === "checkout.session.completed") {
    const attempt = payload.metadata?.attempt;
    if (!attempt) return;
    const session = await stripe("checkout/sessions/" + payload.id);
    if (
      session.mode !== "setup" ||
      session.status !== "complete" ||
      !session.customer ||
      !session.setup_intent ||
      session.metadata?.attempt !== attempt
    )
      throw Error("Setup mismatch");
    const setup = await stripe("setup_intents/" + session.setup_intent);
    if (
      setup.status !== "succeeded" ||
      setup.customer !== session.customer ||
      setup.usage !== "off_session" ||
      !setup.payment_method ||
      setup.metadata?.attempt !== attempt
    )
      throw Error("Unconfirmed setup");
    const { error } = await createServerClient().rpc("premium_finish_setup", {
      p_event: event,
      p_attempt: attempt,
      p_stripe: session.customer,
      p_method: setup.payment_method,
    });
    if (error) throw Error("Setup reconciliation failed");
    return;
  }
  const adverse = [
    "charge.refunded",
    "charge.dispute.created",
    "charge.dispute.funds_withdrawn",
  ].includes(type);
  if (
    !adverse &&
    ![
      "payment_intent.succeeded",
      "payment_intent.payment_failed",
      "payment_intent.requires_action",
      "payment_intent.canceled",
    ].includes(type)
  )
    return;
  const id = adverse ? payload.payment_intent : payload.id;
  if (!id || !/^pi_\w+$/.test(id)) return;
  const intent = await stripe("payment_intents/" + id);
  const bill = intent.metadata?.settlement;
  if (!bill) return;
  if (intent.id !== id || !intent.customer) throw Error("Unknown payment");
  let success =
    !adverse &&
    type === "payment_intent.succeeded" &&
    intent.status === "succeeded" &&
    intent.amount_received === 799 &&
    intent.currency === "cad" &&
    !!intent.latest_charge;
  if (success) {
    const charge = await stripe("charges/" + intent.latest_charge);
    success =
      charge.payment_intent === id &&
      charge.status === "succeeded" &&
      charge.refunded === false &&
      charge.amount_refunded === 0 &&
      charge.disputed === false;
  }
  const { error } = await createServerClient().rpc("premium_payment", {
    p_event: event,
    p_bill: bill,
    p_stripe: intent.customer,
    p_payment: id,
    p_success: success,
  });
  if (error) throw Error("Payment reconciliation failed");
}
