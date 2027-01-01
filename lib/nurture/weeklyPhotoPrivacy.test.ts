import sharp from "sharp";
import { afterEach, expect, it, vi } from "vitest";
import { GET } from "@/app/api/premium/photo/[id]/route";
import { renderJapanMatches } from "@/lib/emails/weeklyMatches";
import { detectRegions, validBoxes } from "./weeklyPhotoReview";
import { illustratedMatches, registerGalleryPhoto } from "./weeklyPhotos";
import type { Match } from "./weeklyTypes";

const db = vi.hoisted(() => ({
  from: vi.fn().mockReturnThis(), select: vi.fn().mockReturnThis(),
  eq: vi.fn().mockReturnThis(), maybeSingle: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({ createServerClient: () => db }));
vi.mock("@/lib/premium/customer", () => ({
  premiumCustomer: async () => ({id: "owner", email: "test@example.test"}),
}));
vi.mock("./weeklyPhotoReview", async original => ({
  ...await original<typeof import("./weeklyPhotoReview")>(), detectRegions: vi.fn(),
}));

const scan = vi.mocked(detectRegions);
const car: Match = {
  ref: "CD123", source: "japan_stock", sources: [], year: 2000, make: "Toyota",
  model: "Chaser", available: true, eligible: true, destination: "Winnipeg",
  deliveredCad: 20000, basis: "test", photoAllowed: false,
};
const base = "https://image-cdn.beforward.jp/large/202612/123/";
const first = base + "CD123_01.jpg";
const second = base + "CD123_02.jpg";
const id = "00000000-0000-4000-8000-000000000001";
const gallery = () => GET(new Request("https://example.test/" + id), {params: Promise.resolve({id})});
const image = (background = "#ffffff") => sharp({
  create: { width: 640, height: 480, channels: 3, background },
}).composite([{input: {create: {width: 12, height: 8, channels: 3, background: "black"}},
  top: 110, left: 110}]).withExif({IFD0: {Artist: "private"}}).jpeg().toBuffer();

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
  scan.mockReset();
});

it("skips a large sign and a different car, covers a label and verifies the final bytes", async () => {
  let bytes = await image();
  const get = vi.fn(async (url: string) => {
    expect([first, second]).toContain(url);
    return new Response(new Uint8Array(bytes));
  });
  vi.stubGlobal("fetch", get);
  registerGalleryPhoto(car, first, [base + "CD124_01.jpg", second]);
  scan.mockResolvedValueOnce([[0,0,500,100]]).mockResolvedValueOnce([[100,100,130,130]])
    .mockResolvedValueOnce([]);
  const [item] = await illustratedMatches([car], [car]);
  expect(get.mock.calls.map(([url]) => url)).toEqual([first, second]);
  expect(scan.mock.calls[2][0]).toEqual(item.photo.content);
  expect(JSON.stringify(item.match)).not.toContain(base);
  expect(await sharp(item.photo.content).metadata()).toMatchObject({height: 441, width: 640});
  expect((await sharp(item.photo.content).metadata()).exif).toBeUndefined();
  const pixel = await sharp(item.photo.content).extract({left: 115, top: 114, width: 1, height: 1}).raw().toBuffer();
  expect(pixel[0]).toBeGreaterThan(190);

  db.maybeSingle.mockResolvedValue({data: {snapshot: car, gallery: item.gallery}});
  const response = await gallery();
  expect(db.eq).toHaveBeenCalledWith("premium_searches.customer_id", "owner");
  expect(db.eq).toHaveBeenCalledWith("recipient_email", "test@example.test");
  expect(db.eq).toHaveBeenCalledWith("accepted", true);
  expect(response.headers.get("cache-control")).toBe("private,no-store");
  expect(Buffer.from(await response.arrayBuffer())).toEqual(item.photo.content);
  bytes = await image("#666666");
  expect((await gallery()).status).toBe(404);
  expect(scan).toHaveBeenCalledTimes(3);
  get.mockClear();
  for (const record of [first, "{}", "{", JSON.stringify({...JSON.parse(item.gallery!), thumb: base + "CD124_01.jpg"})]) {
    db.maybeSingle.mockResolvedValue({data: {snapshot: car, gallery: record}});
    expect((await gallery()).status).toBe(404);
  }
  expect(get).not.toHaveBeenCalled();
});

it("holds the match if review fails, text remains or too much of the photo would be covered", async () => {
  const bytes = await image();
  vi.stubGlobal("fetch", async () => new Response(new Uint8Array(bytes)));
  registerGalleryPhoto(car, first);
  scan.mockRejectedValueOnce(Error("interrupted"))
    .mockResolvedValueOnce([[100,100,130,130]]).mockResolvedValueOnce([[100,100,130,130]])
    .mockResolvedValueOnce([[0,0,180,80]]);
  for (let i = 0; i < 3; i++)
    await expect(illustratedMatches([car], [car])).rejects.toThrow("photos unavailable");
  expect(scan).toHaveBeenCalledTimes(4);
});

it("rejects invalid geometry and excessive detector output", () => {
  for (const input of [null, [[]], [[-1,0,1,1]], [[1,1,1,2]], [[0,0,11,2]],
      [[0,0,1,1.5]], Array(65).fill([0,0,1,1])])
    expect(validBoxes(input, 10, 10)).toBe(false);
});

