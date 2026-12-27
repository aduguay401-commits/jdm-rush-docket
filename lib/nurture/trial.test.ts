import { expect, it } from "vitest";
import { nextFriday } from "./trial";

it.each([
  ["2026-12-24T14:00Z", "2027-01-01T15:00Z"],
  ["2026-12-22T15:00Z", "2026-12-25T15:00Z"],
  ["2026-12-22T15:00:01Z", "2027-01-01T15:00Z"],
  ["2026-03-06T15:00Z", "2026-03-13T14:00Z"],
  ["2026-10-30T14:00Z", "2026-11-06T15:00Z"],
])(
  "schedules Winnipeg Fridays at 9am at least 72 hours from %s",
  (now, expected) => {
    expect(nextFriday(new Date(now))).toEqual(new Date(expected));
  },
);
