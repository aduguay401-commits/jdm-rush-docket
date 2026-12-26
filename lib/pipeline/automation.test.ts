import { afterEach, beforeEach, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const read = vi.hoisted(() => vi.fn());
vi.mock("./store", () => ({ readOrder: read }));
import { automationState } from "./automation";

const email = "buyer@example.test";
const order = { rush: true, email, stage: 1, archived: null };

beforeEach(() => {
  vi.stubEnv("DOCKET_PIPELINE_ENABLED", "true");
  vi.stubEnv("PIPELINE_COMMS_ENABLED", "true");
  read.mockReset();
});
afterEach(() => { vi.unstubAllEnvs(); });

it("leaves the existing schedulers alone before integration", async () => {
  vi.stubEnv("PIPELINE_COMMS_ENABLED", undefined);
  expect(await automationState("id", email, "matches")).toBe("allow");
  expect(read).not.toHaveBeenCalled();
});

it.each(["matches", "follow-up"] as const)("checks %s again after takeover", async kind => {
  read.mockResolvedValueOnce(order).mockResolvedValueOnce({ ...order, rush: false });
  expect(await automationState("id", email, kind)).toBe("allow");
  expect(await automationState("id", email, kind)).toBe("pause");
  read.mockRejectedValueOnce(new Error("offline"));
  expect(await automationState("id", email, kind)).toBe("defer");
  read.mockResolvedValueOnce({ ...order, stage: 3 });
  expect(await automationState("id", email, kind)).toBe("pause");
  read.mockResolvedValueOnce(order);
  expect(await automationState("id", "someone@example.test", kind)).toBe("pause");
});

it("ordinary archive leaves opted-in matches independent from follow-ups", async () => {
  read.mockResolvedValue({ ...order, archived: "Later" });
  expect(await automationState("id", email, "matches")).toBe("allow");
  expect(await automationState("id", email, "follow-up")).toBe("pause");
});

it("blocks legacy nurture follow-ups without changing a subscribed search", async () => {
  read.mockResolvedValue({ ...order, routing: { mode: "live", workspace: "nurturing", source: "exact_quote" } });
  expect(await automationState("id", email, "follow-up")).toBe("pause");
  expect(await automationState("id", email, "matches")).toBe("allow");
  read.mockResolvedValue({ ...order, routing: { mode: "observe", workspace: "sales", source: "exact_quote" } });
  expect(await automationState("id", email, "follow-up")).toBe("allow");
});

it("keeps independently subscribed weekly delivery available on a live human takeover",async()=>{
  read.mockResolvedValue({...order,rush:false,routing:{mode:"live",workspace:"sales"}});
  expect(await automationState("id",email,"matches")).toBe("allow");
  expect(await automationState("id",email,"follow-up")).toBe("pause");
});

it("pauses matches and follow-ups after an explicit opt-out even if staff resume Rush", async () => {
  read.mockResolvedValue({...order,routing:{mode:"live",workspace:"sales",optedOut:true}});
  for (const kind of ["matches", "follow-up"] as const)
    expect(await automationState("id",email,kind)).toBe("pause");
});
