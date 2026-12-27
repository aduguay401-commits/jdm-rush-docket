import { describe, type Campaign } from "../nurture/preferences";
import { mentionsSource, withheld } from "./sourcePrivacy";
import type { Message } from "./types";

// Only return customer-facing snapshot text. Never expose private inventory IDs or URLs.
export function weeklyMessage(campaign: Campaign): Message {
  const matches = campaign.match_config.expired
    ? []
    : campaign.inventory_refs.map(item => {
        const line = describe(item);
        if (mentionsSource(line)) return withheld;
        return "favourite" in item && item.favourite === true ? "Favourite · " + line : line;
      });
  return {
    messageId: "Email:" + campaign.message_id,
    who: "Weekly Japan Matches",
    dir: "out",
    channel: "Email",
    at: Date.parse(campaign.sent_at),
    text: matches.length
      ? matches.length +
        (matches.length === 1 ? " vehicle presented" : " vehicles presented")
      : campaign.match_config.expired
        ? "Match details expired."
        : "No new vehicles met the search criteria this time.",
    ...(matches.length ? { weeklyMatches: matches } : {}),
  };
}
