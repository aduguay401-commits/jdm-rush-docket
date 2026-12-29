import { normalizeContact } from "./routing";
import type { Order, Channel } from "./types";

export const day = 86_400_000;
export const bounceNotice = "Email bounced. Confirm a corrected address before emailing again.";

export function latestWhatsApp(order: Order) {
  const phone = normalizeContact("WhatsApp", order.phone);
  return order.msgs.reduce((last, m) =>
    m.dir === "in" && m.channel === "WhatsApp" && m.sender && phone &&
    normalizeContact("WhatsApp", m.sender) === phone && Number.isFinite(m.at)
      ? Math.max(last, m.at) : last, 0);
}

export function channelStatus(order: Order, now: number, disconnected = false, smsPhone?: string) {
  const phone = normalizeContact("WhatsApp",order.phone);
  const email = normalizeContact("Email",order.email);
  const stop = order.routing?.optedOut;
  const all = stop === true ? "Customer opted out of contact." : "";
  const last = latestWhatsApp(order);
  const left = last + day - now;
  const minutes = Math.ceil(left / 60_000);
  const missing = "Check the customer’s phone number.";
  const blocked: Record<Channel,string> = {
    Note: "",
    Email: all || (stop === "email" ? "Customer opted out of email." :
      order.mailbox === "bounced" ? bounceNotice :
      order.mailbox === "unavailable" ? "Email status unavailable. Try again shortly." :
      disconnected ? "Connect Adam’s Gmail to send email." :
      !email ? "Check the customer’s email address." : ""),
    WhatsApp: all || (!phone ? missing : !last || last > now ?
      "Wait for a WhatsApp message from this number to open a 24-hour reply window." :
      left <= 0 ? "Reply window expired. Wait for another WhatsApp message." : ""),
    SMS: all || (!phone ? missing : !smsPhone || smsPhone !== normalizeContact("SMS",order.phone) ?
      "SMS needs an active reply window or verified permission for this request." : ""),
  };
  return { blocked, phone: all ? null : phone, email,
    window: blocked.WhatsApp ? "" : minutes >= 60 ? Math.floor(minutes/60) + "h " + minutes%60 + "m left" : minutes + "m left" };
}
