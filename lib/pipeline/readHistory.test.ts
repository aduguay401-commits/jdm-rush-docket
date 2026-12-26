import { beforeEach, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  events: [{ provider: "already" }],
  fail: false,
}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({
  createServerClient: () => ({
    from(table: string) {
      return {
        select() {
          return this;
        },
        eq(key: string, id: string) {
          expect([key, id]).toEqual([
            table === "dockets" ? "id" : "docket_id",
            "docket",
          ]);
          return this;
        },
        order() {
          return this;
        },
        in() {
          return this;
        },
        async maybeSingle() {
          return {
            data: {
              customer_first_name: "Test",
              lead_source: "exact_quote",
              created_at: "2026-02-02",
            },
          };
        },
        async range() {
          if (table === "pipeline_events" && state.fail)
            return { error: { code: "failure" } };
          const data =
            table === "pipeline_events"
              ? state.events
              : table === "pipeline_history"
                ? ["already", "new"].map((provider_id) => ({
                    provider_id,
                    channel: "Email",
                    direction: "in",
                    author: "Customer",
                    body: "Question https://example.test/private",
                    subject: "Subject",
                    sent_at: "2026-02-03",
                  }))
                : [];
          return { data, count: data.length };
        },
      };
    },
  }),
}));
import { readHistory } from "./readHistory";

beforeEach(() => {
  state.fail = false;
});
it("prefers live provider receipts and strips private links on import", async () => {
  const result = await readHistory("docket");
  expect(result?.partial).toBe(false);
  expect(result?.messages.map((m) => m.messageId)).toEqual([
    "intake:docket",
    "Email:new",
  ]);
  expect(result?.messages[1]).toMatchObject({
    text: "Question [link omitted]",
    who: "Test",
  });
});
it("withholds unverified imports if the receipt lookup fails", async () => {
  state.fail = true;
  const result = await readHistory("docket");
  expect(result?.partial).toBe(true);
  expect(result?.messages.map((m) => m.messageId)).toEqual(["intake:docket"]);
});
