import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mock = vi.hoisted(() => ({
  user: vi.fn(), profile: vi.fn(), single: vi.fn(), list: vi.fn(), insert: vi.fn(),
  eq: vi.fn(), upload: vi.fn(), download: vi.fn(), remove: vi.fn(), client: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server-auth", () => ({
  createServerAuthClient: async () => ({
    auth: { getUser: mock.user },
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: mock.profile }) }) }),
  }),
}));
vi.mock("@/lib/supabase/server", () => ({ createServerClient: mock.client }));

import { filesFor, MAX_FILE_BYTES } from "@/lib/pipeline/files";
import { GET, POST } from "./route";

const docketId = "f725731f-9dd2-45c0-830d-49ef32891752";
const ids = [1, 2, 3, 4].map(n => `00000000-0000-4000-8000-00000000000${n}`);
const PDF = "%PDF-1.7\n";

function upload(file = new File([PDF], "quote.pdf", { type: "application/pdf" }),
    docket = docketId, role = "Marcus") {
  const body = new FormData();
  body.set("file", file);
  body.set("docketId", docket);
  return new Request("http://localhost/api/agent/pipeline/files", {
    method: "POST", headers: { "X-Pipeline-Role": role }, body,
  });
}
const download = (id = ids[0]) =>
  new Request(`http://localhost/api/agent/pipeline/files?id=${id}`);
function login(id: string | null, role: string) {
  mock.user.mockResolvedValue({ data: { user: id ? { id } : null } });
  mock.profile.mockResolvedValue({ data: { role } });
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("DOCKET_PIPELINE_ENABLED", "true");
  vi.stubEnv("PIPELINE_COMMS_ENABLED", "true");
  vi.stubEnv("PIPELINE_ADAM_USER_ID", "a");
  vi.stubEnv("PIPELINE_MARCUS_USER_ID", "m");
  login("m", "agent");
  const query = {
    select: () => query,
    eq: (...args: unknown[]) => { mock.eq(...args); return query; },
    in: mock.list, maybeSingle: mock.single, insert: mock.insert,
  };
  mock.client.mockReturnValue({
    from: () => query,
    storage: { from: () => ({ upload: mock.upload, download: mock.download, remove: mock.remove }) },
  });
  mock.single.mockResolvedValue({ data: { id: docketId }, error: null });
  mock.upload.mockResolvedValue({ error: null });
  mock.insert.mockResolvedValue({ error: null });
});
afterEach(() => { vi.unstubAllEnvs(); });

describe("attachment access", () => {
  it.each([[null, ""], ["a", "customer"], ["new", "admin"], ["m", "admin"]])(
    "denies identity %s / %s before parsing", async (id, role) => {
      login(id, role!);
      const req = upload();
      expect((await POST(req)).status).toBe(403);
      expect(req.bodyUsed).toBe(false);
      expect((await GET(download())).status).toBe(403);
      expect(mock.client).not.toHaveBeenCalled();
    });
  it.each(["PIPELINE_COMMS_ENABLED", "DOCKET_PIPELINE_ENABLED"])("is off without %s", async flag => {
    vi.stubEnv(flag, undefined);
    expect((await POST(upload())).status).toBe(403);
    expect((await GET(download())).status).toBe(403);
    expect(mock.client).not.toHaveBeenCalled();
  });
  it("rejects an upload from a stale account", async () => {
    expect((await POST(upload(undefined, docketId, "Adam"))).status).toBe(403);
    expect(mock.client).not.toHaveBeenCalled();
  });
});

