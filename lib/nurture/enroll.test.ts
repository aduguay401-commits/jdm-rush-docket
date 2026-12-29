import { afterEach, beforeEach, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
vi.mock("./activation", () => ({
  trialAvailable: () => process.env.TEST_AVAILABLE === "true",
}));
vi.mock("./ready", () => ({
  readyUrl: async () => "https://docket.example/ready/test",
}));
import { formChoice, receiptAction } from "./enroll";

const req = (secret = "fixture", type = "application/json") =>
  new Request("https://example.test", {
    headers: { "x-intake-proxy-secret": secret, "content-type": type },
  });
const choice = {
  weekly_matches_action: "trial",
  weekly_matches_version: "weekly-free-v1",
  marketing_consent: true,
};
beforeEach(() => {
  vi.stubEnv("TEST_AVAILABLE", "true");
  vi.stubEnv("INTAKE_PROXY_SECRET", "fixture");
});
afterEach(() => vi.unstubAllEnvs());
it.each([false, "true", "yes", 1, {}, null, undefined])(
  "ignores non-consent %j",
  (value) => {
    expect(
      formChoice(req(), { ...choice, marketing_consent: value }),
    ).toBeNull();
  },
);
it("requires a deliberate action, trusted form and current version", async () => {
  expect(formChoice(req(), choice)?.action).toBe("trial");
  expect(
    formChoice(req(), { ...choice, weekly_matches_action: "request_only" })
      ?.action,
  ).toBe("request_only");
  expect(formChoice(req(), { marketing_consent: true })).toBeNull();
  expect(
    formChoice(req(), { ...choice, weekly_matches_version: "old" }),
  ).toBeNull();
  expect(formChoice(req("wrong"), choice)).toBeNull();
  expect(formChoice(req("fixture", "text/plain"), choice)).toBeNull();
  expect(formChoice(req(), choice, true)).toBeNull();
  expect((await receiptAction("1", "example@example.test")).html).toContain(
    "ready to buy",
  );
  vi.stubEnv("TEST_AVAILABLE", "false");
  expect(formChoice(req(), choice)).toBeNull();
  expect((await receiptAction("1", "example@example.test")).html).toBe("");
});

it("requires both the authorized website session and the exact pilot mailbox", async () => {
  const secret = "a".repeat(64);
  const email = "pilot@example.test";
  vi.stubEnv("DOCKET_PIPELINE_ENABLED", "true");
  vi.stubEnv("PIPELINE_COMMS_ENABLED", "true");
  vi.stubEnv("WEEKLY_PILOT_TOKEN", secret);
  vi.stubEnv("WEEKLY_PILOT_EMAIL", email);
  const request = req();
  expect(formChoice(request, { ...choice, email })).toBeNull();
  request.headers.set("x-weekly-pilot-token", "b".repeat(64));
  expect(formChoice(request, { ...choice, email })).toBeNull();
  request.headers.set("x-weekly-pilot-token", secret);
  expect(formChoice(request, { ...choice, email: "other@example.test" })).toBeNull();
  expect(formChoice(request, { ...choice, email })?.action).toBe("trial");
  expect((await receiptAction("1", email)).html).toBe("");
  expect((await receiptAction("1", email, true)).html).toContain("ready to buy");
});
