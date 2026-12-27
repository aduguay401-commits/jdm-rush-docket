import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

type Row = Record<string, unknown>;
const state = vi.hoisted(() => ({
  tables: {} as Record<string, Record<string, unknown>[]>,
  insertError: null as { code: string } | null,
  readError: false,
  pageSize: 500,
}));

vi.mock("@/lib/supabase/server", () => ({
  createServerClient: () => ({
    from(table: string) {
      let rows = [...state.tables[table]];
      let inserted: Row | null = null;
      const query = {
        select: () => query,
        order: () => query,
        eq(column: string, value: unknown) {
          rows = rows.filter((row) => row[column] === value);
          return query;
        },
        async range(from: number, to: number) {
          const data = rows.slice(from, Math.min(to + 1, from + state.pageSize));
          return state.readError
            ? { data: null, error: { code: "XX" }, count: null }
            : { data, error: null, count: rows.length };
        },
        insert(values: Row) {
          inserted = { created_at: "2026-01-02T00:00:00Z", ...values };
          return query;
        },
        async single() {
          if (state.insertError) return { data: null, error: state.insertError };
          state.tables[table].push(inserted!);
          return { data: inserted, error: null };
        },
      };
      return query;
    },
  }),
}));

// Stands in for mapping.ts: exposes what the store passed to it.
vi.mock("./mapping", () => ({
  LEGACY_COLUMNS: "*",
  mapRecord: (row: Row, signed: boolean, events: { revision: number }[]) => ({
    docketId: row.id,
    revision: events.at(-1)?.revision ?? 0,
    review: null,
    events,
    order: {
      id: 0,
      name: "Test Buyer",
      stage: 1,
      archived: null,
      reviewed: false,
      ready: false,
      rush: false,
      routing: row.optedOut ? {mode:"live", optedOut:true} : undefined,
      agreement: signed ? "Signed" : "Sent",
      deposit: null,
      msgs: [],
    },
  }),
}));

import { PipelineError } from "./contract";
import { readPipeline, writePipeline } from "./store";

const adam = { role: "Adam" as const, id: "actor-1" };
const signature = (docket_id: string, extra: Row = {}) => ({
  docket_id,
  signed_at: "2026-01-01T00:00:00Z",
  pdf_hash: "a".repeat(64),
  ...extra,
});

beforeEach(() => {
  state.tables = {
    dockets: [{ id: "a", agreement_signed: true }],
    pipeline_events: [],
    agreement_signatures: [signature("a")],
  };
  state.insertError = null;
  state.readError = false;
  state.pageSize = 500;
});

const status = async (promise: Promise<unknown>) => {
  const error = await promise.then(() => null, (e) => e);
  expect(error).toBeInstanceOf(PipelineError);
  return (error as PipelineError).status;
};

describe("readPipeline", () => {
  it("opens the board without fetching the Weekly Matches ledger", async () => {
    try {
      for (const flag of ["DOCKET_PIPELINE_ENABLED","WEEKLY_MATCHES_ENABLED","PIPELINE_COMMS_ENABLED"])
        vi.stubEnv(flag, "true");
      vi.stubEnv("WEEKLY_TRIALS_ENABLED","false");
      vi.stubEnv("PIPELINE_QUALIFICATION_MODE","off");
      state.tables.dockets = [{id:"a"}];
      // A query against the omitted ledger table would throw in the fixture.
      expect((await readPipeline()).map(r => r.docketId)).toEqual(["a"]);
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("reads every page", async () => {
    state.pageSize = 2;
    state.tables.dockets = ["a", "b", "c", "d", "e"].map((id) => ({ id }));
    expect((await readPipeline()).map((r) => r.docketId)).toEqual(["a", "b", "c", "d", "e"]);
  });

  it("marks signed only with the flag and complete evidence", async () => {
    state.tables.dockets = [
      { id: "a", agreement_signed: true },
      { id: "no-flag", agreement_signed: false },
      { id: "no-hash", agreement_signed: true },
      { id: "no-date", agreement_signed: true },
      { id: "bad-hash", agreement_signed: true },
      { id: "no-row", agreement_signed: true },
    ];
    state.tables.agreement_signatures = [
      signature("a"),
      signature("no-flag"),
      signature("no-hash", { pdf_hash: null }),
      signature("bad-hash", { pdf_hash: "invalid" }),
      signature("no-date", { signed_at: null }),
    ];
    expect((await readPipeline()).map((r) => r.order.agreement)).toEqual([
      "Signed",
      "Sent",
      "Sent",
      "Sent",
      "Sent",
      "Sent",
    ]);
  });

  it("fails on a read error instead of returning partial data", async () => {
    state.readError = true;
    expect(await status(readPipeline())).toBe(503);
  });
});

describe("writePipeline", () => {
  const ready = { type: "readiness" as const, ready: true };

  it("anchors the baseline on the first event only", async () => {
    expect((await writePipeline("a", 0, ready, adam)).revision).toBe(1);
    await writePipeline("a", 1, { type: "read" }, adam);
    expect(state.tables.pipeline_events).toMatchObject([
      {
        revision: 1,
        actor_id: "actor-1",
        actor_role: "Adam",
        action: ready,
        baseline: { stage: 1, archived: null, reviewed: false },
      },
      { revision: 2, baseline: null },
    ]);
    expect(state.tables.dockets).toEqual([{ id: "a", agreement_signed: true }]);
  });

  it("rejects a stale revision", async () => {
    await writePipeline("a", 0, ready, adam);
    expect(await status(writePipeline("a", 0, ready, adam))).toBe(409);
    expect(state.tables.pipeline_events).toHaveLength(1);
  });

  it("reports a competing insert as a conflict", async () => {
    state.insertError = { code: "23505" };
    expect(await status(writePipeline("a", 0, ready, adam))).toBe(409);
  });

  it("rejects an invalid action without writing", async () => {
    const move = { type: "move" as const, stage: 3 as const };
    expect(await status(writePipeline("a", 0, move, { role: "Marcus", id: "m" }))).toBe(400);
    expect(state.tables.pipeline_events).toHaveLength(0);
  });

  it("returns 404 for an unknown docket", async () => {
    expect(await status(writePipeline("zz", 0, ready, adam))).toBe(404);
  });
});

it("rejects Resume Rush after a contact opt-out", async () => {
  state.tables.dockets[0].optedOut = true;
  await expect(writePipeline("a",0,{type:"resume"},adam)).rejects.toThrow(/opt-out/);
  expect(state.tables.pipeline_events).toHaveLength(0);
});
