import "server-only";
import { randomBytes } from "node:crypto";
import { weeklyEnabled } from "../nurture/preferences";
import { CASL_SENDER_IDENTITY } from "../nurture/consent";
import { getNurtureOptInUrl } from "../urls";
import { UNIVERSAL_VERSION } from "@/lib/agreements/universal";
import { createServerClient } from "@/lib/supabase/server";
import { PipelineError, type Dispatch } from "./contract";
import { filesFor } from "./files";
import { address, checkDestination, sender } from "./history";
import { purchasesEnabled } from "./purchaseFlags";
import { decisionAllowed, parseOffer } from "./purchaseRules";
import type { Action, Order, Role } from "./types";

function origin() {
  const value = process.env.PIPELINE_PUBLIC_ORIGIN ?? "";
  if (purchasesEnabled() && URL.canParse(value)) {
    const url = new URL(value);
    if (url.origin === value && (url.protocol === "https:" ||
        (url.protocol === "http:" && ["localhost", "127.0.0.1"].includes(url.hostname)))) return value;
  }
  throw new PipelineError("Purchase links are unavailable.", 403);
}

export async function purchaseDispatch(id: string, email: string | null, order: Order,
  action: Extract<Action, {type:"invite" | "offer"}>, role: Role): Promise<Dispatch> {
  origin();
  const { requestId, channel } = action;
  const base = { type: "dispatch" as const, requestId, channel, files: [],
    contact: checkDestination(order, channel), sender: sender(role, channel) };
  if (action.type === "invite") {
    const instructions = process.env.PIPELINE_DEPOSIT_INSTRUCTIONS?.trim();
    if (!instructions || instructions.length > 3000 || process.env.PIPELINE_AGREEMENT_VERSION !== UNIVERSAL_VERSION)
      throw new PipelineError("Configure the reviewed agreement and deposit instructions first.", 403);
    const contact = address(order, "Email");
    if (!contact || contact !== email?.trim().toLowerCase() || !order.name.trim() || !order.vehicle.trim())
      throw new PipelineError("Confirm the customer’s name, Garage email and vehicle first.", 400);
    return { ...base, invitation: { id: requestId, name: order.name, email: contact, phone: order.phone,
      vehicle: order.vehicle, version: UNIVERSAL_VERSION },
      text: "Please review and sign your vehicle purchase agreement in My JDM Garage.\n\n" + instructions };
  }
  const offer = parseOffer(action.offer, Date.now());
  if (!offer) throw new PipelineError("Invalid or expired offer.", 400);
  const files = offer.photoId ? await filesFor(id, [offer.photoId]) : [];
  if (offer.photoId) {
    const [photo] = files;
    if (!photo || !["image/png","image/jpeg"].includes(photo.mime)) throw new PipelineError("Check the photo.",400);
    offer.photoId = photo.id;
  }
  const label = offer.method === "auction" ? "Maximum auction bid" : "Dealer purchase price";
  return { ...base, offer, files, approvalKey: randomBytes(32).toString("hex"),
    text: "Please review and authorize or decline " + offer.vehicle + " (" + offer.identifier + "). " +
      label + " — " + offer.jpy.toLocaleString("en-CA") + " JPY." };
}

// Keep bearer URLs out of staff browser data. Resolve the URL only for the relay.
export async function deliveryText(id: string, order: Order, action: Dispatch) {
  const { invitation, offer, approvalKey, text } = action;
  const signOff = action.channel === "Email" ? "\n\nAdam & the JDM Rush Team\nsupport@jdmrushimports.ca" : "";
  const stale = () => new PipelineError("This request is no longer available.", 409);
  if (action.weekly) {
    if (!weeklyEnabled() || order.weekly?.subscribed) throw stale();
    if (process.env.WEEKLY_TRIALS_ENABLED === "true") {
      const {canInvite}=await import("../nurture/activation");
      if (order.routing?.optedOut || !await canInvite(id,action.contact)) throw stale();
      const {data,error} = await createServerClient().from("lead_saved_searches").select("offer_token")
        .eq("docket_id",id).eq("offer_request",action.requestId).eq("email",action.contact)
        .gt("offer_at",new Date(Date.now()-30*86400000).toISOString()).eq("offer_version","weekly-free-v1").eq("active",false)
        .order("created_at",{ascending:false}).limit(1).maybeSingle();
      if (error || !data?.offer_token) throw stale();
      return text + "\n\nConfirm three free weekly searches. No card or renewal. Unsubscribe anytime.\n" +
        getNurtureOptInUrl(data.offer_token) + "\n" + CASL_SENDER_IDENTITY + signOff;
    }
    const { data,error } = await createServerClient().from("dockets").select("marketing_unsubscribe_token")
      .eq("id",id).eq("marketing_consent",false).maybeSingle();
    if (error || !data?.marketing_unsubscribe_token) throw stale();
    return text + "\n\n" + getNurtureOptInUrl(data.marketing_unsubscribe_token) + "\n" +
      CASL_SENDER_IDENTITY + signOff;
  }
  if (offer) {
    if (!approvalKey || !decisionAllowed(order, action.requestId, Date.now())) throw stale();
    return text + "\n\n" + origin() + "/authorize/" + approvalKey + signOff;
  }
  if (!invitation) return text;
  if (order.stage !== 2 || order.agreement !== "Sent" || invitation.email !== address(order,"Email") ||
      invitation.version !== UNIVERSAL_VERSION || invitation.version !== process.env.PIPELINE_AGREEMENT_VERSION)
    throw stale();
  const path = "/account/docket/" + id + "/sign";
  const { data, error } = await createServerClient().from("customers").select("id")
    .eq("email", invitation.email).maybeSingle();
  if (error) throw new PipelineError("Garage lookup unavailable.", 503);
  return text + "\n\n" + origin() + (data ? path :
    "/account/register?email=" + encodeURIComponent(invitation.email) + "&next=" + encodeURIComponent(path)) + signOff;
}
