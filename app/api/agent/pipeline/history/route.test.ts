import { afterEach, beforeEach, expect, it, vi } from "vitest";

const mock = vi.hoisted(() => ({
  user: vi.fn(),
  profile: vi.fn(),
  read: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server-auth", () => ({
  createServerAuthClient: async () => ({
    auth: { getUser: mock.user },
    from: () => ({
      select: () => ({ eq: () => ({ maybeSingle: mock.profile }) }),
    }),
  }),
}));
vi.mock("@/lib/pipeline/readHistory", () => ({ readHistory: mock.read }));
import { GET } from "./route";

const id = "73c9ea47-5eed-437e-a0e1-21b7bbc6aa2e";
const req = (key = id) =>
  GET(new Request("http://localhost/api/agent/pipeline/history?id=" + key));
function login(uid: string, role: string) {
  mock.user.mockResolvedValue({ data: { user: uid ? { id: uid } : null } });
  mock.profile.mockResolvedValue({ data: { role } });
}
beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("DOCKET_PIPELINE_ENABLED", "true");
  vi.stubEnv("PIPELINE_ADAM_USER_ID", "a");
  vi.stubEnv("PIPELINE_MARCUS_USER_ID", "m");
});
afterEach(() => vi.unstubAllEnvs());
it.each([
  ["", ""],
  ["a", "customer"],
  ["m", "admin"],
  ["other", "agent"],
])("denies unmapped staff %s %s", async (uid, role) => {
  login(uid, role);
  expect((await req()).status).toBe(403);
  expect(mock.read).not.toHaveBeenCalled();
});
it.each([
  ["a", "admin"],
  ["m", "agent"],
])("loads only the selected record for %s", async (uid, role) => {
  login(uid, role);
  expect((await req("invalid")).status).toBe(400);
  expect(mock.read).not.toHaveBeenCalled();
  mock.read
    .mockResolvedValueOnce({ messages: [], partial: false })
    .mockResolvedValueOnce(null)
    .mockRejectedValueOnce(new Error("private"));
  const res = await req();
  expect(res.headers.get("cache-control")).toContain("no-store");
  expect(res.status).toBe(200);
  expect(mock.read).toHaveBeenCalledWith(id);
  expect((await req()).status).toBe(404);
  expect((await req()).status).toBe(503);
});
