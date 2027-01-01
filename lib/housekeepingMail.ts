import "server-only";
import { ImapFlow } from "imapflow";
import { sendEmail } from "./email";

const support = "support@jdmrushimports.ca";
const adam = "adam@jdmrushimports.ca";

// Gmail's shared account quota may be absent or unlimited. Count MIME sizes
// only in the three disjoint mailboxes, never the overlapping user labels.
export async function mailboxBytes() {
  const pass = process.env.SMTP_PASS;
  if (process.env.SMTP_USER !== support || !pass)
    throw new Error("Mailbox unavailable");
  const client = new ImapFlow({
    host: "imap.gmail.com",
    port: 993,
    secure: true,
    auth: { user: support, pass },
    logger: false,
    connectionTimeout: 6000,
    greetingTimeout: 6000,
    socketTimeout: 8000,
  });
  client.on("error", () => client.close());
  const timer = setTimeout(() => client.close(), 20000);
  let total = 0;
  try {
    await client.connect();
    const folders = await client.list();
    for (const flag of ["\\All", "\\Junk", "\\Trash"]) {
      const folder = folders.find((f) => f.specialUse === flag);
      if (!folder) throw new Error("Incomplete mailbox list");
      const box = await client.mailboxOpen(folder.path, { readOnly: true });
      if (!box.exists) continue;
      let count = 0;
      for await (const message of client.fetch("1:*", { size: true })) {
        if (
          message.size == null ||
          !Number.isSafeInteger(message.size) ||
          message.size < 0
        )
          throw new Error("Missing size");
        total += message.size;
        count++;
      }
      if (count !== box.exists) throw new Error("Mailbox changed during scan");
    }
    return total;
  } finally {
    clearTimeout(timer);
    client.close();
  }
}

const notices = {
  weeklyStock: "Weekly Matches inventory is stale or unavailable. Check the last verified export in Lead Nurturing. Expired inventory holds delivery.",
  weeklyRefresh: "Friday’s Weekly Matches delivery is at risk. Check the Wednesday refresh and verify the weekly inventory before sending.",
  databaseBytes: "Database storage reached its warning threshold.",
  objectBytes: "File storage reached its warning threshold.",
  gmailBytes: "Estimated support mailbox size reached its warning threshold.",
  mailbox: "The support mailbox size check failed twice.",
  failed: "Two nightly housekeeping checks failed.",
  missed: "The nightly housekeeping check is overdue.",
  volume:
    "Cleanup paused because the review count exceeded the batch safety limit.",
};
export type Warning = keyof typeof notices;

export async function notifyAdam(warnings: Warning[]) {
  if (
    !warnings.length ||
    process.env.HOUSEKEEPING_ALERTS_ENABLED !== "true" ||
    process.env.DEV_MODE !== "false" ||
    process.env.SMTP_USER !== support
  )
    return false;
  const lines = warnings.map((w) => notices[w]);
  if (lines.some((line) => !line)) throw new Error("Invalid warning");
  const result = await sendEmail({
    from: support,
    to: adam,
    subject: "JDM Rush Imports · Housekeeping needs attention",
    text: [
      ...lines,
      "",
      "Review the Docket housekeeping run log.",
      "",
      "Adam & the JDM Rush Team",
      support,
    ].join("\n"),
  });
  return result.data?.accepted?.includes(adam) === true;
}
