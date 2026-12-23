import { describe, expect, it } from "vitest";
import { applyAction, blocker, matches } from "./logic";
import type { Action, Edits, Order, Stage } from "./types";

const now = Date.UTC(2026, 11, 23, 15);
const deposit = { amount: "2500", date: "2026-12-22", by: "Adam" } as const;

function fixture(overrides: Partial<Order> = {}): Order {
  return {
    id: 1,
    created: now - 60_000,
    stage: 0,
    name: "John Kowalchuk",
    email: "john.k@example.com",
    phone: "204-555-0101",
    vehicle: "1998 Toyota Chaser Tourer V",
    alts: ["Toyota Mark II Tourer V"],
    city: "Winnipeg",
    province: "MB",
    country: "Canada",
    street: "",
    postal: "",
    unit: "",
    target: "",
    max: "35000",
    timeline: "",
    notes: "",
    selected: "",
    delivery: "",
    rush: true,
    reviewed: false,
    readBy: "",
    unread: 1,
    ready: false,
    attn: "",
    archived: null,
    agreement: "Not sent",
    deposit: null,
    msgs: [
      {
        who: "John",
        channel: "WhatsApp",
        text: "Manual only, please.",
        at: now - 60_000,
        dir: "in",
      },
    ],
    ...overrides,
  };
}

