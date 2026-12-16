import { getCurrentUserRole, requireAdminOrAgent } from "@/lib/admin/auth";
import { createServerClient } from "@/lib/supabase/server";
import { channels, outcomes, states, type Entry, type Work } from "@/lib/dockets/work";
import { append, deny, fail, rows, uuid } from "@/lib/dockets/workServer";

export async function GET(request: Request) {
  const { user, role } = await getCurrentUserRole();
  if (!user || (role !== "admin" && role !== "agent")) return deny();
  const db = createServerClient();
  const id = new URL(request.url).searchParams.get("id");
  if (id !== null) {
    if (!uuid.test(id)) return fail("Invalid docket.");
    const [log, options, auctions, replies] = await Promise.all([
      rows<Entry>(db, "docket_work_log", "*", id),
      db.from("private_dealer_options").select("created_at,year,make,model,grade").eq("docket_id", id),
      db.from("auction_research").select("created_at,recommended_max_bid_jpy").eq("docket_id", id),
      db.from("customer_questions").select("answered_at,answer_text").eq("docket_id", id),
    ]);
    const events = [
      ...(options.data ?? []).map((o) => ({
        at: o.created_at,
        label: "Dealer recommendation",
        body: [o.year, o.make, o.model, o.grade].filter(Boolean).join(" "),
      })),
      ...(auctions.data ?? []).map((a) => ({
        at: a.created_at,
        label: "Auction research",
        body: a.recommended_max_bid_jpy ? "Recommended maximum ¥" + a.recommended_max_bid_jpy : "",
      })),
      ...(replies.data ?? [])
        .filter((r) => r.answered_at && r.answer_text)
        .map((r) => ({ at: r.answered_at, label: "Staff reply", body: r.answer_text })),
    ];
    return Response.json({ log, events, partial: Boolean(options.error || auctions.error || replies.error) });
  }
  const [team, work] = await Promise.all([
    db.from("profiles").select("id,email").in("role", ["admin", "agent"]),
    rows<Work>(db, "docket_work_current", "*"),
  ]);
  if (team.error) return fail("Staff directory unavailable.", 503);
  return Response.json({ staff: team.data, me: user.id, enabled: work !== null, work: work ?? [] });
}

export async function POST(request: Request) {
  if (!(await requireAdminOrAgent())) return deny();
  const { user, role } = await getCurrentUserRole();
  if (!user || (role !== "admin" && role !== "agent")) return deny();
  const data = await request.json().catch(() => null);
  if (
    !data ||
    !states.includes(data.state) ||
    !channels.includes(data.channel) ||
    !outcomes.includes(data.outcome) ||
    typeof data.action !== "string" ||
    data.action.length > 160 ||
    typeof data.note !== "string" ||
    data.note.length > 2000 ||
    (data.channel === "Internal") !== (data.outcome === "")
  )
    return fail("Check the action, channel and outcome.");
  const done = data.state === "Done";
  const due = typeof data.due_at === "string" ? Date.parse(data.due_at) : NaN;
  if (
    !done &&
    (!data.action.trim() ||
      !Number.isFinite(due) ||
      typeof data.owner_id !== "string" ||
      !uuid.test(data.owner_id))
  ) {
    return fail("Choose an owner, next action and due time.");
  }
  if (data.state === "Snoozed" && due <= Date.now()) return fail("Choose a future time to snooze.");
  const db = createServerClient();
  if (!done) {
    const owner = await db
      .from("profiles")
      .select("id")
      .eq("id", data.owner_id)
      .in("role", ["agent", "admin"])
      .maybeSingle();
    if (!owner.data || owner.error) return fail("Choose a current member of staff.");
  }
  return append(db, "docket_work_log", data.docket_id, data.revision, {
    actor_id: user.id,
    owner_id: done ? null : data.owner_id,
    due_at: done ? null : new Date(due).toISOString(),
    action: data.action.trim(),
    state: data.state,
    note: data.note.trim(),
    channel: data.channel,
    outcome: data.outcome,
  });
}
