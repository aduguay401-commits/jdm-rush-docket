import type { Listing, Match, Search } from "./weeklyTypes";

function key(value?: string): string {
  return value?.normalize("NFKC").toLowerCase().replace(/[\s_-]+/g, "") ?? "";
}

function chassisId(value?: string): string | undefined {
  const id = value?.normalize("NFKC").toUpperCase().replace(/[\s-]/g, "");
  // A model/frame code alone (e.g. JZX100) is not an individual vehicle ID.
  if (id && /[A-Z]/.test(id) && /\d/.test(id)
    && (/^[A-HJ-NPR-Z0-9]{17}$/.test(id) || /^[A-Z0-9]*[A-Z][A-Z0-9]*\d{5,}$/.test(id))) {
    return id;
  }
  return undefined;
}

function transmission(value?: string): string {
  const normalized = key(value);
  if (/^(manual|mt|[4-7](speedmanual|mt))$/.test(normalized)) return "manual";
  if (/^(automatic|auto|at|[3-9](speedautomatic|at))$/.test(normalized)) return "automatic";
  return normalized;
}

function sameModel(left: Pick<Listing, "make" | "model">, right: Pick<Listing, "make" | "model">): boolean {
  return key(left.make) === key(right.make) && key(left.model) === key(right.model);
}

function compatible(left: string, right: string): boolean {
  return !left || !right || left === right;
}

function corroborates(left: Listing, right: Listing): boolean {
  return sameModel(left, right) && left.year === right.year
    && compatible(key(left.trim), key(right.trim))
    && compatible(transmission(left.transmission), transmission(right.transmission))
    && compatible(key(left.colour), key(right.colour))
    && (left.km == null || right.km == null
      || Math.abs(left.km - right.km) <= Math.max(1000, Math.max(left.km, right.km) * 0.02));
}

function refs(listing: Listing | Match): Match["sources"] {
  return [{ source: listing.source, ref: listing.ref }, ...("sources" in listing ? listing.sources : [])];
}

function sameReference(left: Listing | Match, right: Listing | Match): boolean {
  return refs(left).some(a => refs(right).some(b => a.source === b.source && !!a.ref.trim() && a.ref === b.ref));
}

type Identity = "same" | "different" | "uncertain";

function identity(left: Listing | Match, right: Listing | Match): Identity {
  const leftId = chassisId(left.chassis);
  const rightId = chassisId(right.chassis);
  const bothIdentified = !!leftId && !!rightId;
  const conflictingIds = bothIdentified && leftId !== rightId;

  if (sameReference(left, right) || (bothIdentified && !conflictingIds)) {
    return !conflictingIds && corroborates(left, right) ? "same" : "uncertain";
  }
  if (conflictingIds || !corroborates(left, right)) return "different";
  // Similar details without a common individual ID cannot confirm a duplicate.
  return "uncertain";
}

function meetsSearch(search: Search, listing: Listing): boolean {
  const requestedTransmission = key(search.transmission);
  const genericTransmission = ["manual", "mt", "automatic", "auto", "at"].includes(requestedTransmission);
  const transmissionMatches = genericTransmission
    ? transmission(search.transmission) === transmission(listing.transmission)
    : requestedTransmission === key(listing.transmission);

  return listing.available === true && listing.eligible === true
    && (search.minYear == null || listing.year >= search.minYear)
    && (search.maxYear == null || listing.year <= search.maxYear)
    && (search.maxKm == null || (listing.km != null && listing.km >= 0 && listing.km <= search.maxKm))
    && !!listing.ref.trim() && Number.isInteger(listing.year)
    && !!key(search.make) && key(search.make) === key(listing.make)
    && !!key(search.model) && key(search.model) === key(listing.model)
    && !!key(search.destination) && key(search.destination) === key(listing.destination)
    && (!key(search.trim) || key(search.trim) === key(listing.trim))
    && (!requestedTransmission || transmissionMatches)
    && Number.isFinite(listing.deliveredCad) && listing.deliveredCad > 0
    && (search.maxCad == null || listing.deliveredCad <= search.maxCad)
    && !!listing.basis.trim();
}

function compare(search: Search, left: Listing, right: Listing): number {
  const colourRank = (listing: Listing) => key(search.colour) && key(search.colour) === key(listing.colour) ? 0 : 1;
  const yearDistance = (listing: Listing) => search.preferredYear == null ? 0 : Math.abs(listing.year - search.preferredYear);
  const condition = (listing: Listing) => Number.isFinite(listing.condition) ? listing.condition! : -Infinity;
  const priceDistance = (listing: Listing) => search.targetCad == null ? listing.deliveredCad : Math.abs(listing.deliveredCad - search.targetCad);

  return colourRank(left) - colourRank(right)
    || yearDistance(left) - yearDistance(right)
    || condition(right) - condition(left)
    || priceDistance(left) - priceDistance(right)
    || left.source.localeCompare(right.source)
    || left.ref.localeCompare(right.ref);
}

