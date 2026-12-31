import { afterEach, expect, it, vi } from "vitest";

import { GET, POST } from "@/app/weekly/stop/[token]/route";

const rpc = vi.hoisted(() => vi.fn());
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({
  createServerClient: () => ({ rpc }),
}));

afterEach(() => {
  vi.unstubAllEnvs();
  rpc.mockReset();
});

const token = "22222222-2222-4222-8222-222222222222";
const origin = "https://docket.example.test";

function submit(from: string) {
  const request = new Request("http://localhost:3000/weekly/stop/" + token, {
    method: "POST",
    headers: { origin: from },
  });
  return POST(request, { params: Promise.resolve({ token }) });
}

it("allows the public confirmation through a proxy and rejects unrelated origins", async () => {
  vi.stubEnv("NEXT_PUBLIC_APP_URL", origin);
  expect(await GET().text()).toContain("Unsubscribe");
  expect((await submit("https://other.example.test")).status).toBe(403);
  expect(rpc).not.toHaveBeenCalled();
  rpc.mockResolvedValue({ data: true });
  const response = await submit(origin);
  expect(response.status).toBe(200);
  expect(await response.text()).toContain("You’re unsubscribed");
  expect(rpc).toHaveBeenCalledExactlyOnceWith("premium_unsubscribe", {
    p_token: token,
  });
});

it("does not claim success when cancellation fails", async () => {
  vi.stubEnv("NEXT_PUBLIC_APP_URL", origin);
  rpc.mockResolvedValue({ error: true });
  expect((await submit(origin)).status).toBe(503);
});
