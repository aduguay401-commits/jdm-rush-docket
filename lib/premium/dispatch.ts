import "server-only";
import { randomUUID } from "node:crypto";
import { createServerClient } from "@/lib/supabase/server";
import { getAppBaseUrl } from "@/lib/urls";
import {
  sendWeeklyEmail as sendEmail,
  providerWebhookKey,
} from "@/lib/nurture/provider";
import { readyUrl } from "@/lib/nurture/ready";
import { nextFriday } from "@/lib/nurture/trial";
import { eligible, type Subscription } from "@/lib/nurture/weekly";
import { matchHistory } from "./history";
import type { Search } from "@/lib/nurture/weeklyTypes";
import { matchBriefs, type Brief } from "./matching";
import { renderDigest } from "./digest";

type DB = ReturnType<typeof createServerClient>;
interface Due {
  id: string;
  customer_id: string;
  recipient_email: string;
  docket_id: string;
  revision: number;
  next_run_at: string;
  retry_at: string | null;
  criteria: Search;
  created_at: string;
  unsubscribe_token: string;
}
export function premiumDelivery() {
  return (
    process.env.PREMIUM_ENABLED === "true" &&
    process.env.PREMIUM_DELIVERY_ENABLED === "true" &&
    process.env.WEEKLY_RECEIPTS_ENABLED === "true" &&
    (process.env.WEEKLY_MAIL_PROVIDER === "resend"
      ? Boolean(
          providerWebhookKey() &&
            process.env.WEEKLY_RESEND_API_KEY?.startsWith("re_"),
        )
      : (process.env.WEEKLY_RECEIPTS_SECRET?.length ?? 0) >= 32)
  );
}
export async function due(db: DB, now: string, recipient?: string, offset = 0) {
  let query = db
    .from("premium_searches")
    .select(
      "id,customer_id,recipient_email,docket_id,revision,next_run_at,retry_at,criteria,created_at,unsubscribe_token",
    )
    .eq("status", "active")
    .lte("next_run_at", now)
    .gt("period_end", now)
    .order("next_run_at")
    .order("id");
  if (recipient) query = query.eq("recipient_email", recipient);
  else
    query = query
      .or("retry_at.is.null,retry_at.lte." + now)
      .range(offset, offset + 99);
  const result = await query.returns<Due[]>();
  if (result.error) throw Error("Queue unavailable");
  if (recipient && result.data.length >= 1000)
    throw Error("Search list truncated");
  return result.data;
}