describe("stage and payment gates", () => {
  it("requires Adam, a signature and a confirmed deposit to activate", () => {
    const order = fixture();
    expect(blocker(order, 3, "Marcus")).toBe(
      "Only Adam can move an order to Active Orders.",
    );
    expect(blocker(order, 3, "Adam")).toBe(
      "Active Orders needs a signed agreement and a confirmed deposit.",
    );
    expect(blocker(fixture({ agreement: "Signed" }), 3, "Adam")).toBe(
      "Active Orders needs a confirmed deposit.",
    );
    expect(blocker(fixture({ deposit }), 3, "Adam")).toBe(
      "Active Orders needs a signed agreement.",
    );
    expect(
      applyAction(order, { type: "move", stage: 3 }, "Adam", now).order,
    ).toBe(order);

    const eligible = fixture({
      stage: 2,
      agreement: "Signed",
      deposit,
      delivery: "legacy_status",
    });
    expect(blocker(eligible, 3, "Adam")).toBe("");
    expect(
      applyAction(eligible, { type: "move", stage: 3 }, "Marcus", now).order,
    ).toBe(eligible);
    const activated = applyAction(
      eligible,
      { type: "move", stage: 3 },
      "Adam",
      now,
    ).order;
    expect(activated).toMatchObject({
      stage: 3,
      delivery: "legacy_status",
      deposit,
    });
    expect(activated.msgs.at(-1)).toMatchObject({
      dir: "sys",
      text: "Adam moved Awaiting Deposit → Active Orders.",
      at: now,
    });
    expect(eligible.stage).toBe(2);
  });

  it("records a purchase only from Active Orders and preserves delivery", () => {
    const order = fixture({ stage: 2, agreement: "Signed", deposit });
    expect(
      applyAction(order, { type: "move", stage: 4 }, "Adam", now).order,
    ).toBe(order);
    const active = fixture({
      stage: 3,
      agreement: "Signed",
      deposit,
      delivery: "legacy_status",
    });
    const purchased = applyAction(
      active,
      { type: "move", stage: 4 },
      "Marcus",
      now,
    ).order;
    expect(purchased).toMatchObject({ stage: 4, delivery: "legacy_status" });
    expect(
      applyAction(purchased, { type: "move", stage: 4 }, "Adam", now).order,
    ).toBe(purchased);
    expect(
      applyAction(active, { type: "move", stage: 10 as Stage }, "Adam", now)
        .order,
    ).toBe(active);
  });

  it("allows both staff roles to send the agreement and record a simulated signature in sequence", () => {
    const order = fixture();
    expect(applyAction(order, { type: "sign" }, "Marcus", now).order).toBe(
      order,
    );
    const sent = applyAction(order, { type: "agreement" }, "Marcus", now).order;
    expect(sent).toMatchObject({ agreement: "Sent", rush: false });
    expect(sent.msgs.slice(-2).map((message) => message.at)).toEqual([
      now,
      now,
    ]);
    expect(applyAction(sent, { type: "agreement" }, "Adam", now).order).toBe(
      sent,
    );
    const signed = applyAction(sent, { type: "sign" }, "Marcus", now).order;
    expect(signed.agreement).toBe("Signed");
    expect(applyAction(signed, { type: "agreement" }, "Adam", now).order).toBe(
      signed,
    );
    expect(applyAction(signed, { type: "sign" }, "Marcus", now).order).toBe(
      signed,
    );
  });

  it("allows only Adam to confirm a valid deposit once", () => {
    const order = fixture();
    const action = {
      type: "deposit",
      amount: "2500",
      date: "2026-12-22",
    } as const;
    expect(applyAction(order, action, "Marcus", now)).toEqual({
      order,
      status: "Only Adam can confirm a deposit.",
    });
    for (const amount of [
      "",
      "-1",
      "0.99",
      "1.005",
      "Infinity",
      "0x10",
      "abc",
    ]) {
      expect(applyAction(order, { ...action, amount }, "Adam", now).order).toBe(
        order,
      );
    }
    for (const date of ["", "tomorrow", "2026-02-30", "2026-13-01"]) {
      expect(applyAction(order, { ...action, date }, "Adam", now).order).toBe(
        order,
      );
    }
    const confirmed = applyAction(order, action, "Adam", now).order;
    expect(confirmed.deposit).toEqual(deposit);
    expect(confirmed.msgs.at(-1)).toMatchObject({
      text: "Adam confirmed the deposit.",
      at: now,
    });
    expect(
      applyAction(confirmed, { ...action, amount: "3500" }, "Adam", now).order,
    ).toBe(confirmed);
  });

  it("edits supported fields without allowing a caller to bypass workflow gates", () => {
    const order = fixture();
    Object.freeze(order);
    Object.freeze(order.alts);
    Object.freeze(order.msgs);
    const alts = ["Nissan Laurel"];
    const fields = {
      name: "John K.",
      alts,
      selected: "White Chaser",
      stage: 4,
      deposit,
      agreement: "Signed",
      rush: false,
      archived: "Injected",
      ready: true,
      delivery: "Injected",
      id: 99,
      msgs: [],
    } as Edits;
    const updated = applyAction(
      order,
      { type: "edit", fields },
      "Marcus",
      now,
    ).order;
    expect(updated).toMatchObject({
      ...order,
      name: "John K.",
      alts,
      selected: "White Chaser",
    });
    expect(updated.alts).not.toBe(alts);
    expect(order.alts).toEqual(["Toyota Mark II Tourer V"]);
    expect(blocker(updated, 3, "Adam")).toContain(
      "a signed agreement and a confirmed deposit",
    );
  });
});

