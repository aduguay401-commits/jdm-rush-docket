import { expect, it, vi } from "vitest";
import { staffView } from "./agentView";
import { mentionsSource, withheld } from "./sourcePrivacy";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({
  createServerClient: () => ({ from: () => ({ select: () => ({ in: async () => ({
    data: [{ id: "safe", agent_visible: true }, { id: "secret", agent_visible: false }],
  }) }) }) }),
}));

it("filters the response only, including nested facts, quoted messages and files", async () => {
  const data = { notes: "BE FORWARD", vehicle: "Toyota Supra", approval: { photoId: "secret" },
    routing: { facts: { vehicle: "ASNET2" }, source: "find_my_jdm" },
    msgs: [{text: "Hi",subject: "Re: https://www.beforward.jp", weeklyMatches: ["JRM-145", "CE574016"],
      files: [{ id: "safe", name: "car.jpg" }, {id: "secret", name: "private.jpg"}] }] };
  const original = structuredClone(data);
  expect(await staffView("Marcus", data)).toEqual({
    notes: withheld, vehicle: "Toyota Supra", approval: {},
    routing: {facts:{vehicle:withheld},source:"find_my_jdm"},
    msgs: [{ text:"Hi", subject: withheld, weeklyMatches:["JRM-145",withheld],
      files: [{id:"safe",name:"car.jpg"}],filesHeld:true }],
  });
  expect(await staffView("Adam", data)).toMatchObject(original);
  expect(data).toEqual(original);
});

it("recognizes private references through common encodings", () => {
  for (const input of ["https://imgm.asnet2.com", "BE-FORWARD", "ＡＳＮＥＴ", "as&#110;et",
    "Be%2520Forward", "AS<b>NET</b>", "as\u200bnet", "photo_beforward.jpg"])
    expect(mentionsSource(input), input).toBe(true);
  for (const text of ["JRM-A1123", "Toyota Chaser", "Can this be forwarded?", "has network coverage"])
    expect(mentionsSource(text), text).toBe(false);
});
