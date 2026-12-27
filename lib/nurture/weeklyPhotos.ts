import { mentionsSource } from "../pipeline/sourcePrivacy";
import "server-only";
import { randomUUID } from "node:crypto";
import sharp from "sharp";
import type { Listing, Match } from "./weeklyTypes";

// Only customer-safe, explicitly approved CDN origins can appear in mail.
export function approvedPhoto(value?: string) {
  if (!value || !URL.canParse(value)) return undefined;
  const u = new URL(value);
  return u.protocol === "https:" &&
    !u.username &&
    !u.password &&
    !u.search &&
    !mentionsSource(u.href) &&
    process.env.WEEKLY_PHOTO_ORIGINS?.split(",")
      .map((s) => s.trim())
      .includes(u.origin)
    ? value
    : undefined;
}

// Keep provider URLs out of snapshots, API responses and email markup.
const privatePhotos = new WeakMap<Listing, string>();
const maxBytes = 1_500_000;
const gallery = "https://imgl.asnet2.com";

export function registerGalleryPhoto(listing: Listing, thumb?: string) {
  if (listing.source === "japan_stock" && thumb) {
    const match = thumb.match(/^https:\/\/image-cdn\.beforward\.jp\/large\/\d+\/\d+\/([a-z0-9]+)_[a-z0-9]+\.jpe?g$/i);
    if (match && match[1].toUpperCase() === listing.ref.toUpperCase())
      privatePhotos.set(listing,thumb);
    return;
  }
  if (
    listing.source !== "asnet" ||
    !thumb ||
    !/^https:\/\/imgm\.asnet2\.com\/ASDATA\/[a-z0-9]+\/M\/[a-z0-9_-]+\/[a-z0-9_-]+\.jpg$/i.test(
      thumb,
    )
  )
    return;
  // Same full-size image convention as the ASNET bot's gallery.
  privatePhotos.set(
    listing,
    gallery + new URL(thumb).pathname.replace("/M/", "/L/"),
  );
}

async function download(listing: Listing) {
  const internal = privatePhotos.get(listing);
  const url =
    internal || (listing.photoAllowed && approvedPhoto(listing.photoUrl));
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
  const image = sharp(content, {
    limitInputPixels: 12_000_000,
    failOn: "warning",
  });
  const { format, width, height } = await image.metadata();
  if ((format !== "jpeg" && format !== "png") || width < 300 || height < 160)
    return null;
  await image.stats(); // Decode fully, catching partial downloads before SMTP.
  const cid = "vehicle-" + randomUUID() + "@jdmrushimports.ca";
  return {
    content,
    cid,
    contentType: "image/" + format,
    filename: cid.split("@")[0] + (format === "jpeg" ? ".jpg" : ".png"),
    contentDisposition: "inline" as const,
  };
}

export async function illustratedMatches(
  matches: Match[],
  listings: Listing[],
) {
  const selected: {
    match: Match;
    photo: NonNullable<Awaited<ReturnType<typeof download>>>;
  }[] = [];
  // Bound work on slow feeds while allowing backfill in the original rank order.
  for (
    let start = 0;
    start < Math.min(matches.length, 9) && selected.length < 3;
    start += 3
  ) {
    const batch = await Promise.all(
      matches.slice(start, start + 3).map(async (match) => {
        const listing = listings.find(
          (l) =>
            l.source === match.source &&
            l.ref === match.ref &&
            l.year === match.year &&
            l.chassis === match.chassis,
        );
        if (!listing) return null;
        const photo = await download(listing).catch(() => null);
        return photo ? { match, photo } : null;
      }),
    );
    for (const result of batch) {
      if (
        result &&
        !selected.some((x) => x.photo.content.equals(result.photo.content))
      )
        selected.push(result);
      if (selected.length === 3) break;
    }
  }
  if (matches.length && !selected.length)
    throw new Error("Weekly photos unavailable");
  return selected;
}
