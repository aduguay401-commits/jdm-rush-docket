import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PipelineError } from "@/lib/pipeline/contract";

const mock = vi.hoisted(() => ({
  user: vi.fn(), profile: vi.fn(), read: vi.fn(), write: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server-auth", () => ({
  createServerAuthClient: async () => ({
    auth: { getUser: mock.user },
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: mock.profile }) }) }),
  }),
}));
vi.mock("@/lib/pipeline/store", () => ({
  readPipeline: mock.read, writePipeline: mock.write,
}));

import { GET, PATCH } from "./route";

const docketId = "f725731f-9dd2-45c0-830d-49ef32891752";
const change = { docketId, revision: 2, action: { type: "read" } };
function request(body: unknown = change, role = "Marcus") {
  return new Request("http://localhost/api/agent/pipeline", {
    method: "PATCH", headers: { "Content-Type": "application/json", "X-Pipeline-Role": role },
    body: JSON.stringify(body),
  });
}
function login(id: string | null, role: string) {
  mock.user.mockResolvedValue({ data: { user: id ? { id } : null } });
  mock.profile.mockResolvedValue({ data: { role } });
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("DOCKET_PIPELINE_ENABLED", "true");
  vi.stubEnv("PIPELINE_ADAM_USER_ID", "a");
  vi.stubEnv("PIPELINE_MARCUS_USER_ID", "m");
  login("m", "agent");
});
afterEach(() => { vi.unstubAllEnvs(); });

describe("staff pipeline", () => {
  it.each([[null, ""], ["a", "customer"], ["new", "admin"], ["m", "admin"], ["a", "agent"]])(
    "denies unverified identity %s / %s before parsing", async (id, role) => {
      login(id, role!);
      const req = request();
      expect((await PATCH(req)).status).toBe(403);
      expect(req.bodyUsed).toBe(false);
      expect((await GET()).status).toBe(403);
      expect(mock.read).not.toHaveBeenCalled();
      expect(mock.write).not.toHaveBeenCalled();
    });
  it("rejects a draft after the session changes account", async () => {
    login("a", "admin");
    expect((await PATCH(request())).status).toBe(403);
    expect(mock.write).not.toHaveBeenCalled();
  });
  it("keeps the pipeline disabled by default", async () => {
    vi.stubEnv("DOCKET_PIPELINE_ENABLED", undefined);
    expect((await GET()).status).toBe(403);
    expect((await PATCH(request())).status).toBe(403);
    expect(mock.read).not.toHaveBeenCalled();
    expect(mock.write).not.toHaveBeenCalled();
  });
  it.each([
    { type: "sign" }, { type: "agreement" }, { type: "take" }, { type: "reply" },
    { type: "send", channel: "WhatsApp", text: "Hello" },
    { type: "send", channel: "Email", text: "Hello" },
    { type: "edit", fields: { deposit: "paid" } },
    { type: "edit", fields: { alts: [1] } },
    { type: "move", stage: "3" }, { type: "move", stage: -1 },
    { type: "read", actor_role: "Adam" }, { type: "readiness", ready: "false" },
  ])("rejects unsupported or malformed action %j", async action => {
    expect((await PATCH(request({ ...change, action }))).status).toBe(400);
    expect(mock.write).not.toHaveBeenCalled();
  });
  it.each([{ role: "Adam" }, { revision: -1 }, { docketId: "invalid" }])(
    "rejects invalid metadata %j", async extra => {
      expect((await PATCH(request({ ...change, ...extra }))).status).toBe(400);
      expect(mock.write).not.toHaveBeenCalled();
    });
  it.each([{ type: "move", stage: 3 }, { type: "deposit", amount: "500", date: "2026-01-02" }])(
    "reserves %j for Adam", async action => {
      expect((await PATCH(request({ ...change, action }))).status).toBe(403);
      expect(mock.write).not.toHaveBeenCalled();
      login("a", "admin");
      mock.write.mockResolvedValue({ revision: 3 });
      expect((await PATCH(request({ ...change, action }, "Adam"))).status).toBe(200);
      expect(mock.write).toHaveBeenCalledWith(docketId, 2, action, { role: "Adam", id: "a" });
    });
  it("attributes notes to the authenticated agent and returns version conflicts", async () => {
    const action = { type: "send", channel: "Note", text: "Internal only" };
    mock.write.mockRejectedValue(new PipelineError("Refresh", 409));
    const response = await PATCH(request({ ...change, action }));
    expect(response.status).toBe(409);
    expect(mock.write).toHaveBeenCalledWith(docketId, 2, action, { role: "Marcus", id: "m" });
  });
  it("returns private data with no caching and hides storage errors", async () => {
    mock.read.mockResolvedValueOnce([]).mockRejectedValueOnce(new Error("sensitive"));
    const response = await GET();
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(await response.json()).toEqual({ role: "Marcus", records: [] });
    const failure = await GET();
    expect(failure.status).toBe(503);
    expect(await failure.text()).not.toContain("sensitive");
  });
});
