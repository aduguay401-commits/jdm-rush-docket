import type { Message } from "./types";

// Display only. These records never enter order.msgs or the automation event stream.
export type TimelineMessage = Omit<Message, "channel"> & {
  channel: Message["channel"] | "SMS";
  subject?: string;
  source?: string;
};

export function timeline(
  live: Message[],
  history: TimelineMessage[],
): TimelineMessage[] {
  const seen = new Set<string>();
  return [...live, ...history]
    .filter((m) => {
      if (!Number.isFinite(m.at)) return false;
      if (!m.messageId) return true;
      if (seen.has(m.messageId)) return false;
      seen.add(m.messageId);
      return true;
    })
    .sort((a, b) => a.at - b.at);
}

export function emailPreview(text: string) {
  const reply =
    text
      .split(
        /^(?:On .{1,400} wrote:|>\s|-----Original Message-----|--\s*$)/im,
      )[0]
      .trim() || text;
  return reply.length > 240 ? reply.slice(0, 237).trimEnd() + "…" : reply;
}
