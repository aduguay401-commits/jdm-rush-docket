import { afterEach, beforeEach, expect, it, vi } from "vitest";

const mock = vi.hoisted(() => ({
  user: vi.fn(), profile: vi.fn(), read: vi.fn(), change: vi.fn(), from: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server-auth", () => ({
  createServerAuthClient: async () => ({
    auth: { getUser: mock.user },
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: mock.profile }) }) }),
  }),
}));
vi.mock("@/lib/supabase/server", () => ({
  createServerClient: () => ({ from: mock.from }),
}));
vi.mock("@/lib/nurture/consent", () => ({
  getConsentRequestMeta: () => ({}), changePermission: mock.change,
}));
import { POST } from "./route";

const docketId = "f725731f-9dd2-45c0-830d-49ef32891752";
function request(body: unknown = { docketId }, role = "Adam") {
  return new Request("https://example.test/api/agent/pipeline/weekly/cancel", {
    method: "POST", headers: { "Content-Type": "application/json", "X-Pipeline-Role": role },
    body: JSON.stringify(body),
  });
}

beforeEach(() => {
  vi.resetAllMocks();
  for (const name of ["DOCKET_PIPELINE_ENABLED", "PIPELINE_COMMS_ENABLED", "WEEKLY_MATCHES_ENABLED", "WEEKLY_TRIALS_ENABLED"])
    vi.stubEnv(name, "true");
  vi.stubEnv("PIPELINE_ADAM_USER_ID", "a");
  vi.stubEnv("PIPELINE_MARCUS_USER_ID", "m");
  mock.user.mockResolvedValue({ data: { user: { id: "a" } } });
  mock.profile.mockResolvedValue({ data: { role: "admin" } });
  mock.from.mockReturnValue({ select: () => ({ eq: () => ({ in: () => ({ maybeSingle: mock.read }) }) }) });
  mock.read.mockResolvedValue({data: {email:"buyer@example.test",
    dockets: {customer_email:"buyer@example.test",marketing_unsubscribe_token:"private"}}});
});
afterEach(() => vi.unstubAllEnvs());

it.each([[null, ""], ["m", "agent"], ["a", "customer"], ["other", "admin"]])(
  "denies identity %s before parsing or database writes", async (id, role) => {
    mock.user.mockResolvedValue({ data: { user:id ? {id} : null } });
    mock.profile.mockResolvedValue({ data: {role} });
    const req = request();
    expect((await POST(req)).status).toBe(403);
    expect(req.bodyUsed).toBe(false);
    expect(mock.from).not.toHaveBeenCalled();
    expect(mock.change).not.toHaveBeenCalled();
  });

it("rejects stale accounts, forged tokens, invalid IDs, and disabled trials", async () => {
  expect((await POST(request(undefined,"Marcus"))).status).toBe(403);
  expect((await POST(request({docketId,token:"x"}))).status).toBe(400);
  expect((await POST(request({docketId:"invalid"}))).status).toBe(400);
  vi.stubEnv("WEEKLY_TRIALS_ENABLED","false");
  expect((await POST(request())).status).toBe(403);
  expect(mock.from).not.toHaveBeenCalled();
});

it("does not suppress a changed address", async () => {
  mock.read.mockResolvedValue({data:{ email:"x", dockets:{customer_email:"z"} }});
  expect((await POST(request())).status).toBe(409);
  expect(mock.change).not.toHaveBeenCalled();
});

it("withdraws the saved address and never returns private tokens", async () => {
  mock.change.mockResolvedValue({docket:{marketing_unsubscribed_at:"today"},savedSearch:{active:false}});
  expect(await (await POST(request())).json()).toEqual({success:true});
  expect(mock.change).toHaveBeenCalledWith("private",{},false,"weekly_staff_cancel");
  mock.change.mockResolvedValue(null);
  expect((await POST(request())).status).toBe(503);
});
