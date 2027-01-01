import { heldForColour, photoColourConflict } from "./weeklyColour";
import { mentionsSource } from "../pipeline/sourcePrivacy";
import "server-only";
import { detectRegions, validBoxes, type Box } from "./weeklyPhotoReview";
import { createHash, randomUUID } from "node:crypto";
import sharp from "sharp";
import type { Listing, Match } from "./weeklyTypes";

function configuredPhoto(value?: string) {
  if (!value || !URL.canParse(value)) return undefined;
  const u = new URL(value);
  if (u.protocol !== "https:" || u.username || u.password || u.search || u.hash)
    return undefined;
  return process.env.WEEKLY_PHOTO_ORIGINS?.split(",")
    .some(origin => origin.trim() === u.origin) ? u : undefined;
}

// A hosted stock image can be fetched privately even when its URL may not be shared.
export function approvedPhoto(value?: string) {
  const url = configuredPhoto(value);
  if (!url || mentionsSource(url.href) || url.pathname.startsWith("/inventory/"))
    return undefined;
  return value;
}

// Keep provider URLs out of snapshots, API responses and email markup.
const privatePhotos = new WeakMap<Listing, string[]>();
const maxBytes = 1_500_000;
const gallery = "https://imgl.asnet2.com";

export function stockPhotoRef(thumb: unknown) {
  if (typeof thumb !== "string") return undefined;
  const match = thumb.match(/^https:\/\/image-cdn\.beforward\.jp\/large\/\d+\/\d+\/([a-z0-9]+)_[a-z0-9]+\.jpe?g$/i);
  return match?.[1].toUpperCase();
}

function privateUrl(listing: Listing, thumb: string) {
  if (listing.source === "japan_stock") {
    const hosted = configuredPhoto(thumb);
    const stock = hosted?.pathname.match(/^\/inventory\/([a-zA-Z0-9_-]+)\/\d+\.(?:jpeg|jpg|png)$/i);
    if (stock && stock[1] === listing.ref && hosted && !mentionsSource(hosted.origin))
      return hosted.href;
    if (stockPhotoRef(thumb) === listing.ref.toUpperCase()) return thumb;
  }
  if (listing.source === "asnet" &&
      /^https:\/\/imgm\.asnet2\.com\/ASDATA\/[a-z0-9]+\/M\/[a-z0-9_-]+\/[a-z0-9_-]+\.jpg$/i.test(thumb))
    return gallery + new URL(thumb).pathname.replace("/M/", "/L/");
}

export function registerGalleryPhoto(listing: Listing, thumb?: string, alternates: string[] = []) {
  const inputs = [thumb, ...alternates.slice(0, 2)].filter((url): url is string =>
    !!url && !!privateUrl(listing, url));
  privatePhotos.set(listing, [...new Set(inputs)]);
}

// A supplier footer can be taller than the stock reference strip. A sharp
// full-width separator in the lower fifth is a boundary, even on auction photos.
function footerBoundary(data: Buffer, width: number, height: number, stock: boolean) {
  const end = stock ? Math.floor(height * 0.92) : height;
  const start = Math.ceil(height * 0.8);
  const stride = width * 3;
  for (let y = start; y < end; y++) {
    let changed = 0;
    for (let i = y * stride; i < (y + 1) * stride; i += 3) {
      const above = i - 2 * stride;
      if (Math.abs(data[i] - data[above]) + Math.abs(data[i+1] - data[above+1])
         + Math.abs(data[i+2] - data[above+2]) > 96) changed++;
    }
    if (changed >= width * .85) return y - 2;
  }
  return end;
}

