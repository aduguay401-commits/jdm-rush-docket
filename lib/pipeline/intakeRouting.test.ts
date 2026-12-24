import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { routeIntake } from "./intakeRouting";

const db = vi.hoisted(() => ({load:vi.fn(), appendEvent:vi.fn()}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({createServerClient: () => ({})}));
vi.mock("./store", () => db);

const brief = {lead_source:"find_my_jdm",lead_source_detail:{brief_version:"2"},
  timeline:"Ready now", additional_notes:null};
const row = {...brief, id:"11111111-1111-4111-8111-111111111111", status:"new",
  created_at:"2026-02-01T00:00:00Z", vehicle_description:"AWD van"};
beforeEach(() => {
  vi.stubEnv("DOCKET_PIPELINE_ENABLED","true");
  vi.stubEnv("PIPELINE_COMMS_ENABLED","true");
  vi.stubEnv("PIPELINE_QUALIFICATION_MODE","live");
  vi.stubEnv("PIPELINE_QUALIFICATION_FROM","2026-01-01T00:00:00Z");
  db.load.mockResolvedValue([{row, signed:false, events:[]}]);
});
afterEach(() => {vi.unstubAllEnvs(); vi.resetAllMocks();});

it("queues a ready handover once and suppresses the Rush welcome on replay", async () => {
  expect(await routeIntake(row.id,brief)).toEqual({live:true,stop:true});
  const action = db.appendEvent.mock.calls[0][2];
  expect(action).toMatchObject({type:"qualification",origin:"intake",signal:"ready",promote:true});
  db.load.mockResolvedValue([{row,signed:false,events:[{revision:1,actor_role:"Relay",action,
    baseline:{archived:null,stage:0,reviewed:false,rush:false},created_at:row.created_at}]}]);
  expect(await routeIntake(row.id,brief)).toEqual({live:true,stop:true});
  expect(db.appendEvent).toHaveBeenCalledTimes(1);
});

it("does not write or change communication in observation", async () => {
  vi.stubEnv("PIPELINE_QUALIFICATION_MODE","observe");
  expect(await routeIntake(row.id,brief)).toEqual({live:false,stop:false});
  expect(db.load).not.toHaveBeenCalled();
  expect(db.appendEvent).not.toHaveBeenCalled();
});
