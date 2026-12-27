import { staffView } from "@/lib/pipeline/agentView";
import { requireAdminOrAgent } from "@/lib/admin/auth";
import { deny, fail, uuid } from "@/lib/dockets/workServer";
import { pipelineActor } from "@/lib/pipeline/access";
import { PipelineError, type Traffic } from "@/lib/pipeline/contract";
import { commsEnabled } from "@/lib/pipeline/history";
import { mapRecord } from "@/lib/pipeline/mapping";
import { threads } from "@/lib/pipeline/relay";
import { routeInbound } from "@/lib/pipeline/routing";
import { appendEvent, load } from "@/lib/pipeline/store";
import { createServerClient } from "@/lib/supabase/server";

async function review(id?: string) {
  const db = createServerClient();
  let query = db.from("pipeline_unmatched").select("id,payload").order("created_at");
  if (id) query = query.eq("id", id);
  const { data, error } = await query.limit(100);
  if (error || !data) throw new PipelineError("Review unavailable.", 503);
  if (!data.length) return { db, holds: [], dockets: [] };
  const dockets = await load(db);
  const known = dockets.flatMap(threads);
  const contacts = dockets.map(d => {
    const { name, email, phone, vehicle } = mapRecord(d.row, d.signed, d.events).order;
    return { name, email, phone, vehicle, docketId: d.row.id };
  });
  const holds = (data as { id: string; payload: Traffic }[]).map(({ id, payload }) => {
    const { channel, contact, threadId } = payload;
    const candidates = contacts.filter(({ docketId }) =>
      routeInbound(contacts, known, { channel, contact, threadId, docketId }) === docketId,
    ).map(({ name, vehicle, docketId }) => ({ name, vehicle, docketId }));
    return { id, payload, candidates };
  });
  return { db, holds, dockets };
}

export async function GET() {
  const actor = await pipelineActor();
  if (!commsEnabled() || !actor) return deny();
  try {
    const { holds } = await review();
    return Response.json(await staffView(actor.role, { holds: holds.map(({ id, payload, candidates }) => ({
      id, channel: payload.channel, contact: payload.contact, at: payload.at, text: payload.text, candidates,
    })) }), { headers: { "Cache-Control": "private, no-store" } });
  } catch {
    return fail("Cannot load held messages.", 503);
  }
}

export async function POST(request: Request) {
  if (!(await requireAdminOrAgent())) return deny();
  const actor = await pipelineActor();
  if (!actor || !commsEnabled() || request.headers.get("x-pipeline-role") !== actor.role) return deny();
  const input = await request.json().catch(() => null);
  if (typeof input?.id !== "string" || !uuid.test(input.id) ||
      typeof input?.docketId !== "string" || !uuid.test(input.docketId)) return fail("Invalid reference.");
  try {
    const { db, holds, dockets } = await review(input.id);
    const [hold] = holds;
    const docket = dockets.find(d => d.row.id === input.docketId);
    if (!hold || !docket || !hold.candidates.some(c => c.docketId === input.docketId))
      return fail("Check the current customer details and reload.", 409);
    await appendEvent(db, docket, { ...hold.payload, assignedBy: actor.id }, { role: "Relay", id: null });
    return Response.json({ ok: true });
  } catch (error) {
    if (error instanceof PipelineError && error.status === 409) return fail("Already updated. Reload.", 409);
    return fail("Could not assign the message.", 503);
  }
}
