import { describe, type Campaign } from "../nurture/preferences";
import type { Message } from "./types";

// Only return customer-facing snapshot text. Never expose private inventory IDs or URLs.
export function weeklyMessage(campaign: Campaign): Message {
  const matches = campaign.inventory_refs.map(describe);
  return {
    messageId: "Email:" + campaign.message_id,
    who: "Weekly Japan Matches",
    dir: "out",
    channel: "Email",
    at: Date.parse(campaign.sent_at),
    text: matches.length
      ? matches.length + (matches.length === 1 ? " vehicle presented" : " vehicles presented")
      : "No new vehicles met the search criteria this time.",
    ...(matches.length ? { weeklyMatches: matches } : {}),
  };
}
