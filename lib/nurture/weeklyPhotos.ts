import { mentionsSource } from "../pipeline/sourcePrivacy";
import "server-only";
import { randomUUID } from "node:crypto";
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
const privatePhotos = new WeakMap<Listing, string>();
const maxBytes = 1_500_000;
const gallery = "https://imgl.asnet2.com";

export function registerGalleryPhoto(listing: Listing, thumb?: string) {
  if (listing.source === "japan_stock" && thumb) {
    const hosted = configuredPhoto(thumb);
    const stock = hosted?.pathname.match(/^\/inventory\/([a-zA-Z0-9_-]+)\/\d+\.(?:jpeg|jpg|png)$/i);
    if (stock && stock[1] === listing.ref && hosted && !mentionsSource(hosted.origin)) {
      privatePhotos.set(listing, hosted.href);
      return;
    }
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
  // Re-encode with orientation applied. Sharp drops embedded EXIF, XMP and
  // comment fields, which can identify a supplier even with a neutral filename.
  const clean = await image.rotate().toBuffer();
  if (clean.length > maxBytes) return null;
  const cid = "vehicle-" + randomUUID() + "@jdmrushimports.ca";
  return {
    content: clean,
    cid,
    contentType: "image/" + format,
    filename: cid.split("@")[0] + (format === "jpeg" ? ".jpg" : ".png"),
    contentDisposition: "inline" as const,
  };
}

export async function illustratedMatches(
  matches: Match[],
  listings: Listing[],
  limit: 3 | 5 = 3,
) {
  const selected: {
    gallery?: string;
    match: Match;
    photo: NonNullable<Awaited<ReturnType<typeof download>>>;
  }[] = [];
  // Bound work on slow feeds while allowing backfill in the original rank order.
  for (
    let start = 0;
    start < Math.min(matches.length, limit * 3) && selected.length < limit;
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
        const gallery=privatePhotos.get(listing)
        return photo ? { match, photo, gallery: gallery?.replace("https://imgl.asnet2.com/","https://imgm.asnet2.com/").replace("/L/","/M/") } : null;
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
export { download as downloadWeeklyPhoto };