it("never substitutes a remote photo for a missing trial attachment", () => {
  const message = renderJapanMatches({
    firstName: "Test", matches: [{...car, reference: "JRM-0123456789AB",
      photoAllowed: true, photoUrl: "https://remote.example.test/car.jpg"}],
    unsubscribeUrl: "https://example.test/unsubscribe",
    trial: {edition: 1, nextDate: "Friday", search: car, readyUrl: "https://example.test/ready"},
  });
  expect(JSON.stringify(message)).not.toContain("remote.example.test");
});

it("cuts a tall coloured footer before screening and replays the same crop", async () => {
  const bytes = await sharp({ create: {
    width: 640, height: 480, channels: 3, background: "#444444",
  }}).composite([{ input: { create: {
    width: 640, height: 72, channels: 3, background: "#ffbf00",
  }}, left: 0, top: 408 }]).png().toBuffer();
  vi.stubGlobal("fetch", async () => new Response(new Uint8Array(bytes)));
  registerGalleryPhoto(car, first);
  scan.mockResolvedValueOnce([]);
  const [item] = await illustratedMatches([car], [car]);
  expect(scan.mock.calls[0].slice(1, 3)).toEqual([640, 406]);
  expect(await sharp(item.photo.content).metadata()).toMatchObject({ height: 406 });
  db.maybeSingle.mockResolvedValue({data: {snapshot: car, gallery: item.gallery}});
  expect(Buffer.from(await (await gallery()).arrayBuffer())).toEqual(item.photo.content);
  const old = JSON.stringify({...JSON.parse(item.gallery!), version: 1});
  db.maybeSingle.mockResolvedValue({data: {snapshot: car, gallery: old}});
  expect((await gallery()).status).toBe(404);
});

it("permits one new small label, then needs clean final bytes and a reproducible gallery", async () => {
  const bytes = await image();
  vi.stubGlobal("fetch", async () => new Response(new Uint8Array(bytes)));
  registerGalleryPhoto(car, first);
  scan.mockResolvedValueOnce([[100,100,125,125]])
    .mockResolvedValueOnce([[150,110,169,125]]).mockResolvedValueOnce([]);
  const [item] = await illustratedMatches([car], [car]);
  expect(scan.mock.calls[1][3]).toBe("rescan");
  expect(scan.mock.calls[2][3]).toBe("rescan");
  expect(scan.mock.calls[2][0]).toEqual(item.photo.content);
  expect(JSON.parse(item.gallery!).boxes).toHaveLength(2);
  db.maybeSingle.mockResolvedValue({data: {snapshot: car, gallery: item.gallery}});
  expect(Buffer.from(await (await gallery()).arrayBuffer())).toEqual(item.photo.content);
});

it("holds additional lettering after the correction and never masks a broad new region", async () => {
  const bytes = await image();
  vi.stubGlobal("fetch", async () => new Response(new Uint8Array(bytes)));
  registerGalleryPhoto(car, first);
  scan.mockResolvedValueOnce([[100,100,125,125]])
    .mockResolvedValueOnce([[150,110,169,125]]).mockResolvedValueOnce([[10,10,33,25]])
    .mockResolvedValueOnce([[100,100,125,125]]).mockResolvedValueOnce([[200,110,265,155]]);
  for (let i = 0; i < 2; i++)
    await expect(illustratedMatches([car], [car])).rejects.toThrow("photos unavailable");
  expect(scan).toHaveBeenCalledTimes(5);
});

it("holds a conflicting listing across angles and backfills with the next ranked car", async () => {
  const disputed = {...car, colour: "White"};
  const next = {...car, ref: "CD124", colour: "Red"};
  const red = await image("#dc1722");
  const other = base + "CD124_01.jpg";
  const get = vi.fn(async () => new Response(new Uint8Array(red)));
  vi.stubGlobal("fetch", get);
  registerGalleryPhoto(disputed, first, [second]);
  registerGalleryPhoto(next, other);
  scan.mockResolvedValue([]);
  const choices = [disputed, next];
  const selected = await illustratedMatches(choices, choices, 5);
  expect(selected.map(entry => entry.match.ref)).toEqual([next.ref]);
  expect(get).not.toHaveBeenCalledWith(second, expect.anything());
  expect(scan).toHaveBeenCalledTimes(1);
  expect(selected[0].match.colour).toBe("Red");

  // A previously accepted image must also pass review on gallery replay.
  db.maybeSingle.mockResolvedValue({data: {
    snapshot: {...next, colour: "Pearl White"}, gallery: selected[0].gallery,
  }});
  expect((await gallery()).status).toBe(404);
  await expect(illustratedMatches([disputed], [disputed])).rejects.toThrow("photos unavailable");
});

it("keeps a neutral vehicle with a red accent or signage outside the centre", async () => {
  const listing = {...car, colour: "Silver"};
  const bytes = await sharp({create: {width: 640, height: 480, channels: 3, background: "#cccccc"}})
    .composite([{input: {create: {width: 640, height: 100, channels: 3, background: "red"}}, left: 0, top: 0},
      {input: {create: {width: 100, height: 60, channels: 3, background: "red"}}, left: 180, top: 230}])
    .jpeg().toBuffer();
  vi.stubGlobal("fetch", async () => new Response(new Uint8Array(bytes)));
  registerGalleryPhoto(listing, first);
  scan.mockResolvedValue([]);
  expect(await illustratedMatches([listing], [listing])).toHaveLength(1);
});
