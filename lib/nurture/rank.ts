import type { Listing, Match, Search } from "./weeklyTypes";

function key(value?: string): string {
  return value?.normalize("NFKC").toLowerCase().replace(/[\s_-]+/g, "") ?? "";
}

export function chassisId(value?: string): string | undefined {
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
  if (/^(manual|mt|[4-7](speedmanual|mt)|mt[4-7])$/.test(normalized)) return "manual";
  if (/^(automatic|auto|at|[3-9](speedautomatic|at)|at[3-9])$/.test(normalized)) return "automatic";
  return normalized;
}

export function matchesTransmission(requested?: string, actual?: string): boolean {
  const preference = key(requested);
  if (!preference) return true;
  if (["manual", "mt", "automatic", "auto", "at"].includes(preference))
    return transmission(requested) === transmission(actual);
  // Specific requests retain their gear count (e.g. 5MT and MT5).
  const gears = (text: string) => text.replace(/^(mt|at)([3-9])$/, "$2$1");
  return gears(preference) === gears(key(actual));
}

type VehicleLabel = Pick<Listing, "make" | "model">;

export function matchesModel(search: VehicleLabel, listing: VehicleLabel): boolean {
  const requested = key(search.model);
  const actual = key(listing.model);
  return key(search.make) === key(listing.make) && !!requested && (requested === actual ||
    (key(search.make) === "toyota" && requested === "hiace" &&
      (actual === "hiacevan" || actual === "hiacewagon")));
}

function sameModel(left: VehicleLabel, right: VehicleLabel): boolean {
  // A generic label can mask the same car on the other feed.
  return matchesModel(left, right) || matchesModel(right, left);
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
  return refs(left).some(a => refs(right).some(b => a.source === b.source && !!a.ref.trim() && a.ref.trim().toLowerCase() === b.ref.trim().toLowerCase()));
}

type Identity = "same" | "different" | "uncertain";