async function fetchPhoto(listing: Listing, thumb: string) {
  const internal = privateUrl(listing, thumb);
  const url = internal || approvedPhoto(thumb);
  if (!url) return null;
  const response = await fetch(url, {
    redirect: "error",
    cache: "no-store",
    signal: AbortSignal.timeout(6000),
    headers: internal && listing.source === "asnet" ? { Referer: "https://www.asnet.jp/" } : {},
  });
  if (
    response.status !== 200 ||
    !response.body ||
    Number(response.headers.get("content-length")) > maxBytes
  ) {
    await response.body?.cancel();
    return null;
  }
  const reader = response.body.getReader();
  const parts: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > maxBytes) {
      await reader.cancel();
      return null;
    }
    parts.push(value);
  }
  if (!size) return null;
  const content = Buffer.concat(parts);
  const image = sharp(content, { limitInputPixels: 12_000_000, failOn: "warning" });
  const { format, pages } = await image.metadata();
  if ((format !== "jpeg" && format !== "png") || (pages && pages !== 1)) return null;
  // Flatten alpha and orient before inspection. Never relay the original file.
  const { data, info } = await image.rotate().flatten({ background: "#fff" })
    .toColourspace("srgb").raw().toBuffer({ resolveWithObject: true });
  if (info.width < 300 || info.height < 160 || info.channels !== 3) return null;
  const height = footerBoundary(data, info.width, info.height, !!internal && listing.source === "japan_stock");
  if (height < 160) return null;
  return { pixels: data.subarray(0, info.width * height * 3), width: info.width, height, format };
}

type Image = NonNullable<Awaited<ReturnType<typeof fetchPhoto>>>;

function encode({ pixels, width, height, format }: Image) {
  const image = sharp(pixels, { raw: { width, height, channels: 3 } });
  return (format === "png" ? image.png() : image.jpeg({ quality: 90 })).toBuffer();
}

async function cover(image: Image, boxes: Box[]) {
  if (!boxes.length) return true;
  const { width, height, pixels } = image;
  const mask = Buffer.alloc(width * height);
  for (const [left, top, right, bottom] of boxes) {
    // Large graphics or extensive lettering would obscure the car. Skip that
    // angle instead. For small labels use opaque pixels, never a CSS overlay.
    if (right - left > width * 0.31 || bottom - top > height * 0.20) return false;
    for (let y = top; y < bottom; y++)
      mask.fill(255, y * width + left, y * width + right);
  }
  if (mask.reduce((sum, pixel) => sum + Number(pixel > 0), 0) > width * height * 0.05) return false;
  // Replace text with a flat local colour before smoothing the boundary.
  // The final blend never reintroduces the original masked pixels.
  const hidden = Buffer.from(pixels);
  for (const [left, top, right, bottom] of boxes) {
    const sum = [0, 0, 0];
    const area = (right - left) * (bottom - top);
    for (let y = top; y < bottom; y++)
      for (let x = left; x < right; x++)
        for (let c = 0; c < 3; c++) sum[c] += pixels[3 * (y * width + x) + c];
    const colour = Buffer.from(sum.map(total => Math.round(total / area)));
    for (let y = top; y < bottom; y++)
      hidden.fill(colour, 3 * (y * width + left), 3 * (y * width + right));
  }
  const sigma = Math.max(2, Math.round(width / 130));
  const blurred = await sharp(hidden, { raw: { width, height, channels: 3 } })
    .blur(sigma * 2).raw().toBuffer();
  const edges = await sharp(mask, { raw: { width, height, channels: 1 } })
    .greyscale().blur(sigma).raw().toBuffer();
  for (let i = 0; i < mask.length; i++) {
    if (!mask[i] && !edges[i]) continue;
    const weight = mask[i] ? 1 : Math.min(1, 2.5 * edges[i] / 255);
    for (let c = 3 * i; c < 3 * i + 3; c++)
      pixels[c] = Math.round(blurred[c] * weight + pixels[c] * (1 - weight));
  }
  return true;
}

function fingerprint(listing: Listing, bytes: Buffer) {
  return createHash("sha256").update(JSON.stringify([listing.source, listing.ref]))
    .update(bytes).digest("hex");
}