describe("archive and replies", () => {
  it("archives with a reason, blocks workflow changes and manually restores the original stage", () => {
    const order = fixture({ stage: 1, rush: false });
    expect(
      applyAction(order, { type: "archive", reason: " " }, "Marcus", now).order,
    ).toBe(order);
    const archived = applyAction(
      order,
      { type: "archive", reason: "  Waiting until spring  " },
      "Marcus",
      now,
    ).order;
    expect(archived).toMatchObject({
      archived: "Waiting until spring",
      stage: 1,
      rush: false,
    });
    expect(archived.msgs.at(-1)).toMatchObject({
      text: "Marcus archived: Waiting until spring",
      at: now,
    });
    const actions: Action[] = [
      { type: "move", stage: 2 },
      { type: "take" },
      { type: "resume" },
      { type: "agreement" },
      { type: "sign" },
      { type: "read" },
      { type: "resolve" },
      { type: "readiness", ready: true },
      { type: "edit", fields: { name: "Changed" } },
      { type: "send", channel: "Email", text: "Hello" },
      { type: "archive", reason: "Again" },
      { type: "deposit", amount: "2500", date: deposit.date },
    ];
    for (const action of actions)
      expect(applyAction(archived, action, "Adam", now).order).toBe(archived);
    expect(blocker(archived, 2, "Adam")).toContain("Restore");
    const restored = applyAction(
      archived,
      { type: "restore" },
      "Adam",
      now,
    ).order;
    expect(restored).toMatchObject({
      archived: null,
      stage: 1,
      rush: false,
      unread: 1,
    });
    expect(restored.msgs.at(-1)).toMatchObject({
      text: "Adam restored the order.",
      at: now,
    });
  });

  it.each([true, false])(
    "restores an archived customer reply to unreviewed New Leads with rush=%s",
    (rush) => {
      const order = fixture({
        stage: 2,
        archived: "Delayed",
        reviewed: true,
        readBy: "Adam",
        unread: 0,
        rush,
      });
      const replied = applyAction(
        order,
        { type: "reply" },
        "Marcus",
        now,
      ).order;
      expect(replied).toMatchObject({
        archived: null,
        stage: 0,
        reviewed: false,
        readBy: "",
        unread: 1,
        rush,
      });
      expect(replied.msgs.slice(-2)).toEqual([
        {
          who: "John",
          channel: "Email",
          text: "Just checking in. Is there anything new?",
          at: now,
          dir: "in",
        },
        {
          who: "System",
          channel: null,
          text: "Customer replied. Restored to New Leads.",
          at: now,
          dir: "sys",
        },
      ]);
      expect(order.archived).toBe("Delayed");
    },
  );

  it("increments unread on live replies and alternates incoming channels", () => {
    const order = fixture({
      stage: 1,
      reviewed: true,
      readBy: "Adam",
      unread: 2,
      rush: false,
    });
    const first = applyAction(order, { type: "reply" }, "Marcus", now).order;
    expect(first).toMatchObject({
      stage: 1,
      reviewed: true,
      readBy: "Adam",
      unread: 3,
      rush: false,
    });
    expect(first.msgs.at(-1)?.channel).toBe("Email");
    const second = applyAction(first, { type: "reply" }, "Adam", now + 1).order;
    expect(second.msgs.at(-1)).toMatchObject({
      channel: "WhatsApp",
      at: now + 1,
    });
    expect(second.unread).toBe(4);
  });
});

