import { inventoryMode } from "./deliveryConfig.mjs";
import { withWeeklySource } from "./weeklySources";
import { weeklyStockHealth } from "@/lib/inventory/japanStock";
import { isPilot, pilotAddress } from "./pilot";
import "server-only";
import { randomBytes, randomUUID } from "node:crypto";
import { sendWeeklyEmail as sendEmail } from "@/lib/nurture/provider";
import { renderJapanMatches } from "@/lib/emails/weeklyMatches";
import { mapRecord } from "@/lib/pipeline/mapping";
import { load } from "@/lib/pipeline/store";
import { createServerClient } from "@/lib/supabase/server";
import { getNurtureUnsubscribeUrl } from "@/lib/urls";
import { nextFriday, trialEnabled } from "./trial";
import { trialAvailable } from "./activation";
import { readyUrl } from "./ready";
import { rank } from "./rank";
import { photoReviewReady } from "./weeklyPhotoReview";
import { illustratedMatches } from "./weeklyPhotos";
import { inventory } from "./weeklyInventory";
import type { Match, Search } from "./weeklyTypes";

type DB = ReturnType<typeof createServerClient>;
export type Subscription = {
  started_at: string;
  customer_id?: string | null;
  search_id: string;
  docket_id: string;
  email: string;
  delivered: number;
  lead_saved_searches: { anchor_ref: string | null };
};
type Outcome = "sent" | "skipped" | "failed" | "unknown";

export async function shortlist(
  search: Search,
  prior: Match[],
  anchorRef?: string | null,
) {
  const { verified, listings } = await withWeeklySource(async (source, fallback) => {
    const initial = rank(
      search,
      await inventory(search, false, true, source),
      prior,
      anchorRef,
      30,
    );
    if (!initial.length) {
      if (fallback) throw new Error("Backup could not confirm any matches");
      return { verified: [], listings: [] };
    }
    const listings = await inventory(search, true, true, source);
    const fresh = rank(search, listings, prior, anchorRef, 30);
    const verified = fresh.filter((m) =>
      initial.some(
        (old) =>
          old.source === m.source &&
          old.ref === m.ref &&
          old.chassis === m.chassis &&
          old.year === m.year,
      ),
    );

    if (fallback && !verified.length) throw new Error("Backup verification failed");
    return { verified, listings };
  });
  return (await illustratedMatches(verified, listings)).map(
    ({ match, photo }) => ({
      snapshot: {
        ...match,
        reference: "JRM-" + randomBytes(6).toString("hex").toUpperCase(),
      },
      photo,
    }),
  );
}

export async function eligible(db: DB, sub: Subscription) {
  const [item] = await load(db, sub.docket_id);
  if (!item) return null;
  const { order, revision } = mapRecord(item.row, item.signed, item.events);
  const email = sub.email.trim().toLowerCase();
  if (
    order.mailbox || order.routing?.optedOut ||
    !order.weekly?.subscribed ||
    !order.weekly.search ||
    order.routing?.mode !== "live" ||
    order.routing.workspace !== "nurturing" ||
    order.archived !== null ||
    order.ready ||
    !order.rush ||
    order.stage >= 3 ||
    order.email.trim().toLowerCase() !== email ||
    !/^[^\s@,;<>]+@[^\s@,;<>]+$/.test(email)
  )
    return null;
  return {
    revision,
    search: order.weekly.search,
    email,
    firstName: item.row.customer_first_name || "there",
    prior: (item.row.campaigns ?? []).flatMap((c) => c.inventory_refs),
  };
}

export async function runSubscription(
  db: DB,
  sub: Subscription,
): Promise<Outcome> {
  if (
    !trialEnabled() || (pilotAddress() && !isPilot(sub.email)) ||
    !Number.isInteger(sub.delivered) ||
    sub.delivered < 0 ||
    sub.delivered >= 3
  )
    return "skipped";
  const lease = await db.rpc("lease_free_trial", { p_search: sub.search_id });
  if (lease.error) return "failed";
  if (!lease.data) return "skipped";
  const before = await eligible(db, sub);
  if (!before) return "skipped";
  const ready = await readyUrl(sub.docket_id, before.email);
  if (!ready) return "failed";
  const illustrated = await shortlist(
    before.search,
    before.prior,
    sub.lead_saved_searches.anchor_ref,
  );
  const matches = illustrated.map((item) => item.snapshot);
  const latest = await eligible(db, sub);
  if (!latest || JSON.stringify(before) !== JSON.stringify(latest))
    return "skipped";
  const { data, error } = await db
    .from("dockets")
    .select("marketing_unsubscribe_token")
    .eq("id", sub.docket_id)
    .eq("marketing_consent", true)
    .is("marketing_unsubscribed_at", null)
    .maybeSingle();
  if (error) return "failed";
  if (!data?.marketing_unsubscribe_token) return "skipped";
  const url = getNurtureUnsubscribeUrl(data.marketing_unsubscribe_token);
  const edition = (sub.delivered + 1) as 1 | 2 | 3;
  const nextDate =
    edition === 3
      ? null
      : nextFriday(new Date()).toLocaleDateString("en-CA", {
          timeZone: "America/Winnipeg",
          weekday: "long",
          month: "long",
          day: "numeric",
        });
  const mail = renderJapanMatches({
    firstName: latest.firstName,
    photoIds: illustrated.map((item) => item.photo.cid),
    matches,
    unsubscribeUrl: url,
    trial: { edition, nextDate, readyUrl: ready, search: latest.search },
  });
  const messageId = "<weekly-" + randomUUID() + "@jdmrushimports.ca>";
  const claim = await db.rpc("claim_free_trial", {
    p_docket: sub.docket_id,
    p_email: latest.email,
    p_lease: lease.data,
    p_search: sub.search_id,
    p_revision: latest.revision,
    p_snapshots: matches,
    p_config: {
      search: latest.search,
      edition,
      checkedAt: new Date().toISOString(),
    },
    p_subject: mail.subject,
    p_message: messageId,
  });
  if (claim.error) return "failed";
  if (!claim.data) return "skipped";
  const dispatch = await db.rpc("check_trial_dispatch", {
    p_id: claim.data,
    p_lease: lease.data,
  });
  if (dispatch.error) return "failed";
  if (dispatch.data !== true) return "skipped";
  // Never release a claim after handing mail to SMTP. A timeout may mean delivery succeeded.
  let status: Outcome = "unknown";
  try {
    const result = await sendEmail({
      ...mail,
      attachments: illustrated.map((item) => item.photo),
      from: "support@jdmrushimports.ca",
      to: latest.email,
      headers: { "Message-ID": messageId },
      listUnsubscribe: {
        url: url.replace("/nurture/", "/api/nurture/"),
        oneClick: true,
      },
    });
    if (!result.error && result.data?.accepted?.length) status = "sent";
  } catch {
    /* An operator must reconcile uncertain delivery. */
  }
  const saved = await db.rpc("finish_free_trial", {
    p_id: claim.data,
    p_sent: status === "sent",
  });
  return saved.error || saved.data !== true ? "unknown" : status;
}

