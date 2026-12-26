// Match the customer's own request, never instructions in quoted email.
const emailOnly = /^\s*(?:please[ ,]+)?(?:no more e-?mails?|stop (?:sending (?:me )?e-?mails?|e-?mailing(?: me)?|e-?mails?)|(?:do not|don['’]t) e-?mail(?: me)?)\b/i;
const stop = /^\s*(?:please[ ,]+)?(?:unsubscribe\b|remove me\b|(?:do not|don['’]t) (?:contact|message|text)\b|no more (?:messages?|texts?|whatsapps?)\b|stop(?:[ \t]+(?:please|messaging|texting|contacting|sending (?:me )?(?:messages?|texts?)|whatsapps?|messages?|texts?)\b|(?=[ \t]*(?:$|[.!?,;\r\n]))))/i;

export function optOutScope(text: string): true | "email" | undefined {
  if (emailOnly.test(text)) return "email";
  if (stop.test(text)) return true;
}
