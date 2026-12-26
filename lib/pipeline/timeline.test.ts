import { expect, it } from "vitest";
import { emailPreview, timeline } from "./timeline";
import type { Message } from "./types";

it("merges dates without changing eligibility, staff notes or the underlying message order", () => {
  const reply: Message = {
    channel: "Email",
    dir: "in",
    at: 10,
    who: "Buyer",
    text: "Yes",
    messageId: "Email:a",
  };
  const note: Message = {
    channel: "Note",
    dir: "note",
    at: 20,
    who: "Adam",
    text: "Internal",
  };
  const live = [note, reply];
  const result = timeline(live, [
    { ...reply, at: 5, text: "Duplicate" },
    { ...reply, channel: "SMS", messageId: "SMS:a", at: 8 },
    { ...reply, messageId: "Email:b", at: 11 },
    { ...reply, messageId: "Email:c", at: NaN },
  ]);
  expect(result.map((m) => m.messageId)).toEqual([
    "SMS:a",
    "Email:a",
    "Email:b",
    undefined,
  ]);
  expect(live).toEqual([note, reply]);
  expect(result[1]).toBe(reply);
});
it("collapses quote chains and long emails without shortening short replies", () => {
  expect(emailPreview("Yes!\n\nOn Friday the team wrote:\n> Earlier")).toBe(
    "Yes!",
  );
  expect(emailPreview("Hello")).toBe("Hello");
  expect(emailPreview("Z".repeat(500))).toHaveLength(238);
});
