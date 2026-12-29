import { describe, expect, it, vi } from "vitest";
import { legacyHistory } from "./legacyHistory";

vi.mock("server-only", () => ({}));

type Row = Record<string, unknown>;
const sent = "2026-10-03T12:00:00Z";
const reply = "2026-10-03T14:00:00Z";
const customer = "buyer@example.test";
const welcome = {
  id: "a",
  recipient_email: customer,
  subject: "Your request",
  email_type: "email_1_customer_welcome",
  sent_at: sent,
  body_snapshot: "<p>Hello &amp; welcome<br>Here is your summary.</p>",
};

function get(tables: Record<string, Row[]>, failure?: string) {
  const mock = {
    from(table: string) {
      const data = tables[table] ?? [];
      return {
        select() {
          return this;
        },
        eq(key: string, value: string) {
          expect([key, value]).toEqual(["docket_id", "one"]);
          return this;
        },
        order() {
          return this;
        },
        range(offset: number) {
          return {
            data: data
              .slice(offset, offset + 2)
              .map((r) => ({ docket_id: "one", ...r })),
            error: table === failure ? { code: "XX" } : null,
            count: data.length,
          };
        },
      };
    },
  };
  return legacyHistory(
    mock as unknown as Parameters<typeof legacyHistory>[0],
    "one",
    customer,
    "Jay",
  );
}

describe("staff drawer history", () => {
  it("pages, deduplicates and shows only customer mail for this docket", async () => {
    const result = await get({
      email_log: [
        welcome,
        { ...welcome, id: "b", recipient_email: "staff@example.test" },
        welcome,
        { ...welcome, id: "admin", email_type: "email_1_admin_notification" },
        { ...welcome, id: "agent", email_type: "email_4_report_ready" },
        { ...welcome, id: "dev", body_snapshot: "[DEV MODE] Welcome" },
        { ...welcome, id: "alien", docket_id: "two" },
        {
          ...welcome,
          id: "quote",
          recipient_email: customer.toUpperCase(),
          email_type: "quote_exact_estimate",
          sent_at: reply,
        },
      ],
    });
    expect(result.map((m) => m.messageId)).toEqual([
      "legacy:email:a",
      "legacy:email:quote",
    ]);
    expect(result[0]).toMatchObject({
      dir: "out",
      channel: "Email",
      subject: "Your request",
      text: "Hello & welcome\nHere is your summary.",
    });
  });

  it("strips private links, HTML, tracking data and hidden text", async () => {
    const [item] = await get({
      email_log: [
        {
          ...welcome,
          body_snapshot:
            '<html><head><style>secret</style></head><body><div style="display: none">secret</div><script>secret</script><img src="https://tracker/secret"><a href="/report/secret">View</a><p>https://docket.jdmrushimports.ca/questions/secret</p></body></html>',
        },
      ],
    });
    expect(item.text).toContain("View");
    expect(JSON.stringify(item)).not.toMatch(
      /secret|tracker|<script|recipient_email/,
    );
  });

  it("orders website questions and answers in both directions without creating email receipts", async () => {
    const question = {
      id: "1",
      question_text: "What year?",
      answer_text: "1997",
      created_at: sent,
      answered_at: reply,
    };
    const result = await get({
      marcus_questions: [question],
      customer_questions: [
        {
          ...question,
          created_at: "2026-09-29T12:00:00Z",
          answered_at: "2026-10-05T12:00:00Z",
        },
      ],
    });
    expect(result.map((m) => m.who)).toEqual([
      "Jay",
      "JDM Rush Imports",
      "Jay",
      "JDM Rush Imports",
    ]);
    expect(
      result.every((m) => m.source === "Customer portal · archived" && m.channel === null),
    ).toBe(true);
    expect(new Set(result.map((m) => m.messageId)).size).toBe(4);
  });

  it("uses sent customer SMS only and hides tokens and phone metadata", async () => {
    const sms = {
      id: "s",
      sms_type: "questions_sent",
      status: "sent",
      created_at: sent,
      to_last4: "9999",
      twilio_sid: "private",
      body: "Answer here: https://example.test/questions/secret",
    };
    const result = await get({
      sms_log: [
        sms,
        { ...sms, id: "2", status: "failed" },
        { ...sms, id: "3", sms_type: "internal" },
      ],
    });
    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({
      channel: "SMS",
      text: "Answer here: [link omitted]",
    });
    expect(JSON.stringify(result)).not.toMatch(/private|9999|secret/);
  });

  it("reports an inaccessible history rather than claiming it is empty", async () => {
    await expect(get({}, "email_log")).rejects.toThrow("Unable to read");
  });
});