export async function runDigest(db: DB, rows: Due[], trial?: Subscription) {
  const first = rows[0];
  if (
    !first ||
    !premiumDelivery() ||
    process.env.DEV_MODE !== "false" ||
    process.env.WEEKLY_DELIVERY_ENABLED !== "true"
  )
    return "skipped";
  const email = first.recipient_email;
  if (
    !/^[^\s@,;<>]+@[^\s@,;<>]+$/.test(email) ||
    rows.some(
      (s) => s.customer_id !== first.customer_id || s.recipient_email !== email,
    ) ||
    rows.some((s) => s.retry_at && Date.parse(s.retry_at) > Date.now()) ||
    (trial &&
      (trial.email !== email || trial.customer_id !== first.customer_id))
  )
    return "skipped";
  const lock = await db
    .from("premium_searches")
    .update({ retry_at: new Date(Date.now() + 1800000).toISOString() })
    .eq("customer_id", first.customer_id)
    .eq("status", "active")
    .lte("next_run_at", new Date().toISOString())
    .in(
      "id",
      rows.map((s) => s.id),
    )
    .or("retry_at.is.null,retry_at.lte." + new Date().toISOString())
    .select("id");
  if (lock.error || lock.data?.length !== rows.length) return "skipped";
  try {
    const { data: customer } = await db
      .from("customers")
      .select("first_name,email,deleted_at,auth_user_id")
      .eq("id", first.customer_id)
      .single();
    if (
      !customer?.auth_user_id ||
      customer.deleted_at ||
      customer.email.trim().toLowerCase() !== email
    )
      return "skipped";
    const [stopped, open] = await Promise.all([
      db
        .from("weekly_suppressions")
        .select("email")
        .eq("email", email)
        .maybeSingle(),
      db
        .from("premium_dispatches")
        .select("status")
        .eq("customer_id", first.customer_id)
        .in("status", ["sending", "uncertain"])
        .limit(1),
    ]);
    if (stopped.error || open.error) throw Error("History unavailable");
    if (stopped.data || open.data.length) return "skipped";
    const { previous, favourites, issue } = await matchHistory(
      db,
      first.customer_id,
      email,
    );
    const next = nextFriday(new Date());
    const nextDate = next.toLocaleDateString("en-CA", {
      timeZone: "America/Winnipeg",
      weekday: "long",
      month: "long",
      day: "numeric",
    });
    const briefs: Brief[] = rows.map((s) => ({
      id: s.id,
      search: s.criteria,
      tier: "premium",
      createdAt: s.created_at,
      nextDate,
    }));
    const free = trial ? await eligible(db, trial) : null;
    const lease =
      trial && free
        ? await db.rpc("lease_free_trial", { p_search: trial.search_id })
        : null;
    if (trial && (!free || !lease?.data)) return "skipped";
    if (trial && free)
      briefs.push({
        id: trial.search_id,
        search: free.search,
        anchorRef: trial.lead_saved_searches.anchor_ref,
        tier: "trial",
        createdAt: trial.started_at,
        edition: trial.delivered + 1,
        nextDate: trial.delivered === 2 ? null : nextDate,
      });
    const sections = await matchBriefs(briefs, previous, favourites);
    const readyUrls = await Promise.all(
      [...rows, ...(trial ? [trial] : [])].map(async (row) => {
        const link = await readyUrl(row.docket_id, email);
        if (!link) throw Error("Ready unavailable");
        return link;
      }),
    );
    const origin = getAppBaseUrl();
    const unsubscribeUrl = origin + "/weekly/stop/" + first.unsubscribe_token;
    const mail = renderDigest({
      issue,
      sections,
      firstName: customer.first_name || "there",
      unsubscribeUrl,
      readyUrl: readyUrls[0],
      readyUrls,
      manageUrl: origin + "/account/weekly-matches",
    });
    const message = "<premium-" + randomUUID() + "@jdmrushimports.ca>";
    const claim = await db.rpc("claim_digest", {
      p_customer: first.customer_id,
      p_email: email,
      p_message: message,
      p_sections: rows.map((s, i) => ({
        id: s.id,
        revision: s.revision,
        due: s.next_run_at,
        search: s.criteria,
        items: sections[i].items.map((t) => ({
          ...t.snapshot,
          gallery: t.gallery,
        })),
      })),
      p_trial:
        trial && free
          ? {
              search: trial.search_id,
              lease: lease!.data,
              docket: trial.docket_id,
              revision: free.revision,
              items: sections.at(-1)!.items.map((t) => t.snapshot),
              subject: mail.subject,
              config: {
                search: free.search,
                edition: trial.delivered + 1,
                checkedAt: new Date().toISOString(),
              },
            }
          : null,
    });
    if (claim.error) throw Error("Reservation failed");
    if (!claim.data) return "skipped";
    let ok = false;
    try {
      const sent = await sendEmail({
        ...mail,
        to: email,
        from: "support@jdmrushimports.ca",
        attachments: sections.flatMap((s) => s.items.map((i) => i.photo)),
        headers: { "Message-ID": message },
        listUnsubscribe: { url: unsubscribeUrl, oneClick: true },
      }, async () => {
        const gate = await db.rpc("check_digest_dispatch", {
          p_message: message,
          p_lease: lease?.data ?? null,
        });
        if (gate.error || typeof gate.data !== "boolean")
          throw Error("Digest verification unavailable");
        return gate.data;
      });
      if (sent.error === "blocked") return "skipped";
      ok = !sent.error && sent.data.accepted.length === 1;
    } catch {
      /* Never retry uncertain acceptance. */
    }
    try {
      const finished = await db.rpc("finish_digest", {
        p_message: message,
        p_ok: ok,
        p_next: next.toISOString(),
      });
      return ok && finished.data === true && !finished.error
        ? "sent"
        : "unknown";
    } catch {
      return "unknown";
    }
  } catch {
    await db
      .from("premium_searches")
      .update({ last_error: "Weekly run held for verification." })
      .in(
        "id",
        rows.map((s) => s.id),
      );
    return "failed";
  }
}

// Skip a delayed trial or leased sibling without starving unrelated customers.
// Keep cycling through the queue while the worker still has time for a run.
export async function* readyGroups(db: DB, now: string, deadline: number) {
  const seen = new Set<string>();
  let offset = 0;
  while (Date.now() < deadline) {
    const batch = await due(db, now, undefined, offset);
    if (!batch.length) return;
    offset += batch.length;
    for (const first of batch) {
      if (Date.now() >= deadline) return;
      if (seen.has(first.recipient_email)) continue;
      seen.add(first.recipient_email);
      const { data: trial, error } = await db
        .from("weekly_trials")
        .select("search_id")
        .eq("email", first.recipient_email)
        .eq("customer_id", first.customer_id)
        .eq("state", "active")
        .lte("due_at", now)
        .maybeSingle();
      if (error) throw Error("Trial unavailable");
      if (trial) continue;
      const rows = await due(db, now, first.recipient_email);
      if (
        rows.length &&
        rows.every(
          (row) => !row.retry_at || Date.parse(row.retry_at) <= Date.parse(now),
        )
      )
        yield rows;
    }
    if (batch.length < 100) return;
  }
}