async function prepare(listing: Listing, thumb: string) {
  const image = await fetchPhoto(listing, thumb);
  if (!image) return null;
  // A colour conflict disqualifies the vehicle, not just this angle.
  if (photoColourConflict(listing.colour, image)) return "conflict" as const;
  const { width, height, format } = image;
  let clean = await encode(image);
  if (clean.length > maxBytes) return null;
  const boxes = await detectRegions(clean, width, height);
  if (boxes.length) {
    const original = Buffer.from(image.pixels);
    for (let pass = 0; pass < 2; pass++) {
      if (pass) original.copy(image.pixels);
      if (!(await cover(image, boxes))) return null;
      clean = await encode(image);
      if (clean.length > maxBytes) return null;
      const remaining = await detectRegions(clean, width, height, "rescan");
      if (!remaining.length) break;
      // One correction for small, newly apparent labels. Never keep masking
      // the same area or loosen the cumulative limits to make an angle pass.
      if (pass || boxes.length + remaining.length > 64) return null;
      for (const [left, top, right, bottom] of remaining) {
        if (top > height * .85 || (right - left) * (bottom - top) > width * height * .008)
          return null;
        if (boxes.some(([x, y, r, b]) => left < r && right > x && top < b && bottom > y))
          return null;
      }
      boxes.push(...remaining);
    }
  }
  const cid = "vehicle-" + randomUUID() + "@jdmrushimports.ca";
  return {
    photo: {
      content: clean, cid, contentType: "image/" + format,
      filename: cid.split("@")[0] + (format === "jpeg" ? ".jpg" : ".png"),
      contentDisposition: "inline" as const,
    },
    // This goes only to the existing private gallery column, never to mail.
    gallery: JSON.stringify({ version: 2, thumb, boxes, digest: fingerprint(listing, clean) }),
  };
}

// Replay the exact reviewed presentation. A legacy URL, changed supplier file
// or different encoder output cannot silently replace a reviewed photograph.
export async function reviewedGalleryPhoto(listing: Listing, record: string) {
  if (typeof record !== "string" || record.length > 8192 || heldForColour(listing)) return null;
  const saved = JSON.parse(record);
  if (saved?.version !== 2 || typeof saved.thumb !== "string" ||
      !/^[0-9a-f]{64}$/.test(saved.digest) ||
      (!privateUrl(listing, saved.thumb) &&
        !(listing.photoAllowed && listing.photoUrl === saved.thumb && approvedPhoto(saved.thumb)))) return null;
  const image = await fetchPhoto(listing, saved.thumb);
  if (!image || photoColourConflict(listing.colour, image) ||
      !validBoxes(saved.boxes, image.width, image.height) ||
      !(await cover(image, saved.boxes))) return null;
  const content = await encode(image);
  if (content.length > maxBytes || fingerprint(listing, content) !== saved.digest) return null;
  return { content, contentType: "image/" + image.format };
}

async function download(listing: Listing) {
  const candidates = privatePhotos.get(listing) ?? [];
  const fallback = listing.photoAllowed && approvedPhoto(listing.photoUrl);
  for (const url of candidates.length ? candidates : fallback ? [fallback] : []) {
    const result = await prepare(listing, url).catch(() => null);
    if (result === "conflict") return null;
    if (result) return result;
  }
  return null;
}

export async function illustratedMatches(
  matches: Match[],
  listings: Listing[],
  limit: 3 | 5 = 3,
) {
  const selected: {
    gallery?: string;
    match: Match;
    photo: NonNullable<Awaited<ReturnType<typeof download>>>["photo"];
  }[] = [];
  // Bound work on slow feeds while allowing backfill in the original rank order.
  for (
    let start = 0;
    start < Math.min(matches.length, limit * 3) && selected.length < limit;
    start += 3
  ) {
    const batch = await Promise.all(
      matches.slice(start, start + 3).map(async (match) => {
        if (heldForColour(match)) return null;
        const listing = listings.find(
          (l) =>
            l.source === match.source &&
            l.ref === match.ref &&
            l.year === match.year &&
            l.chassis === match.chassis,
        );
        if (!listing) return null;
        const result = await download(listing);
        return result ? { match, ...result } : null;
      }),
    );
    for (const result of batch) {
      if (
        result &&
        !selected.some((x) => x.photo.content.equals(result.photo.content))
      )
        selected.push(result);
      if (selected.length === limit) break;
    }
  }
  if (process.env.WEEKLY_SEARCH_METRICS_ENABLED === "true")
    console.info("Weekly illustrations", { candidates: matches.length, selected: selected.length });
  if (matches.length && !selected.length)
    throw new Error("Weekly photos unavailable");
  return selected;
}