describe("reading, readiness and conversation actions", () => {
  it("records reading for the team and updates readiness and attention independently", () => {
    const order = fixture({ attn: "Wants a callback" });
    const read = applyAction(order, { type: "read" }, "Marcus", now).order;
    expect(read).toMatchObject({
      reviewed: true,
      unread: 0,
      readBy: "Marcus",
      attn: "Wants a callback",
    });
    expect(read.msgs).toBe(order.msgs);
    const ready = applyAction(
      read,
      { type: "readiness", ready: true },
      "Marcus",
      now,
    ).order;
    expect(ready.ready).toBe(true);
    expect(ready.msgs.at(-1)).toMatchObject({
      text: "Marcus marked readiness: Ready to Buy.",
      at: now,
    });
    const resolved = applyAction(
      ready,
      { type: "resolve" },
      "Adam",
      now + 1,
    ).order;
    expect(resolved).toMatchObject({ attn: "", ready: true });
    expect(resolved.msgs.at(-1)).toMatchObject({
      text: "Adam resolved the attention flag.",
      at: now + 1,
    });
    const later = applyAction(
      resolved,
      { type: "readiness", ready: false },
      "Adam",
      now + 2,
    ).order;
    expect(later.ready).toBe(false);
    expect(later.msgs.at(-1)).toMatchObject({
      text: "Adam marked readiness: Not ready yet.",
      at: now + 2,
    });
  });

  it("saves trimmed private notes with no takeover or customer message", () => {
    const order = fixture();
    Object.freeze(order.msgs);
    Object.freeze(order);
    const noted = applyAction(
      order,
      { type: "send", channel: "Note", text: "  Staff only.  " },
      "Marcus",
      now,
    ).order;
    expect(noted.rush).toBe(true);
    expect(noted.msgs.slice(order.msgs.length)).toEqual([
      {
        who: "Marcus",
        channel: null,
        text: "Staff only.",
        at: now,
        dir: "note",
      },
    ]);
    expect(order.msgs).toHaveLength(1);
    expect(
      applyAction(
        noted,
        { type: "send", channel: "Note", text: " " },
        "Marcus",
        now,
      ).order,
    ).toBe(noted);
  });

  it("pauses Rush before the first manual send, without logging duplicate takeovers", () => {
    const order = fixture();
    const sent = applyAction(
      order,
      { type: "send", channel: "Email", text: "  Hello John  " },
      "Marcus",
      now,
    ).order;
    expect(sent.rush).toBe(false);
    expect(sent.msgs.slice(-2)).toEqual([
      {
        who: "System",
        channel: null,
        text: "Marcus took over. Rush paused for this order.",
        at: now,
        dir: "sys",
      },
      {
        who: "Marcus",
        channel: "Email",
        text: "Hello John",
        at: now,
        dir: "out",
      },
    ]);
    const second = applyAction(
      sent,
      { type: "send", channel: "WhatsApp", text: "Another message" },
      "Adam",
      now + 1,
    ).order;
    expect(second.msgs).toHaveLength(sent.msgs.length + 1);
    expect(second.msgs.at(-1)).toMatchObject({
      who: "Adam",
      channel: "WhatsApp",
      at: now + 1,
    });
  });

  it("supports manual takeover and resume with system events", () => {
    const order = fixture();
    const paused = applyAction(order, { type: "take" }, "Adam", now).order;
    expect(paused.rush).toBe(false);
    expect(paused.msgs.at(-1)).toMatchObject({
      text: "Adam took over. Rush paused for this order.",
      at: now,
    });
    expect(applyAction(paused, { type: "take" }, "Adam", now).order).toBe(
      paused,
    );
    const resumed = applyAction(
      paused,
      { type: "resume" },
      "Marcus",
      now + 1,
    ).order;
    expect(resumed.rush).toBe(true);
    expect(resumed.msgs.at(-1)).toMatchObject({
      text: "Marcus resumed Rush.",
      at: now + 1,
    });
    expect(applyAction(resumed, { type: "resume" }, "Marcus", now).order).toBe(
      resumed,
    );
  });
});

describe("search and filters", () => {
  it("matches name, vehicle, alternatives, email and normalized phone numbers", () => {
    const order = fixture();
    for (const query of [
      "  KOWALCHUK ",
      "Chaser",
      "Mark II",
      "JOHN.K@",
      "(204) 555 0101",
      "5550101",
      "",
    ]) {
      expect(matches(order, "all", query)).toBe(true);
    }
    for (const query of [
      "Sambar",
      "Winnipeg",
      "001",
      "2x045550101",
      "@2045550101",
    ]) {
      expect(matches(order, "all", query)).toBe(false);
    }
  });

  it("combines readiness and attention with search for either live or archived orders", () => {
    const order = fixture({ ready: true, archived: "Later" });
    expect(matches(order, "ready", "Chaser")).toBe(true);
    expect(matches(order, "ready", "Jimny")).toBe(false);
    expect(matches(order, "attn", "")).toBe(false);
    expect(matches(fixture({ attn: "Call" }), "attn", "John")).toBe(true);
    expect(matches(fixture(), "ready", "John")).toBe(false);
  });
});