export function identity(left: Listing | Match, right: Listing | Match): Identity {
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

// A changed colour on a known car is an unresolved discrepancy. Do not
// consume a weekly edition with an empty result solely because of it.
export function recheckedMatches(initial: Match[], fresh: Match[], requireExactRef = false) {
  let conflict = false;
  const matches = fresh.filter(current => initial.some(previous => {
    if (requireExactRef && (previous.source !== current.source || previous.ref !== current.ref ||
        previous.chassis !== current.chassis || previous.year !== current.year)) return false;
    const relation = identity(previous, current);
    if (relation === "uncertain" && !compatible(key(previous.colour), key(current.colour)))
      conflict = true;
    return relation === "same";
  }));
  if (conflict && !matches.length) throw new Error("Weekly colour requires review");
  return matches;
}

function yearOffset(search: Search, year: number): number {
  if (search.minYear != null || search.maxYear != null) {
    if (search.minYear != null && year < search.minYear) return year - search.minYear;
    if (search.maxYear != null && year > search.maxYear) return year - search.maxYear;
    return 0;
  }
  return search.preferredYear == null ? 0 : year - search.preferredYear;
}

function deviations(search: Search, listing: Listing): string[] {
  const result: string[] = [];
  const years = yearOffset(search, listing.year);
  if (years) result.push(`${Math.abs(years)} year${Math.abs(years) === 1 ? "" : "s"} ${years > 0 ? "newer" : "older"} than requested`);
  if (search.maxKm != null && listing.km != null && listing.km > search.maxKm) {
    result.push(`${(listing.km - search.maxKm).toLocaleString("en-CA")} km above your preference`);
  }
  if (key(search.colour) && key(search.colour) !== key(listing.colour)) {
    result.push(`${listing.colour} instead of ${search.colour}`);
  }
  return result;
}

function meetsSearch(search: Search, listing: Listing): boolean {
  return listing.available === true && listing.eligible === true
    && Math.abs(yearOffset(search, listing.year)) <= 2
    && (search.maxKm == null || (listing.km != null && Number.isInteger(listing.km)
      && listing.km >= 0 && listing.km * 10 <= search.maxKm * 11))
    && (!key(search.colour) || !!key(listing.colour))
    && (!key(search.drivetrain) || key(search.drivetrain) === key(listing.drivetrain))
    && (!key(search.engine) || key(search.engine) === key(listing.engine))
    && (search.minGrade == null || (listing.condition != null && Number.isFinite(listing.condition)
      && listing.condition >= search.minGrade))
    && !!listing.ref.trim() && Number.isInteger(listing.year)
    && !!key(search.make) && key(search.make) === key(listing.make)
    && matchesModel(search, listing)
    && !!key(search.destination) && key(search.destination) === key(listing.destination)
    && (!key(search.trim) || key(search.trim) === key(listing.trim))
    && matchesTransmission(search.transmission, listing.transmission)
    && Number.isFinite(listing.deliveredCad) && listing.deliveredCad > 0
    && (search.maxCad == null || listing.deliveredCad <= search.maxCad)
    && !!listing.basis.trim();
}

function compare(search: Search, left: Match, right: Match): number {
  const colourRank = (listing: Listing) => key(search.colour) && key(search.colour) === key(listing.colour) ? 0 : 1;
  const yearDistance = (listing: Listing) => search.preferredYear == null ? 0 : Math.abs(listing.year - search.preferredYear);
  const condition = (listing: Listing) => Number.isFinite(listing.condition) ? listing.condition! : -Infinity;
  const priceDistance = (listing: Listing) => search.targetCad == null ? listing.deliveredCad : Math.abs(listing.deliveredCad - search.targetCad);

  return (left.deviations?.length ?? 0) - (right.deviations?.length ?? 0)
    || colourRank(left) - colourRank(right)
    || yearDistance(left) - yearDistance(right)
    || condition(right) - condition(left)
    || priceDistance(left) - priceDistance(right)
    || left.source.localeCompare(right.source)
    || left.ref.localeCompare(right.ref);
}

function groupListings(listings: Listing[]): Listing[][] {
  const groups = new Set<Listing[]>();
  const byRef = new Map<string, Listing[]>();
  const byChassis = new Map<string, Listing[]>();
  for (const listing of listings) {
    const ref = `${listing.source}:${listing.ref.trim().toLowerCase()}`;
    const id = chassisId(listing.chassis);
    const refGroup = listing.ref.trim() ? byRef.get(ref) : undefined;
    const chassisGroup = id ? byChassis.get(id) : undefined;
    const group = refGroup ?? chassisGroup ?? [];
    if (refGroup && chassisGroup && refGroup !== chassisGroup) {
      group.push(...chassisGroup);
      groups.delete(chassisGroup);
      for (const member of chassisGroup) {
        if (member.ref.trim()) byRef.set(`${member.source}:${member.ref.trim().toLowerCase()}`, group);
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
  return left.some(a => right.some(b => identity({ ...a, chassis: leftId }, { ...b, chassis: rightId }) !== "different"));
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
    drivetrain: listing.drivetrain,
    engine: listing.engine,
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

export function rank(search: Search, listings: Listing[], prior: Match[], anchorRef?: string | null, limit = 3): Match[] {
  if ([search.minYear, search.maxYear, search.preferredYear].some(y => y != null && !Number.isInteger(y))
    || (search.minYear != null && search.maxYear != null && search.minYear > search.maxYear)
    || [search.maxKm, search.maxCad, search.minGrade].some(n => n != null && (!Number.isFinite(n) || n < 0))) return [];
  // Keep the other feed's record even if it does not independently meet the
  // search, so aliases and conflicting vehicle details are still considered.
  const groups = groupListings(listings).filter(group => group.some(listing => sameModel(listing, search)));
  const matches: Match[] = [];
  const quoted = anchorRef?.trim().toLowerCase();
  for (const group of groups) {
    // The original quote already introduced this car, including any known ASNET alias.
    if (quoted && group.some(item => item.ref.trim().toLowerCase() === quoted)) continue;
    if (!consistent(group) || groups.some(other => other !== group && mayOverlap(group, other))) continue;
    const candidates = group.filter(listing => meetsSearch(search, listing))
      .map(listing => ({ ...toMatch(listing, group), deviations: deviations(search, listing) }))
      .filter(match => prior.every(previous => identity(match, previous) === "different"))
      .sort((left, right) => compare(search, left, right));
    if (candidates.length) matches.push(candidates[0]);
  }
  return matches.sort((left, right) => compare(search, left, right)).slice(0, limit);
}
