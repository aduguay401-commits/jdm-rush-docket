import { expect, it } from "vitest";
import { optOutScope } from "./optOut";

it.each(["STOP", "Please stop messaging me", "Do not contact me", "unsubscribe", "Remove me please"])
  ("detects opt-out %s", text => expect(optOutScope(text)).toBe(true));
it.each(["No more emails please", "Please stop emailing me", "Don't email me"])
  ("limits withdrawal to email for %s", text => expect(optOutScope(text)).toBe("email"));
it.each(["Stop by your office tomorrow?", "Can you stop at the port?", "Yes\n> STOP"])
  ("ignores unrelated text %s", text => expect(optOutScope(text)).toBeUndefined());
