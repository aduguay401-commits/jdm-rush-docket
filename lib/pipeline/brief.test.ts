import { expect, it } from "vitest";
import { attentionBrief, contactPreference } from "./brief";
import { order } from "./fixtures";
import type { Order } from "./types";

const why = "Customer selected “Ready now” on Find My JDM.";
const lead = order({
  id: 2, name: "Test", vehicle: "Chaser", created: 1, phone: "+12045550101",
  ready: true, rush: false, attn: why,
  intake: { contact: "Phone call", when: "5pm", budget: "Under $10,000", timing: "Ready now" },
  routing: { mode: "live", signal: "ready", reason: why, workspace: "sales", proposed: "sales",
    source: "find_my_jdm", engaged: false, facts: {}, missing: [], customerKey: "test" },
});

it("shows the preferred time as entered without creating an appointment", () => {
  const brief = attentionBrief(lead);
  expect(brief.why).toBe(why);
  expect(brief.details.join(" ")).toMatch(/Under \$10,000.*Phone call.*Best time · 5pm/);
  expect(brief.next).toContain("Call the customer");
  expect(contactPreference("other", {})).toEqual({contact:"",when:""});
});

it("keeps operational alerts separate and adapts to changes", () => {
  expect(attentionBrief({...lead,attn:"Review receipt"}).details).toEqual([]);
  expect(attentionBrief({...lead,ready:false}).next).toMatch(/timing/);
  expect(attentionBrief({...lead,rush:true}).next).toMatch(/Rush is active/);
  expect(attentionBrief({...lead,phone:""}).next).toMatch(/contact details/);
  expect(attentionBrief({...lead,routing:{...lead.routing!,optedOut:true}}).next).toMatch(/permissions/);
});

it("uses only the selected vehicle, inbound message and no private staff notes", () => {
  const msgs: Order["msgs"] = [
    {dir:"sys",who:"System",channel:null,at:1,text:"Weekly Japan Matches sent Monday\nCustomer asked about JRM-2\n1. JRM-1 Skyline\n2. JRM-2 Chaser — estimated $23,000 CAD delivered to Winnipeg (listed now, current estimate $23,900)"},
    {dir:"in",who:"Test",channel:"Email",at:1,text:"What is the grade?\n> Quoted text"},
    {dir:"note",who:"Adam",channel:"Note",at:2,text:"private note"},
  ];
  const details = attentionBrief({...lead,msgs}).details.join(" ");
  expect(details).toContain("JRM-2 Chaser — estimated $23,000");
  expect(details).toContain("What is the grade?");
  expect(details).not.toMatch(/Skyline|listed now|Quoted text|private note/);
});

it("directs the returning customer's owner to their latest request", () => {
  const result = attentionBrief({...lead,routing:{...lead.routing!,returnTo:"Adam",signal:"human"}});
  expect(result.next).toContain("previous conversation");
});

it("avoids a stale handover after the routing signal has cleared", () => {
  const brief = attentionBrief({...lead,ready:false,attn:"Ready to Buy · hand over to Adam.",
    routing:{...lead.routing!,signal:"none",reason:""}});
  expect(brief.why).toContain("Not ready yet");
  expect(brief.next).not.toMatch(/Call/);
});

it("uses the customer's own deposit question without implying payment", () => {
  const brief = attentionBrief({...lead,msgs:[{dir:"in",who:"Buyer",channel:"WhatsApp",at:4,text:"How do I pay the deposit?"}]});
  expect(brief.next).toContain("deposit question");
});
