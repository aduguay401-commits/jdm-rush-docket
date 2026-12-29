import "server-only";
import { createHash } from "node:crypto";
import type { createServerClient } from "@/lib/supabase/server";
import { PipelineError } from "./contract";
import { normalizeContact } from "./routing";

type DB = ReturnType<typeof createServerClient>;
const table = "pipeline_mailbox_bounces";
const day = 86400000;
const hash = (s: string) => createHash("sha256").update(s).digest("hex");
const cutoff = () => new Date(Date.now() - 30 * day).toISOString();
export const checksEnabled = () => process.env.MAILBOX_BOUNCES_ENABLED === "true";
const staff = ["support@jdmrushimports.ca", "adam@jdmrushimports.ca"];

// Only called through the authenticated relay. The relay verifies the signed Google
// delivery report and matches the failed recipient and wire ID to the Sent folder.
export async function recordBounce(db: DB, body: Record<string,unknown>) {
  const {account, providerId, originalId, at, contact} = body;
  const now = Date.now();
  const gmail = /^[a-f0-9]{12,32}$/;
  if (!checksEnabled() || typeof account !== "string" || !staff.includes(account) ||
      typeof contact !== "string" || contact.length > 254 || normalizeContact("Email",contact) !== contact ||
      staff.includes(contact) || typeof at !== "number" || !Number.isSafeInteger(at) ||
      at < now - 2 * day || at > now + 60_000 ||
      typeof providerId !== "string" || !gmail.test(providerId) ||
      typeof originalId !== "string" || !gmail.test(originalId) || originalId === providerId)
    throw new PipelineError("Invalid mailbox report.",400);
  const {error} = await db.from(table).insert({
    evidence_hash: hash(account + ":" + providerId),
    address_hash: hash(contact), failed_at: new Date(at).toISOString(),
  });
  if (error && error.code !== "23505") throw new Error("Mailbox report unavailable");
  return {ok:true};
}

export async function cleanupBounces(db: DB) {
  if (!checksEnabled()) return;
  const {error} = await db.from(table).delete().lt("failed_at",cutoff());
  if (error) throw new Error("Mailbox cleanup unavailable");
}

export type MailboxCheck = (email:string) => "bounced" | "unavailable" | undefined;

// One paged read per board load, with no address hashes exposed in the response.
export async function mailboxIndex(db: DB): Promise<MailboxCheck | undefined> {
  if (!checksEnabled()) return;
  try {
    const found = new Set<string>();
    for (let start = 0; ; start += 500) {
      const {data,error} = await db.from(table).select("address_hash").gte("failed_at",cutoff())
        .order("evidence_hash").range(start,start+499);
      if (error || !data) throw new Error();
      for (const row of data) found.add(row.address_hash);
      if (data.length < 500) break;
    }
    return email => found.has(hash(email.trim().toLowerCase())) ? "bounced" : undefined;
  } catch {
    // Preserve inbound traffic and non-email channels during lookup failures.
    return () => "unavailable";
  }
}

export async function checkMailbox(db: DB, email: string) {
  if (!checksEnabled()) return;
  const address = email.trim().toLowerCase();
  if (staff.includes(address)) return;
  const {data,error} = await db.from(table).select("address_hash")
    .eq("address_hash",hash(address)).gte("failed_at",cutoff()).limit(1);
  if (error || !data) throw new Error("Mailbox check unavailable");
  if (data.length) return "bounced";
}
