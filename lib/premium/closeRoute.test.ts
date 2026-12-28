import { afterEach, expect, it, vi } from "vitest";
import { GET, POST } from "@/app/api/premium/billing/close/route";
import { closeDue } from "./billing";

vi.mock("server-only", () => ({}));
vi.mock("./billing", () => ({ closeDue: vi.fn() }));

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetAllMocks();
});

it("acknowledges only authenticated scheduler calls while payment processing is off", async () => {
  vi.stubEnv("CRON_SECRET", "fixture");
  vi.stubEnv("PREMIUM_BILLING_ENABLED", "false");
  const url = "https://example.invalid/api/premium/billing/close";
  expect((await GET(new Request(url))).status).toBe(401);
  const request = new Request(url, {
    headers: { authorization: "Bearer fixture" },
  });
  const response = await GET(request);
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ disabled: true });
  vi.stubEnv("CRON_SECRET", "");
  expect((await POST(request)).status).toBe(401);
  expect(closeDue).not.toHaveBeenCalled();
});
