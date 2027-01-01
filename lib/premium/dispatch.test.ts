import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { readPages } from "./history";
import { readyGroups, runDigest } from "./dispatch";
import type { Brief } from "./matching";

const calls = vi.hoisted(() => ({
  send: vi.fn(),
  match: vi.fn(),
  eligible: vi.fn(),
  render: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({
  createServerClient: () => {
    throw Error("Live DB blocked");
  },
}));
vi.mock("@/lib/email", () => ({ sendEmail: calls.send }));
vi.mock("@/lib/nurture/weekly", () => ({ eligible: calls.eligible }));
vi.mock("@/lib/nurture/ready", () => ({
  readyUrl: async (id: string) => "https://test.invalid/ready/" + id,
}));
vi.mock("@/lib/urls", () => ({ getAppBaseUrl: () => "https://test.invalid" }));
vi.mock("./matching", () => ({ matchBriefs: calls.match }));
vi.mock("./digest", () => ({ renderDigest: calls.render }));

const email = "garage@example.test";
const rows = ["Chaser", "Supra"].map((model, i) => ({
  id: "paid" + i,
  customer_id: "owner",
  recipient_email: email,
  docket_id: "docket" + i,
  revision: 1 + i,
  retry_at: null,
  next_run_at: "2027-01-08T15:00:00Z",
  criteria: { make: "Toyota", model, destination: "Winnipeg" },
  created_at: "2026-12-27T15:00:00Z",
  unsubscribe_token: "token" + i,
}));
const trial = {
  started_at: "2026-12-01T00:00:00Z",
  customer_id: "owner",
  search_id: "free",
  docket_id: "trial-docket",
  email,
  delivered: 2,
  lead_saved_searches: { anchor_ref: "quote" },
};
const search = { make: "Nissan", model: "Skyline", destination: "Winnipeg" };

function fixture() {
  const state = {
    reserved: false,
    open: false,
    locked: false,
    unsubscribed: false,
    declineClaim: false,
    veto: false,
    gateError: false,
    finishError: false,
    finishThrew: false,
    lease: true,
    disabled: false,
  };
  const rpc = vi.fn(async (name: string, args: Record<string, unknown>) => {
    if (name === "lease_free_trial")
      return { data: state.lease ? "lease" : null };
    if (name === "claim_digest") {
      if (state.reserved || state.declineClaim) return { data: false };
      state.reserved = true;
      state.open = true;
      return { data: true };
    }
    if (name === "check_digest_dispatch") {
      if (state.gateError) return { error: "offline", data: null };
      if (state.veto) state.open = false;
      return { data: !state.veto };
    }
    if (name === "finish_digest") {
      if (state.finishThrew) throw Error("lost connection");
      state.open = state.finishError || !args.p_ok;
      return state.finishError
        ? { data: null, error: "timeout" }
        : { data: true };
    }
    throw Error("Unexpected RPC " + name);
  });
  const from = vi.fn((table: string) => {
    const data: Record<string, unknown> = {
      customers: {
        auth_user_id: "user",
        first_name: "Test",
        email,
        deleted_at: state.disabled ? "2026-12-01" : null,
      },
      premium_searches: rows.map(({ id }) => ({ id })),
      premium_presentations: [
        { message_id: "paid-1", snapshot: { ref: "oldPaid" }, favourite: true },
      ],
      nurture_email_sends: [{ message_id:"trial-1", inventory_refs: [{ ref: "oldTrial" }] }, { message_id:"paid-1", inventory_refs:[{ ref:"combined" }] }, {message_id:"invite", inventory_refs:[]}],
      weekly_suppressions: state.unsubscribed ? { email } : null,
      premium_dispatches: state.open ? [{ status: "uncertain" }] : [],
    };
    if (!(table in data)) throw Error("Unexpected table " + table);
    const chain = {
      lte() {
        return this;
      },
      order() {
        return this;
      },
      range(start: number, end: number) {
        return { data: (data[table] as unknown[]).slice(start, end + 1) };
      },
      select() {
        return this;
      },
      eq() {
        return this;
      },
      in() {
        return this;
      },
      or() {
        return this;
      },
      limit() {
        return this;
      },
      single() {
        return { data: data[table] };
      },
      maybeSingle() {
        return { data: data[table] };
      },
      update(patch: Record<string, unknown>) {
        if (patch.retry_at && state.locked) data[table] = null;
        return this;
      },
      then(resolve: (value: unknown) => void) {
        resolve({ data: data[table] });
      },
    };
    return chain;
  });
  return {
    state,
    rpc,
    from,
    db: { from, rpc } as unknown as Parameters<typeof runDigest>[0],
  };
}
beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2027-01-08T15:00:00Z"));
  vi.stubGlobal(
    "fetch",
    vi.fn(() => {
      throw Error("External traffic blocked");
    }),
  );
  for (const flag of [
    "PREMIUM_ENABLED",
    "PREMIUM_DELIVERY_ENABLED",
    "WEEKLY_RECEIPTS_ENABLED",
    "WEEKLY_DELIVERY_ENABLED",
  ])
    vi.stubEnv(flag, "true");
  vi.stubEnv("WEEKLY_RECEIPTS_SECRET", "a".repeat(32));
  vi.stubEnv("DEV_MODE", "false");
  calls.send.mockResolvedValue({ data: { accepted: [email] }, error: null });
  calls.eligible.mockResolvedValue({ revision: 8, search, email });
  calls.render.mockReturnValue({
    subject: "Digest",
    html: "Summary",
    text: "Summary",
  });
  calls.match.mockImplementation(async (briefs: Brief[]) =>
    briefs.map((brief) => ({
      brief,
      items: Array.from({ length: brief.tier === "trial" ? 3 : 5 }, (_, i) => ({
        snapshot: { reference: brief.id + "-" + i, qualified: true },
        gallery: "private",
        photo: { cid: brief.id + "-" + i },
      })),
    })),
  );
});
afterEach(() => {
  vi.resetAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

it("reserves two paid sections and a final trial in one digest with a single message identity", async () => {
  const { db, rpc } = fixture();
  expect(await runDigest(db, rows, trial)).toBe("sent");
  expect(calls.match).toHaveBeenCalledWith(
    [
      expect.objectContaining({ tier: "premium", id: "paid0" }),
      expect.objectContaining({ tier: "premium", id: "paid1" }),
      expect.objectContaining({
        tier: "trial",
        createdAt: trial.started_at,
        edition: 3,
        nextDate: null,
        anchorRef: "quote",
      }),
    ],
    [{ ref: "oldPaid" }, { ref: "oldTrial" }, { ref:"combined" }],
    [{ ref: "oldPaid" }],
  );
  expect(rpc.mock.calls.map(([name]) => name)).toEqual([
    "lease_free_trial",
    "claim_digest",
    "check_digest_dispatch",
    "finish_digest",
  ]);
  expect(calls.render.mock.calls[0][0].issue).toBe(2);
  expect(calls.render.mock.calls[0][0].readyUrls).toEqual(
    ["docket0", "docket1", "trial-docket"].map(
      (id) => "https://test.invalid/ready/" + id,
    ),
  );
  const claim = rpc.mock.calls[1][1];
  expect(claim.p_sections).toEqual(
    rows.map((r) =>
      expect.objectContaining({
        id: r.id,
        search: r.criteria,
        revision: r.revision,
        items: expect.arrayContaining([
          expect.objectContaining({ reference: r.id + "-4" }),
        ]),
      }),
    ),
  );
  expect(claim.p_trial).toMatchObject({
    lease: "lease",
    revision: 8,
    docket: "trial-docket",
    config: { edition: 3, search },
  });
  expect(calls.send).toHaveBeenCalledTimes(1);
  const sent = calls.send.mock.calls[0][0];
  expect(sent).toMatchObject({
    to: email,
    headers: { "Message-ID": claim.p_message },
    listUnsubscribe: { oneClick: true },
  });
  expect(sent.attachments).toHaveLength(13);
  expect(rpc.mock.invocationCallOrder[2]).toBeLessThan(
    calls.send.mock.invocationCallOrder[0],
  );
  expect(rpc.mock.calls[2][1]).toEqual({ p_message: claim.p_message, p_lease: "lease" });
  expect(rpc.mock.calls[3][1]).toEqual({
    p_message: claim.p_message,
    p_ok: true,
    p_next: "2027-01-15T15:00:00.000Z",
  });
});

it.each(["locked", "unsubscribed", "disabled", "open"] as const)(
  "holds %s before any inventory work",
  async (flag) => {
    const { db, state } = fixture();
    state[flag] = true;
    expect(await runDigest(db, rows)).toBe("skipped");
    expect(calls.match).not.toHaveBeenCalled();
    expect(calls.send).not.toHaveBeenCalled();
  },
);
it("refuses disabled delivery and mixed-account requests before touching storage", async () => {
  const { db, from } = fixture();
  expect(
    await runDigest(db, [rows[0], { ...rows[1], customer_id: "other" }]),
  ).toBe("skipped");
  expect(
    await runDigest(db, rows, { ...trial, email: "other@example.test" }),
  ).toBe("skipped");
  vi.stubEnv("PREMIUM_DELIVERY_ENABLED", "false");
  expect(await runDigest(db, rows)).toBe("skipped");
  expect(from).not.toHaveBeenCalled();
});
it("does not send without an atomic reservation or trial lease", async () => {
  const { db, state } = fixture();
  state.lease = false;
  expect(await runDigest(db, rows, trial)).toBe("skipped");
  state.declineClaim = true;
  expect(await runDigest(db, rows)).toBe("skipped");
  expect(calls.send).not.toHaveBeenCalled();
});
it("does not consume an edition or charge on a source failure", async () => {
  const { db, rpc } = fixture();
  calls.match.mockRejectedValueOnce(Error("Partial results"));
  expect(await runDigest(db, rows, trial)).toBe("failed");
  expect(rpc.mock.calls.map(([name]) => name)).toEqual(["lease_free_trial"]);
  expect(calls.send).not.toHaveBeenCalled();
});
it.each(["SMTP", "finish"] as const)(
  "holds uncertain %s outcome without resending",
  async (reason) => {
    const { db, state, rpc } = fixture();
    if (reason === "SMTP") calls.send.mockRejectedValueOnce(Error("timeout"));
    else state.finishError = true;
    expect(await runDigest(db, rows)).toBe("unknown");
    expect(rpc.mock.calls[2][1].p_ok).toBe(reason === "finish");
    expect(await runDigest(db, rows)).toBe("skipped");
    expect(calls.send).toHaveBeenCalledTimes(1);
  },
);
it("rejects concurrent attempts that lose the reservation", async () => {
  const { db } = fixture();
  expect(
    (await Promise.all([runDigest(db, rows), runDigest(db, rows)])).sort(),
  ).toEqual(["sent", "skipped"]);
  expect(calls.send).toHaveBeenCalledTimes(1);
});
it("keeps previous vehicles beyond the server cap and fails closed on incomplete history", async () => {
  const records = Array.from({ length: 1250 }, (_, i) => i);
  const history = await readPages(async (start, end) => ({
    data: records.slice(start, Math.min(end + 1, start + 78)),
    error: null,
  }));
  expect(history).toEqual(records);
  await expect(
    readPages(async (start) =>
      start ? { data: null, error: "network" } : { data: [1], error: null },
    ),
  ).rejects.toThrow();
});
it("holds a thrown finish result for reconciliation", async () => {
  const { db, state } = fixture();
  state.finishThrew = true;
  expect(await runDigest(db, rows)).toBe("unknown");
  expect(await runDigest(db, rows)).toBe("skipped");
  expect(calls.send).toHaveBeenCalledTimes(1);
});
it("blocks trial from a different owner at the same email", async () => {
  const { db, from } = fixture();
  expect(await runDigest(db, rows, { ...trial, customer_id: "stranger" })).toBe(
    "skipped",
  );
  expect(from).not.toHaveBeenCalled();
});
it("skips a pending trial and a leased sibling, then yields distinct accounts", async () => {
  const waiting = "trial@example.test",
    locked = "locked@example.test";
  const db = {
    from(table: string) {
      let filter = "";
      return {
        eq(key: string, v: string) {
          if (key === "email" || key === "recipient_email") filter = v;
          return this;
        },
        select() {
          return this;
        },
        order() {
          return this;
        },
        gt() {
          return this;
        },
        lte() {
          return this;
        },
        or() {
          return this;
        },
        range() {
          return this;
        },
        maybeSingle() {
          expect(table).toBe("weekly_trials");
          return { data: filter === waiting ? { search_id: "trial" } : null };
        },
        returns() {
          return {
            data: filter
              ? rows.map((r, i) => ({
                  ...r,
                  recipient_email: filter,
                  retry_at:
                    filter === locked && i ? "2027-01-09T09:00:00Z" : null,
                }))
              : [waiting, locked, email, email, "more@example.test"].map(
                  (recipient_email) => ({ ...rows[0], recipient_email }),
                ),
          };
        },
      };
    },
  } as unknown as Parameters<typeof runDigest>[0];
  const groups = [];
  for await (const group of readyGroups(
    db,
    new Date().toISOString(),
    Date.now() + 500,
  ))
    groups.push(group[0].recipient_email);
  expect(groups).toEqual([email, "more@example.test"]);
});

it.each([true, false])("holds a reserved digest on a late stop, trial included %s", async (mixed) => {
  const { db, rpc, state } = fixture();
  state.veto = true;
  expect(await runDigest(db, rows, mixed ? trial : undefined)).toBe("skipped");
  expect(rpc).toHaveBeenLastCalledWith("check_digest_dispatch", {
    p_message: expect.stringMatching(/^<premium-/),
    p_lease: mixed ? "lease" : null,
  });
  expect(calls.send).not.toHaveBeenCalled();
  expect(state.open).toBe(false);
});

it("holds a failed final check for review without risking a resend", async () => {
  const { db, state } = fixture();
  state.gateError = true;
  expect(await runDigest(db, rows)).toBe("unknown");
  expect(await runDigest(db, rows)).toBe("skipped");
  expect(calls.send).not.toHaveBeenCalled();
});
