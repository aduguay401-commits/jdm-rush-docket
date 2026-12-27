import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { invitationAudience, inviteOne, renderInvitation } from "./invitation";
const mock = vi.hoisted(() => ({
  rpc: vi.fn(),
  send: vi.fn(),
  load: vi.fn(),
  map: vi.fn(),
  saved: vi.fn(),
  eligible: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/pipeline/store", () => ({ load: mock.load }));
vi.mock("@/lib/pipeline/mapping", () => ({ mapRecord: mock.map }));
vi.mock("@/lib/supabase/server", () => ({
  createServerClient: () => ({
    rpc: mock.rpc,
    from: () => ({ update: mock.saved }),
  }),
}));
vi.mock("./activation", () => ({ trialAvailable: mock.eligible }));
vi.mock("./weeklyInventory", () => ({ weeklyDestination: () => true }));
vi.mock("./provider", () => ({
  providerWebhookKey: () => true,
  sendWeeklyEmail: mock.send,
}));
vi.mock("./ready", () => ({
  readyUrl: async () => "https://example.test/ready",
}));
const links = {
  offer: "https://example.test/offer",
  ready: "https://example.test/ready",
  stop: "https://example.test/stop",
};
const order = {
  email: "buyer@example.test",
  routing: {
    mode: "live",
    workspace: "nurturing",
    proposed: "nurturing",
    source: "exact_quote",
    signal: "none",
  },
  stage: 0,
  rush: true,
  agreement: "Not sent",
  weekly: {
    search: { make: "Toyota", model: "Chaser", destination: "Winnipeg" },
  },
};
const screen = {
  data: {
    reason: "eligible",
    proof: "proof",
    person: "testPerson",
    basis: "express_permission",
    granted: "2025-01-01",
    evidence: "a".repeat(64),
  },
};
beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://example.test");
  vi.stubEnv("WEEKLY_INVITATION_ENABLED", "false");
  mock.map.mockReturnValue({ order, revision: 1 });
  mock.load.mockResolvedValue([{ row: { id: "candidate" } }]);
  mock.eligible.mockReturnValue(true);
  mock.rpc.mockResolvedValue(screen);
});
afterEach(() => {
  vi.resetAllMocks();
  vi.unstubAllEnvs();
});
async function approve() {
  const report = await invitationAudience();
  vi.stubEnv("WEEKLY_INVITATION_ENABLED", "true");
  vi.stubEnv("WEEKLY_INVITATION_RELEASE", report.release);
  vi.stubEnv("WEEKLY_MAIL_PROVIDER", "resend");
  vi.stubEnv("WEEKLY_RESEND_API_KEY", "re_fixture");
  vi.stubEnv("DEV_MODE", "false");
  return report.rows.flatMap((x) =>
    "fingerprint" in x ? [x.fingerprint] : [],
  );
}
it("reports stable counts without exposing email, tokens, proof or subscribing", async () => {
  const a = await invitationAudience();
  expect(a).toEqual(await invitationAudience());
  expect(a.eligible).toBe(1);
  expect(JSON.stringify(a)).not.toMatch(/buyer|testPerson|proof|example.test/);
  expect(mock.send).not.toHaveBeenCalled();
  expect(
    mock.rpc.mock.calls.every((c) => c[0] === "weekly_invitation_screen"),
  ).toBe(true);
});
it.each([
  { stage: 1 },
  { ready: true },
  { rush: false },
  { deposit: {} },
  { archived: "old" },
  { routing: { ...order.routing, workspace: "sales" } },
  { weekly: { ...order.weekly, trial: { state: "complete" } } },
])("holds protected orders before querying permission %o", async (patch) => {
  mock.map.mockReturnValue({ order: { ...order, ...patch }, revision: 2 });
  expect((await invitationAudience()).eligible).toBe(0);
  expect(mock.rpc).not.toHaveBeenCalled();
});
it("checks affirmative evidence, rejects weak proof, permission missing and changed cohorts", async () => {
  expect(await inviteOne("candidate", [])).toBe("disabled");
  const list = await approve();
  expect(await inviteOne("candidate", [])).toBe("disabled");
  mock.rpc.mockResolvedValueOnce({ data: { ...screen.data, evidence: null } });
  expect(await inviteOne("candidate", list)).toBe("excluded");
  mock.rpc.mockResolvedValueOnce({ data: { reason: "permission_unverified" } });
  expect(await inviteOne("candidate", list)).toBe("excluded");
  mock.map.mockReturnValueOnce({ order, revision: 2 });
  expect(await inviteOne("candidate", list)).toBe("excluded");
  expect(mock.send).not.toHaveBeenCalled();
});
it("suppresses when permission changes at reservation", async () => {
  const list = await approve();
  mock.rpc.mockResolvedValueOnce(screen).mockResolvedValueOnce({ data: null });
  expect(await inviteOne("candidate", list)).toBe("excluded");
  expect(mock.send).not.toHaveBeenCalled();
});
it("sends one mocked invitation only to the reviewed recipient with separate actions", async () => {
  const list = await approve();
  mock.rpc
    .mockResolvedValueOnce(screen)
    .mockResolvedValueOnce({ data: { offer: "offer", stop: "stop" } });
  mock.send.mockResolvedValue({ data: { accepted: [order.email] } });
  const update = {
    eq: vi.fn().mockReturnThis(),
    select: vi.fn().mockReturnThis(),
    single: async () => ({ data: { id: 1 } }),
  };
  mock.saved.mockReturnValue(update);
  expect(await inviteOne("candidate", list)).toBe("sent");
  expect(mock.send).toHaveBeenCalledTimes(1);
  const mail = mock.send.mock.calls[0][0];
  expect(mail.to).toBe(order.email);
  expect(mail.subject).toBe("Still looking for a Toyota Chaser?");
  expect(mail.text).toContain("/nurture/opt-in/offer");
  expect(mail.html).toContain("I’m ready to buy now");
  expect(mail.html).toContain("11 Humboldt");
  expect(mail.listUnsubscribe.url).toContain("/api/nurture/unsubscribe/stop");
});
it("blocks supplier data and unrelated action origins", () => {
  expect(() => renderInvitation("Be Forward", links)).toThrow();
  expect(() =>
    renderInvitation("Chaser", { ...links, offer: "https://other.invalid" }),
  ).toThrow();
});
