import { describe, expect, it } from "vitest";
import { canSendWhatsApp, normalizeContact, routeInbound } from "./routing";
import type { Contact, Thread } from "./routing";
import type { Message } from "./types";

const first = "9de70000-d1e3-4c2b-865b-a1015d001001";
const second = "9de70000-d1e3-4c2b-865b-a1015d001002";
const third = "9de70000-d1e3-4c2b-865b-a1015d001003";
const contacts: Contact[] = [
  { docketId: first, email: "John@example.com", phone: "(204) 555-0101" },
  { docketId: second, email: "john@example.com", phone: "+1 204 555 0101" },
  { docketId: third, email: "jane@example.com", phone: "+44 7700 900123" },
];
const threads: Thread[] = [
  { docketId: first, channel: "Email", threadId: "Message-ID: 1", contact: "john@example.com" },
  { docketId: second, channel: "WhatsApp", threadId: "Message-ID: 1", contact: "12045550101" },
];

describe("normalizeContact", () => {
  it("normalizes mailbox case and surrounding whitespace without collapsing aliases", () => {
    expect(normalizeContact("Email", "  JOHN+Chaser@Example.COM  ")).toBe(
      "john+chaser@example.com",
    );
    expect(normalizeContact("Email", "John.Smith@example.com")).toBe(
      "john.smith@example.com",
    );
    for (const invalid of ["", "John", "@example.com", "John <john@example.com>", "a@b@c.com"]) {
      expect(normalizeContact("Email", invalid)).toBeNull();
    }
  });

  it("normalizes Canadian local and international numbers to country-coded digits", () => {
    for (const phone of [" 204-555-0101 ", "(204) 555.0101", "12045550101", "+1 204 555 0101"]) {
      expect(normalizeContact("WhatsApp", phone)).toBe("12045550101");
    }
    expect(normalizeContact("WhatsApp", "+44 (7700) 900123")).toBe("447700900123");
    expect(normalizeContact("WhatsApp", "447700900123")).toBe("447700900123");
    expect(normalizeContact("WhatsApp", "+64 21 123 4567")).toBe("64211234567");
    for (const invalid of ["", "555-0101", "2045550101 ext 2", "phone: 2045550101", "++12045550101", "+1234567890123456"]) {
      expect(normalizeContact("WhatsApp", invalid)).toBeNull();
    }
  });
});

describe("routeInbound", () => {
  it("matches a unique verified endpoint in the incoming channel", () => {
    expect(routeInbound(contacts, threads, {
      channel: "Email", contact: " JANE@example.com ", threadId: "new",
    })).toBe(third);
    expect(routeInbound(contacts, threads, {
      channel: "WhatsApp", contact: "+44 7700 900123", threadId: "new",
    })).toBe(third);
    expect(routeInbound([...contacts, contacts[2]], threads, {
      channel: "Email", contact: "jane@example.com", threadId: "new",
    })).toBe(third);
  });

  it("holds shared endpoints until a matching thread or docket reference resolves them", () => {
    const email = { channel: "Email", contact: "john@example.com", threadId: "new" } as const;
    const whatsapp = { channel: "WhatsApp", contact: "204-555-0101", threadId: "new" } as const;
    expect(routeInbound(contacts, threads, email)).toBeNull();
    expect(routeInbound(contacts, threads, whatsapp)).toBeNull();
    expect(routeInbound(contacts, threads, { ...email, docketId: second })).toBe(second);
    expect(routeInbound(contacts, threads, { ...email, threadId: threads[0].threadId })).toBe(first);
    expect(routeInbound(contacts, threads, { ...whatsapp, threadId: threads[1].threadId })).toBe(second);
    expect(routeInbound(contacts, threads, { ...email, threadId: threads[0].threadId, docketId: first })).toBe(first);
  });

  it("requires the current endpoint even when provided a thread or order reference", () => {
    for (const contact of ["John", "john+chaser@example.com", "unknown@example.com", ""]) {
      expect(routeInbound(contacts, threads, {
        channel: "Email", contact, threadId: threads[0].threadId, docketId: first,
      })).toBeNull();
    }
    expect(routeInbound(contacts, threads, {
      channel: "Email", contact: "jane@example.com", threadId: "new", docketId: first,
    })).toBeNull();
    expect(routeInbound(contacts, threads, {
      channel: "Email", contact: "jane@example.com", threadId: "new", docketId: "unknown",
    })).toBeNull();
    expect(routeInbound(contacts, threads, {
      channel: "WhatsApp", contact: "5550101", threadId: threads[1].threadId, docketId: second,
    })).toBeNull();
  });

  it("holds conflicting routing evidence instead of falling back to an endpoint", () => {
    const input = { channel: "Email", contact: "john@example.com", threadId: threads[0].threadId } as const;
    expect(routeInbound(contacts, threads, { ...input, docketId: second })).toBeNull();
    expect(routeInbound(contacts.slice(1), threads, input)).toBeNull();
    expect(routeInbound(contacts, [{ ...threads[0], contact: "old@example.com" }], input)).toBeNull();
    expect(routeInbound(contacts, [...threads, { ...threads[0], docketId: second }], input)).toBeNull();
    expect(routeInbound(contacts, [...threads, { ...threads[0] }], input)).toBe(first);
    expect(routeInbound(contacts, threads, { ...input, contact: "jane@example.com" })).toBeNull();
  });

  it("treats thread IDs as opaque strings scoped to the channel", () => {
    const input = { channel: "Email", contact: "john@example.com", threadId: threads[0].threadId } as const;
    expect(routeInbound(contacts, threads, { ...input, threadId: "message-id: 1" })).toBeNull();
    expect(routeInbound(contacts, threads, { ...input, threadId: "Message-ID: 1 " })).toBeNull();
    expect(routeInbound(contacts, [threads[1]], input)).toBeNull();
    expect(routeInbound(contacts, [{ ...threads[0], threadId: "" }], { ...input, threadId: "" })).toBeNull();
  });
});

describe("canSendWhatsApp", () => {
  const now = Date.UTC(2026, 11, 23, 15);
  const day = 24 * 60 * 60 * 1000;

  function message(at: number, overrides: Partial<Message> = {}): Message {
    return { who: "John", channel: "WhatsApp", text: "Hello", at, dir: "in", ...overrides };
  }

  it("opens the window for strictly less than 24 hours after the latest inbound WhatsApp", () => {
    expect(canSendWhatsApp([], now)).toBe(false);
    expect(canSendWhatsApp([message(now)], now)).toBe(true);
    expect(canSendWhatsApp([message(now - day + 1)], now)).toBe(true);
    expect(canSendWhatsApp([message(now - day)], now)).toBe(false);
    expect(canSendWhatsApp([message(now - day - 1)], now)).toBe(false);
    expect(canSendWhatsApp([message(now - 1), message(now - day - 1)], now)).toBe(true);
    expect(canSendWhatsApp([message(now + 1)], now)).toBe(false);
  });

  it("never resets the window on email, outbound WhatsApp, notes or system events", () => {
    expect(canSendWhatsApp([
      message(now - day),
      message(now - 1, { channel: "Email" }),
      message(now - 1, { dir: "out" }),
      message(now - 1, { dir: "note" }),
      message(now - 1, { dir: "sys" }),
    ], now)).toBe(false);
  });
});
