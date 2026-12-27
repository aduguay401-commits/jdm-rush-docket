import type { Message } from "./types";

export interface Contact {
  docketId: string;
  email: string;
  phone: string;
}

export interface Thread {
  docketId: string;
  channel: "Email" | "WhatsApp" | "SMS";
  threadId: string;
  contact: string;
}

export function normalizeContact(
  channel: "Email" | "WhatsApp" | "SMS",
  value: string,
): string | null {
  const trimmed = value.trim();
  if (channel === "Email") {
    const email = trimmed.toLowerCase();
    return /^[^\s@<>(),;:"\\]+@[^\s@<>(),;:"\\]+\.[^\s@<>(),;:"\\]+$/.test(
      email,
    )
      ? email
      : null;
  }

  if (!/^\+?[\d ().-]+$/.test(trimmed)) return null;
  const digits = trimmed.replace(/\D/g, "");
  // SMS thread keys are canonical E.164 digits without the leading plus.
  // Do not reinterpret a signed international sender as a local number.
  if (channel === "SMS" && /^\d+$/.test(trimmed)) {
    return /^(?:1\d{10}|[2-9]\d{6,14})$/.test(trimmed) ? trimmed : null;
  }
  if (!trimmed.startsWith("+") && digits.length === 10) {
    return `1${digits}`;
  }
  if (!/^[1-9]\d{6,14}$/.test(digits)) return null;
  if (digits.startsWith("1")) return digits.length === 11 ? digits : null;
  return trimmed.startsWith("+") || digits.length >= 11 ? digits : null;
}

export function routeInbound(
  contacts: Contact[],
  threads: Thread[],
  input: {
    channel: "Email" | "WhatsApp" | "SMS";
    contact: string;
    threadId: string;
    docketId?: string;
  },
): string | null {
  const contact = normalizeContact(input.channel, input.contact);
  if (contact === null) return null;

  const candidates = new Set(
    contacts
      .filter((entry) => {
        const endpoint = input.channel === "Email" ? entry.email : entry.phone;
        return normalizeContact(input.channel, endpoint) === contact;
      })
      .map((entry) => entry.docketId),
  );
  if (candidates.size === 0) return null;

  const knownThreads = threads.filter(
    (thread) =>
      input.threadId !== "" &&
      thread.channel === input.channel &&
      thread.threadId === input.threadId,
  );

  // A known thread must still agree with the customer's current endpoint.
  const threadDocket = knownThreads[0]?.docketId;
  if (
    knownThreads.some(
      (thread) =>
        thread.docketId !== threadDocket ||
        !candidates.has(thread.docketId) ||
        normalizeContact(input.channel, thread.contact) !== contact,
    )
  ) {
    return null;
  }

  if (input.docketId !== undefined) {
    return candidates.has(input.docketId) &&
      (threadDocket === undefined || threadDocket === input.docketId)
      ? input.docketId
      : null;
  }

  if (threadDocket !== undefined) return threadDocket;
  return candidates.size === 1 ? [...candidates][0] : null;
}

export function canSendWhatsApp(messages: Message[], now: number): boolean {
  let lastInbound = -Infinity;
  for (const message of messages) {
    if (
      message.dir === "in" &&
      message.channel === "WhatsApp" &&
      Number.isFinite(message.at)
    ) {
      lastInbound = Math.max(lastInbound, message.at);
    }
  }

  const elapsed = now - lastInbound;
  return elapsed >= 0 && elapsed < 24 * 60 * 60 * 1000;
}
