import sharp from "sharp";
import { readFileSync } from "node:fs";
import { afterEach, expect, it, vi } from "vitest";
import { illustratedMatches, registerGalleryPhoto } from "./weeklyPhotos";
import type { Match } from "./weeklyTypes";
vi.mock("@/lib/nurture/weeklyPhotoReview", async (original) => ({
  ...await original<typeof import("@/lib/nurture/weeklyPhotoReview")>(),
  detectRegions: async () => [],
}));
vi.mock("server-only", () => ({}));
const fixture = readFileSync("public/pipeline/logo.png");
const car = (ref: string): Match => ({
  source: "asnet",
  ref,
  sources: [],
  year: 1999,
  make: "Toyota",
  model: "Chaser",
  eligible: true,
  available: true,
  destination: "Winnipeg",
  deliveredCad: 19000,
  basis: "test",
  photoAllowed: false,
});
afterEach(() => vi.unstubAllGlobals());
it("keeps private links out of snapshots, skips a broken image and backfills in rank order", async () => {
  const list = [car("1"), car("2"), car("3")];
  for (const x of list)
    registerGalleryPhoto(
      x,
      "https://imgm.asnet2.com/ASDATA/F6/M/detail/" + x.ref + ".jpg",
    );
  const fetch = vi.fn(
    async (url: string) =>
      new Response(url.endsWith("/1.jpg") ? "invalid" : fixture),
  );
  vi.stubGlobal("fetch", fetch);
  const results = await illustratedMatches(list, list);
  expect(results.map((r) => r.match.ref)).toEqual(["2"]);
  expect(fetch.mock.calls[1][0]).toBe(
    "https://imgl.asnet2.com/ASDATA/F6/L/detail/2.jpg",
  );
  expect(JSON.stringify(list)).not.toContain("asnet2.com");
  const decoded = await sharp(results[0].photo.content).raw().toBuffer();
  expect(decoded.equals(await sharp(fixture).flatten({background:"#fff"}).raw().toBuffer())).toBe(true);
});
it("refuses an untrusted URL and never substitutes another car's image", async () => {
  const fetch = vi.fn();
  vi.stubGlobal("fetch", fetch);
  const one = car("1"),
    two = car("2");
  registerGalleryPhoto(
    one,
    "https://imgm.asnet2.com.example.test/ASDATA/F6/M/detail/1.jpg",
  );
  registerGalleryPhoto(two, "https://imgm.asnet2.com/ASDATA/F6/M/detail/2.jpg");
  await expect(illustratedMatches([one], [one, two])).rejects.toThrow(
    "photos unavailable",
  );
  expect(fetch).not.toHaveBeenCalled();
});

it("only embeds Japan Stock originals with a matching stock reference",async()=>{
  const row={...car("CD123"),source:"japan_stock" as const};
  const get=vi.fn(async()=>new Response(fixture));
  vi.stubGlobal("fetch",get);
  registerGalleryPhoto(row,"https://image-cdn.beforward.jp/large/202612/123/CD124_ab.jpg");
  await expect(illustratedMatches([row],[row])).rejects.toThrow();
  expect(get).not.toHaveBeenCalled();
  registerGalleryPhoto(row,"https://image-cdn.beforward.jp/large/202612/123/CD123_ab.jpg");
  expect(await illustratedMatches([row],[row])).toHaveLength(1);
  expect(JSON.stringify(row)).not.toContain("beforward");
});

it("keeps hosted inventory paths private and checks the exact vehicle and origin", async () => {
  const get = vi.fn();
  vi.stubGlobal("fetch", get);
  vi.stubEnv("WEEKLY_PHOTO_ORIGINS", "https://stock.example.test");
  try {
    for (const url of [
      "https://stock.example.test/inventory/CE574017/0.jpg",
      "https://other.example.test/inventory/CE574016/0.jpg",
      "https://stock.example.test/inventory/CE574016/0.jpg?token=secret",
      "https://stock.example.test/inventory/CE574016/0.jpg#private",
    ]) {
      const row = {...car("CE574016"),source:"japan_stock" as const};
      registerGalleryPhoto(row,url);
      await expect(illustratedMatches([row],[row])).rejects.toThrow("photos unavailable");
    }
    expect(get).not.toHaveBeenCalled();
  } finally {
    vi.unstubAllEnvs();
  }
});
