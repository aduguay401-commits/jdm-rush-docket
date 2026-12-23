import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const db = vi.hoisted(() => ({ load: vi.fn(), append: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createServerClient: () => ({}) }));
vi.mock("./store", () => ({ load: db.load, appendEvent: db.append }));

import { emailSession, gaps, saveHandoff } from "./handoff";
import { fixtures } from "./fixtures";

const id = "11111111-aaaa-4bbb-8ccc-000000000001";
const session = "emailleadhhhhhhhhzaaaazkbbbzoccczgggggggggggh";

describe("existing LangFlow handoffs", () => {
  it("recognizes only an existing relay session format", () => {
    expect(emailSession(session)).toBe(id);
    expect(emailSession(id)).toBeNull();
    expect(emailSession("emailleadinvalid")).toBeNull();
  });
  it("fills only gaps and preserves intentionally cleared fields", () => {
    const order = { ...fixtures(Date.now())[0], name: "WhatsApp", city: "", timeline: "", vehicle: "Fit" };
    expect(gaps(order, {
      customer_first_name: "Sam", vehicle_make: "Honda", destination_city: "Toronto", timeline: "Now",
    }, new Set(["city"]))).toEqual({ name: "Sam", timeline: "Now" });
  });
  it("rejects a late tool call after staff takeover", async () => {
    db.load.mockResolvedValueOnce([{
      row: { id, status: "new", customer_phone: "+12045550123" }, signed: false,
      events: [{ actor_role: "Adam", revision: 1, action: { type: "take" },
        baseline: { rush: true, stage: 0, reviewed: false, archived: null }, created_at: new Date().toISOString() }],
    }]);
    await expect(saveHandoff("12045550123", { customer_email: "buyer@example.test" })).rejects.toMatchObject({ status: 409 });
    expect(db.append).not.toHaveBeenCalled();
  });
});