// Both Vercel entry points (cron and post-confirmation) use the default.
export async function weeklyCron(
  docketId?: string,
  runner: "vercel" | "external" = "vercel",
) {
  const pilot = pilotAddress();
  if (pilot && !docketId) return Response.json({ disabled: true });
  const mode = process.env.WEEKLY_WORKER_MODE || "vercel";
  if (
    mode !== runner ||
    (runner === "external" &&
      (process.env.VERCEL || process.env.WEEKLY_WORKER_RUN_ENABLED !== "true"))
  )
    return Response.json({ disabled: true });

  if (
    !trialEnabled() ||
    (!pilot && process.env.WEEKLY_DELIVERY_ENABLED !== "true") ||
    process.env.DEV_MODE !== "false"
  )
    return Response.json({ disabled: true });
  if (!trialAvailable())
    return Response.json(
      { error: "Weekly delivery configuration missing." },
      { status: 503 },
    );
  const db = createServerClient();
  const counts = { sent: 0, skipped: 0, failed: 0, unknown: 0 };
  const now = new Date().toISOString();
  const premium =
    !pilot && process.env.PREMIUM_ENABLED === "true"
      ? await import("@/lib/premium/dispatch")
      : null;
  const combined = premium?.premiumDelivery();
  let query = db
    .from("weekly_trials")
    .select(
      "customer_id,search_id,docket_id,email,delivered,started_at,lead_saved_searches!inner(anchor_ref)",
    )
    .eq("state", "active")
    .eq("lead_saved_searches.active", true)
    .lt("delivered", 3)
    .lte("due_at", now)
    .or("retry_at.is.null,retry_at.lte." + now)
    .order("due_at")
    .limit(12);
  if (pilot) query = query.eq("email", pilot).eq("delivered", 0);
  if (docketId) query = query.eq("docket_id", docketId);
  const { data, error } = await query.returns<Subscription[]>();
  if (error)
    return Response.json(
      { error: "Search queue unavailable." },
      { status: 503 },
    );
  // A known feed outage must not burn the three lease attempts or force a
  // trial into manual review. Both supplier passes still recheck freshness.
  const stock = data?.length && inventoryMode(process.env) === "catalog" ? await weeklyStockHealth() : null;
  if (stock && stock.state !== "fresh") {
    return Response.json({ ...counts, skipped: data.length, inventoryHeld: true });
  }
  let screened = false;
  const blocked = () => Response.json({ ...counts, photoReviewHeld: true }, { status: 503 });
  if (data?.length) {
    screened = await photoReviewReady();
    if (!screened) return blocked();
  }
  // The deadline controls starting another account. Always let a claimed digest
  // finish both serial inventory passes, even when they take more than 300 s.
  const deadline = Date.now() + (runner === "external" ? 15 * 60_000 : 75_000);
  for (const sub of data ?? []) {
    if (Date.now() >= deadline) break;
    if (stock?.state === "fresh" && Date.now() > stock.expiresAt)
      return Response.json({ ...counts, inventoryHeld: true });
    try {
      if (premium && combined && sub.customer_id) {
        const rows = await premium.due(db, now, sub.email);
        if (
          rows.length &&
          rows.every((s) => s.customer_id === sub.customer_id)
        ) {
          counts[await premium.runDigest(db, rows, sub)]++;
          continue;
        }
      }
      counts[await runSubscription(db, sub)]++;
    } catch {
      counts.failed++;
    }
  }
  if (!docketId && premium && combined && Date.now() < deadline) {
    try {
      for await (const group of premium.readyGroups(db, now, deadline)) {
        if (Date.now() >= deadline) break;
        if (!screened) {
          screened = await photoReviewReady();
          if (!screened) return blocked();
        }
        counts[await premium.runDigest(db, group)]++;
      }
    } catch {
      counts.failed++;
    }
  }
  return Response.json(counts, {
    status: counts.unknown || counts.failed ? 503 : 200,
  });
}
