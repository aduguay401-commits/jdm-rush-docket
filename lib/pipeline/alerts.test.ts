import { afterEach, beforeEach, expect, it, vi } from "vitest";

import config from "../../vercel.json";
import { GET } from "@/app/api/cron/handover-alerts/route";
import AlertPage from "@/app/agent/alert/[token]/page";
import { alertStatuses, dispatchAlerts } from "./alerts";
import { alertPath } from "./alertsPath";

const mocks = vi.hoisted(() => ({
  rpc: vi.fn(), update: vi.fn(), select: vi.fn(), eq: vi.fn(), single: vi.fn(), order: vi.fn(), range: vi.fn(),
  maybeSingle: vi.fn(), from: vi.fn(), read: vi.fn(), send: vi.fn(), auth: vi.fn(), actor: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({ createServerClient: () => mocks }));
vi.mock("@/lib/email", () => ({ sendEmail: mocks.send }));
vi.mock("./store", () => ({ readOrder: mocks.read }));
vi.mock("@/lib/admin/auth", () => ({ getCurrentUserRole: mocks.auth }));
vi.mock("./access", () => ({ pipelineActor: mocks.actor }));
vi.mock("next/navigation", () => ({
  redirect: (path: string) => { throw new Error(path); },
  notFound: () => { throw new Error("404"); },
}));

const token = "12345678-1234-4321-9876-ab1234567890";
const id = "67345678-1234-4321-9876-ab1234567890";
const job = { alert_id: token, lead_id: id, attempt: 1, reason: "Deposit instructions" };
const order = { name: "<Buyer>", city: "Winnipeg", vehicle: "Chaser\r\nTest", ready: true, rush: false, archived: null };
const open = () => AlertPage({ params: Promise.resolve({ token }) });
beforeEach(() => {
  for (const key of ["DOCKET_PIPELINE_ENABLED", "HANDOVER_EMAIL_ENABLED"]) vi.stubEnv(key, "true");
  for (const key of ["SMTP_USER", "SMTP_PASS", "CRON_SECRET"]) vi.stubEnv(key, "fixture");
  vi.stubEnv("PIPELINE_QUALIFICATION_MODE", "live");
  vi.stubEnv("PIPELINE_QUALIFICATION_FROM", "2026-01-01T00:00:00Z");
  vi.stubEnv("PIPELINE_COMMS_ENABLED", "true");
  vi.stubEnv("DEV_MODE", "false");
  vi.stubEnv("VERCEL_ENV", undefined);
  vi.resetAllMocks();
  for (const method of ["from", "select", "eq", "update", "order"] as const) mocks[method].mockReturnValue(mocks);
  mocks.rpc.mockResolvedValueOnce({ data: [job] }).mockResolvedValue({ data: [] });
  mocks.read.mockResolvedValue(order);
  mocks.single.mockResolvedValue({ data: { id: token } });
  mocks.auth.mockResolvedValue({ user: {} });
  mocks.actor.mockResolvedValue({ role: "Adam" });
});
afterEach(() => vi.unstubAllEnvs());

it.each([
  ["HANDOVER_EMAIL_ENABLED", undefined], ["PIPELINE_QUALIFICATION_MODE", "observe"],
  ["PIPELINE_QUALIFICATION_FROM", undefined], ["PIPELINE_COMMS_ENABLED", "false"],
  ["DOCKET_PIPELINE_ENABLED", "false"], ["DEV_MODE", "true"], ["VERCEL_ENV", "preview"],
])("does not claim alerts when %s blocks delivery", async (key, value) => {
  vi.stubEnv(key, value);
  expect(await dispatchAlerts()).toEqual({ enabled: false });
  expect(mocks.rpc).not.toHaveBeenCalled();
});

it("only the successful claimant notifies Adam, with a safe opaque deep link", async () => {
  await Promise.all([dispatchAlerts(), dispatchAlerts()]);
  expect(mocks.send).toHaveBeenCalledTimes(1);
  const mail = mocks.send.mock.calls[0][0];
  expect(mail.to).toBe("adam@jdmrushimports.ca");
  expect(mail.cc).toBeUndefined();
  expect(mail.subject).toBe("Ready to Buy — Chaser Test");
  expect(mail.html).toContain("&lt;Buyer&gt;");
  expect(mail.html).toContain("https://docket.jdmrushimports.ca/agent/alert/" + token);
  expect(mail.text).not.toContain(id);
  expect(mocks.update).toHaveBeenCalledWith(expect.objectContaining({ status: "sent" }));
  expect(mocks.eq).toHaveBeenCalledWith("attempts", 1);
  expect(mocks.eq).toHaveBeenCalledWith("status", "sending");
});

it.each([{ ready: false }, { archived: "closed" }, { rush: true }])("cancels a stale handover %j", async patch => {
  mocks.read.mockResolvedValue({ ...order, ...patch });
  expect(await dispatchAlerts()).toMatchObject({ cancelled: 1 });
  expect(mocks.send).not.toHaveBeenCalled();
});

it("retries explicit SMTP rejections only, never blindly repeats an uncertain send", async () => {
  mocks.send.mockRejectedValueOnce(Object.assign(new Error(), { responseCode: 451 })).mockRejectedValueOnce(new Error());
  mocks.rpc.mockReset().mockResolvedValueOnce({ data: [job] })
    .mockResolvedValueOnce({ data: [{ ...job, alert_id: id }] }).mockResolvedValue({ data: [] });
  expect(await dispatchAlerts()).toMatchObject({ unknown: 1, failed: 1 });
});

it("only permits a local return path from a validated receipt ID", async () => {
  for (const bad of ["//attacker", token + "/../../", token + "\n", "", null]) expect(alertPath(bad)).toBeNull();
  mocks.auth.mockResolvedValueOnce({ user: null });
  await expect(open()).rejects.toThrow("/agent/login?alert=" + token);
  mocks.actor.mockResolvedValueOnce({ role: "Marcus" });
  mocks.maybeSingle.mockResolvedValueOnce({data:{docket_id:id,recipient:"Adam"}});
  await expect(open()).rejects.toThrow("404");
  expect(mocks.eq).toHaveBeenCalledWith("id",token);
  mocks.maybeSingle.mockResolvedValueOnce({ data: { docket_id: id } }).mockResolvedValueOnce({ data: null });
  await expect(open()).rejects.toThrow("/agent/pipeline?focus=" + id);
  await expect(open()).rejects.toThrow("/agent/pipeline?focus=missing");
});

it("reads only the most recent delivery status per docket, including page boundaries", async () => {
  mocks.range.mockResolvedValueOnce({ data: [{ docket_id: id, status: "sent" }], count: 2 })
    .mockResolvedValueOnce({ data: [{ docket_id: id, status: "unknown" }], count: 2 });
  expect((await alertStatuses()).get(id)).toBe("unknown");
});

it("schedules one daily fallback and requires cron authorization", async () => {
  const path = "/api/cron/handover-alerts";
  expect(config.crons.filter(c => c.path === path)).toEqual([{ path, schedule: "15 14 * * *" }]);
  const url = "http://localhost" + path;
  expect((await GET(new Request(url))).status).toBe(401);
  expect(mocks.rpc).not.toHaveBeenCalled();
  const response = await GET(new Request(url, { headers: { authorization: "Bearer fixture" } }));
  expect(await response.json()).toMatchObject({ sent: 1 });
});

it.each([undefined, "false"])("suppresses Marcus email with flag %s, keeping the dashboard alert", async flag => {
  vi.stubEnv("HANDOVER_MARCUS_EMAIL_ENABLED", flag);
  vi.stubEnv("MARCUS_EMAIL", "marcus@example.test");
  mocks.rpc.mockReset().mockResolvedValueOnce({ data: [{ ...job, returning_customer: true, recipient: "Marcus" }] })
    .mockResolvedValue({ data: [] });
  mocks.read.mockResolvedValue({ ...order, ready: false, routing: { returnTo: "Marcus" } });
  expect(await dispatchAlerts()).toMatchObject({ sent: 0, cancelled: 1 });
  expect(mocks.send).not.toHaveBeenCalled();
  expect(mocks.update).toHaveBeenCalledWith(expect.objectContaining({ status: "cancelled" }));
});

it("emails a returning customer alert only to Marcus and checks login ownership",async()=>{
  vi.stubEnv("HANDOVER_MARCUS_EMAIL_ENABLED", "true");
  vi.stubEnv("MARCUS_EMAIL","marcus@example.test");
  mocks.rpc.mockReset().mockResolvedValueOnce({data:[{...job,returning_customer:true,recipient:"Marcus"}]}).mockResolvedValue({data:[]});
  mocks.read.mockResolvedValue({...order,ready:false,routing:{returnTo:"Marcus"}});
  expect(await dispatchAlerts()).toMatchObject({sent:1});
  expect(mocks.send.mock.calls[0][0]).toMatchObject({to:"marcus@example.test",subject:"Returning customer — Chaser Test"});
  mocks.maybeSingle.mockResolvedValue({data:{docket_id:id,recipient:"Marcus"}});
  await expect(open()).rejects.toThrow("404");
  mocks.actor.mockResolvedValue({role:"Marcus"});
  await expect(open()).rejects.toThrow("/agent/pipeline?focus="+id);
});

it("briefs Adam on the actual contact preference without disclosing private sources",async()=>{
  mocks.read.mockResolvedValue({...order,attn:"Ready now",phone:"+12045550101",
    intake:{contact:"Phone call",when:"5pm <local>",budget:"Under $10,000"},
    routing:{signal:"ready",reason:"Ready now"},msgs:[{dir:"in",text:"ASNET details"}]});
  expect(await dispatchAlerts()).toMatchObject({sent:1});
  const mail=mocks.send.mock.calls[0][0];
  expect(mail.text).toMatch(/Under \$10,000[\s\S]*Phone call[\s\S]*5pm[\s\S]*Call the customer/);
  expect(mail.html).toContain("&lt;local&gt;");
  expect(mail.text+mail.html).not.toContain("ASNET");
});