// Require at least a 5% reduction and $500 CAD against every previous estimate
// for the same destination. A new reference alone does not justify a repeat.
function canShowAgain(match: Match, prior: Match[]): boolean {
  return prior.every(previous => {
    const relation = identity(match, previous);
    if (relation === "different") return true;
    return relation === "same"
      && key(match.destination) === key(previous.destination)
      && Number.isFinite(previous.deliveredCad) && previous.deliveredCad > 0
      && previous.deliveredCad - match.deliveredCad >= Math.max(500, previous.deliveredCad * 0.05);
  });
}

function groupListings(listings: Listing[]): Listing[][] {
  const groups = new Set<Listing[]>();
  const byRef = new Map<string, Listing[]>();
  const byChassis = new Map<string, Listing[]>();
  for (const listing of listings) {
    const ref = `${listing.source}:${listing.ref}`;
    const id = chassisId(listing.chassis);
    const refGroup = listing.ref.trim() ? byRef.get(ref) : undefined;
    const chassisGroup = id ? byChassis.get(id) : undefined;
    const group = refGroup ?? chassisGroup ?? [];
    if (refGroup && chassisGroup && refGroup !== chassisGroup) {
      group.push(...chassisGroup);
      groups.delete(chassisGroup);
      for (const member of chassisGroup) {
        if (member.ref.trim()) byRef.set(`${member.source}:${member.ref}`, group);
        const memberId = chassisId(member.chassis);
        if (memberId) byChassis.set(memberId, group);
      }
    }
    group.push(listing);
    groups.add(group);
    if (listing.ref.trim()) byRef.set(ref, group);
    if (id) byChassis.set(id, group);
  }
  return [...groups];
}

function consistent(group: Listing[]): boolean {
  return group.every((left, index) => group.slice(index + 1).every(right => {
    const leftId = chassisId(left.chassis);
    const rightId = chassisId(right.chassis);
    return (!leftId || !rightId || leftId === rightId) && corroborates(left, right);
  }));
}

function mayOverlap(left: Listing[], right: Listing[]): boolean {
  const leftId = left.find(listing => chassisId(listing.chassis))?.chassis;
  const rightId = right.find(listing => chassisId(listing.chassis))?.chassis;
  return left.some(a => right.some(b => a.source !== b.source
    && identity({ ...a, chassis: leftId }, { ...b, chassis: rightId }) !== "different"));
}

function toMatch(listing: Listing, group: Listing[]): Match {
  const sources = group.filter(member => !!member.ref.trim()).map(({ source, ref }) => ({ source, ref }))
    .filter((ref, index, all) => all.findIndex(other => other.source === ref.source && other.ref === ref.ref) === index)
    .sort((a, b) => a.source.localeCompare(b.source) || a.ref.localeCompare(b.ref));
  const chassis = group.find(member => chassisId(member.chassis))?.chassis;
  return {
    source: listing.source,
    ref: listing.ref,
    sources,
    chassis: chassis ?? listing.chassis,
    year: listing.year,
    make: listing.make,
    model: listing.model,
    trim: listing.trim,
    transmission: listing.transmission,
    colour: listing.colour,
    km: listing.km,
    condition: listing.condition,
    available: listing.available,
    eligible: listing.eligible,
    destination: listing.destination,
    deliveredCad: listing.deliveredCad,
    basis: listing.basis,
    photoAllowed: listing.photoAllowed === true,
    ...(listing.photoAllowed === true && listing.photoUrl ? { photoUrl: listing.photoUrl } : {}),
  };
}

export function rank(search: Search, listings: Listing[], prior: Match[], anchorRef?: string | null): Match[] {
  // Keep the other feed's record even if it does not independently meet the
  // search, so aliases and conflicting vehicle details are still considered.
  const groups = groupListings(listings).filter(group => group.some(listing => sameModel(listing, search)));
  const matches: Match[] = [];
  const quoted = anchorRef?.trim().toLowerCase();
  for (const group of groups) {
    // The original quote already introduced this car, including any known ASNET alias.
    if (quoted && group.some(item => item.source === "japan_stock" && item.ref.trim().toLowerCase() === quoted)) continue;
    if (!consistent(group) || groups.some(other => other !== group && mayOverlap(group, other))) continue;
    const candidates = group.filter(listing => meetsSearch(search, listing))
      .map(listing => toMatch(listing, group))
      .filter(match => canShowAgain(match, prior))
      .sort((left, right) => compare(search, left, right));
    if (candidates.length) matches.push(candidates[0]);
  }
  return matches.sort((left, right) => compare(search, left, right)).slice(0, 3);
}