describe("upload", () => {
  it.each([
    ["quote.pdf", "application/pdf", PDF],
    ["car.JPG", "image/jpeg", new Uint8Array([0xff, 0xd8, 0xff, 0xe0])],
    ["car.png", "image/png", new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])],
  ])("stores %s privately under the docket", async (name, type, content) => {
    const response = await POST(upload(new File([content], name, { type })));
    expect(response.status).toBe(200);
    const { file } = await response.json();
    expect(file).toEqual({ id: file.id, name, size: content.length, mime: type });
    expect(mock.upload).toHaveBeenCalledWith(`${docketId}/${file.id}`, expect.any(Uint8Array),
      { contentType: type, upsert: false });
    expect(mock.insert).toHaveBeenCalledWith({ ...file, docket_id: docketId, agent_visible: true });
  });
  it.each([
    ["quote.pdf", "application/pdf", "<html>"],
    ["quote.exe", "application/pdf", PDF],
    ["quote.pdf", "image/png", PDF],
    ["page.html", "text/html", "<html>"],
    ["empty.pdf", "application/pdf", ""],
    [".hidden.pdf", "application/pdf", PDF],
    ["a\u202efdp.pdf", "application/pdf", PDF],
    [`${"a".repeat(150)}.pdf`, "application/pdf", PDF],
  ])("rejects %j as %s", async (name, type, content) => {
    expect((await POST(upload(new File([content], name, { type })))).status).toBe(415);
    expect(mock.client).not.toHaveBeenCalled();
  });
  it("enforces the size limit", async () => {
    const file = (size: number) =>
      new File([PDF, new Uint8Array(size - PDF.length)], "big.pdf", { type: "application/pdf" });
    expect((await POST(upload(file(MAX_FILE_BYTES)))).status).toBe(200);
    expect((await POST(upload(file(MAX_FILE_BYTES + 1)))).status).toBe(413);
    expect(mock.upload).toHaveBeenCalledTimes(1);
  });
  it("rejects an invalid or unknown docket", async () => {
    expect((await POST(upload(undefined, "../x"))).status).toBe(400);
    mock.single.mockResolvedValue({ data: null, error: null });
    expect((await POST(upload())).status).toBe(404);
    expect(mock.upload).not.toHaveBeenCalled();
  });
  it("removes the object and hides the error when the row cannot be saved", async () => {
    mock.insert.mockResolvedValue({ error: new Error("sensitive") });
    const response = await POST(upload());
    expect(response.status).toBe(503);
    expect(await response.text()).not.toContain("sensitive");
    expect(mock.remove).toHaveBeenCalledWith([mock.upload.mock.calls[0][0]]);
  });
});

describe("download", () => {
  it("returns a private attachment", async () => {
    mock.single.mockResolvedValue({ error: null,
      data: { id: ids[0], docket_id: docketId, agent_visible: true, name: "car (1).pdf", mime: "application/pdf" } });
    mock.download.mockResolvedValue({ data: new Blob([PDF]), error: null });
    const response = await GET(download());
    expect(await response.text()).toBe(PDF);
    expect(mock.download).toHaveBeenCalledWith(`${docketId}/${ids[0]}`);
    expect(response.headers.get("content-disposition"))
      .toBe("attachment; filename*=UTF-8''car%20%281%29.pdf");
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(response.headers.get("x-content-type-options")).toBe("nosniff");
  });
  it("handles invalid and missing files", async () => {
    expect((await GET(download("x"))).status).toBe(400);
    mock.single.mockResolvedValue({ data: null, error: null });
    expect((await GET(download())).status).toBe(404);
    expect(mock.download).not.toHaveBeenCalled();
  });
});

describe("filesFor", () => {
  const row = (id: string) => ({ id, name: "a.pdf", size: 1, mime: "application/pdf" });
  it("returns the docket's files in the requested order", async () => {
    mock.list.mockResolvedValue({ data: [row(ids[0]), row(ids[1])], error: null });
    expect(await filesFor(docketId, [ids[1], ids[0]])).toEqual([row(ids[1]), row(ids[0])]);
    expect(mock.eq).toHaveBeenCalledWith("docket_id", docketId);
  });
  it("rejects a file that is not on the docket", async () => {
    mock.list.mockResolvedValue({ data: [row(ids[0])], error: null });
    await expect(filesFor(docketId, ids.slice(0, 2))).rejects.toMatchObject({ status: 400 });
  });
  it.each([[ids], [["x"]], [[ids[0], ids[0]]]])("rejects %j without a query", async list => {
    await expect(filesFor(docketId, list)).rejects.toMatchObject({ status: 400 });
    expect(mock.client).not.toHaveBeenCalled();
  });
  it("allows no files and reports storage failure", async () => {
    expect(await filesFor(docketId, [])).toEqual([]);
    mock.list.mockResolvedValue({ data: null, error: new Error("down") });
    await expect(filesFor(docketId, [ids[0]])).rejects.toMatchObject({ status: 503 });
  });
});

it("denies unreviewed files even with a known ID while keeping admin access", async () => {
  mock.single.mockResolvedValue({ data: { id: ids[0], docket_id: docketId,
    name: "car.pdf", mime: "application/pdf", agent_visible: false } });
  expect((await GET(download())).status).toBe(404);
  expect(mock.download).not.toHaveBeenCalled();
  login("a", "admin");
  mock.download.mockResolvedValue({ data: new Blob([PDF]), error: null });
  expect(await (await GET(download())).text()).toBe(PDF);
});
