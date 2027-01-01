import "server-only";
import { randomBytes } from "node:crypto";

import { chassisId, identity, rank } from "@/lib/nurture/rank";
import { withWeeklySource } from "@/lib/nurture/weeklySources";
import { inventory } from "@/lib/nurture/weeklyInventory";
import { illustratedMatches } from "@/lib/nurture/weeklyPhotos";
import type {
  Listing,
  Match,
  Search,
  Snapshot,
} from "@/lib/nurture/weeklyTypes";

export interface Brief {
  id: string;
  createdAt: string;
  tier: "trial" | "premium";
  search: Search & { notes?: string };
  anchorRef?: string | null;
  edition?: number;
  nextDate?: string | null;
}

type Photo = Awaited<ReturnType<typeof illustratedMatches>>[number]["photo"];
export interface Section {
  brief: Brief;
  items: {
    gallery?: string;
    snapshot: Snapshot & {
      qualified: true;
      vehicleId: string;
      checkedAt: string;
    };
    photo: Photo;
  }[];
}

function affinity(car: Match, favourites: Match[]) {
  return favourites.reduce((best, fav) => {
    if (car.make !== fav.make || car.model !== fav.model) return best;
    const shared = (
      ["trim", "colour", "transmission", "drivetrain"] as const
    ).filter((k) => car[k] && car[k] === fav[k]);
    return Math.max(best, shared.length);
  }, 0);
}

function distance(car: Match, search: Search) {
  const year =
    search.preferredYear ??
    Math.max(
      search.minYear ?? -Infinity,
      Math.min(search.maxYear ?? Infinity, car.year),
    );
  const excess = Math.max(0, (car.km ?? 0) - (search.maxKm ?? Infinity));
  return (
    (car.deviations?.length ?? 0) * 10 +
    Math.abs(year - car.year) +
    excess / Math.max(1, search.maxKm ?? 1)
  );
}

// Compare across sections before applying their limits. A popular search filling up
// does not turn its leftover results into qualifying cars for another subscription.
export function assignMatches(
  briefs: Brief[],
  pools: Match[][],
  favourites: Match[] = [],
): Match[][] {
  const candidates = pools
    .flatMap((pool, i) =>
      pool.map((match) => ({
        match,
        i,
        score: distance(match, briefs[i].search),
        created: Date.parse(briefs[i].createdAt),
      })),
    )
    .sort(
      (a, b) =>
        a.score - b.score ||
        a.created - b.created ||
        briefs[a.i].id.localeCompare(briefs[b.i].id),
    );
  const winners: Match[][] = briefs.map(() => []);
  const anchors = new Set(
    briefs.map((b) => b.anchorRef?.trim().toLowerCase()).filter(Boolean),
  );
  for (const [index, { match, i }] of candidates.entries()) {
    if (match.sources.some((s) => anchors.has(s.ref.trim().toLowerCase())))
      continue;
    const blocked = candidates.some(({ match: other }, j) => {
      if (j === index) return false;
      const relation = identity(match, other);
      return relation === "uncertain" || (relation === "same" && j < index);
    });
    if (!blocked) winners[i].push(match);
  }
  for (const matches of winners) {
    // Stable sort retains the base fit ranking within each preference band.
    matches.sort(
      (a, b) =>
        (a.deviations?.length ?? 0) - (b.deviations?.length ?? 0) ||
        affinity(b, favourites) - affinity(a, favourites),
    );
  }
  return winners;
}

async function readPools(briefs: Brief[], prior: Match[]) {
  // Tokyo handles one request at a time. Reuse both passes per unique query,
  // including the original objects carrying the private photo permissions.
  const cache = new Map<string, { first: Listing[]; final: Listing[]; fallback: boolean }>();
  const pools = [];
  for (const { search, anchorRef } of briefs) {
    const key = JSON.stringify([
      search.make, search.model, search.destination, search.transmission,
    ]);
    const pair = cache.get(key) ?? await withWeeklySource(async (source, fallback) => {
      const first = await inventory(search, false, true, source);
      const final = first.length ? await inventory(search, true, true, source) : [];
      return { first, final, fallback };
    });
    cache.set(key, pair);
    const original = rank(search, pair.first, prior, anchorRef, pair.first.length);
    const matches = rank(search, pair.final, prior, anchorRef, pair.final.length)
      .filter(m => original.some(first => identity(first, m) === "same"));
    if (pair.fallback && !matches.length) throw new Error("Backup verification failed");
    pools.push({ listings: pair.final, matches });
  }
  return pools;
}

export async function matchBriefs(
  briefs: Brief[],
  prior: Match[],
  favourites: Match[] = [],
): Promise<Section[]> {
  if (
    !briefs.length ||
    new Set(briefs.map((b) => b.id)).size !== briefs.length ||
    briefs.some(
      (b) =>
        !b.id ||
        !Number.isFinite(Date.parse(b.createdAt)) ||
        b.search.notes?.trim(),
    )
  ) {
    throw new Error("Search requires review");
  }
  const frozen = structuredClone(briefs);
  const final = await readPools(frozen, prior);
  const assigned = assignMatches(frozen, final.map(pool => pool.matches), favourites);
  const checkedAt = new Date().toISOString();
  // Keep at most one three-photo batch in memory across all searches.
  const sections: Section[] = [];
  for (const [i, brief] of frozen.entries()) {
    const images = await illustratedMatches(
      assigned[i],
      final[i].listings,
      brief.tier === "premium" ? 5 : 3,
    );
    sections.push({
      brief,
      items: images.map(({ match, photo, gallery }) => ({
        gallery,
        photo,
        snapshot: {
          ...match,
          qualified: true as const,
          vehicleId:
            chassisId(match.chassis) ??
            match.source + ":" + match.ref.trim().toLowerCase(),
          checkedAt,
          reference: "JRM-" + randomBytes(6).toString("hex").toUpperCase(),
        },
      })),
    });
  }
  return sections;
}
