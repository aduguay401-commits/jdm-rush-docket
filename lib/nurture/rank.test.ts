import { describe, expect, it } from "vitest";
import { rank } from "./rank";
import type { Listing, Match, Search } from "./weeklyTypes";

const search: Search = {
  make: "Toyota",
  model: "Chaser",
  destination: "Winnipeg",
  trim: "Tourer V",
  transmission: "Manual",
  maxCad: 35_000,
  targetCad: 32_000,
  preferredYear: 1999,
  colour: "White",
};

function listing(ref: string, overrides: Partial<Listing> = {}): Listing {
  return {
    source: "asnet",
    ref,
    year: 1999,
    make: "Toyota",
    model: "Chaser",
    trim: "Tourer V",
    transmission: "manual",
    colour: "White",
    km: 96_000,
    condition: 4,
    available: true,
    eligible: true,
    destination: "Winnipeg",
    deliveredCad: 32_000,
    basis: "Estimated delivered CAD",
    photoAllowed: false,
    ...overrides,
  };
}

function previous(vehicle: Listing, sources: Match["sources"] = [{ source: vehicle.source, ref: vehicle.ref }]): Match {
  return { ...vehicle, sources };
}

describe("rank weekly Japan matches", () => {
  it("enforces mandatory trim, transmission, vehicle, availability, eligibility, destination, budget and estimate basis", () => {
    const eligible = listing("eligible", { chassis: "ABC-123456", trim: " tourer-v ", transmission: "5MT", destination: " WINNIPEG ", deliveredCad: 35_000 });
    const invalid = [
      listing("wrong-make", { make: "Nissan" }),
      listing("wrong-model", { model: "Mark II" }),
      listing("wrong-trim", { trim: "Tourer S" }),
      listing("missing-trim", { trim: undefined }),
      listing("wrong-transmission", { transmission: "automatic" }),
      listing("missing-transmission", { transmission: undefined }),
      listing("wrong-destination", { destination: "Vancouver" }),
      listing("unavailable", { available: false }),
      listing("ineligible", { eligible: false }),
      listing("over-budget", { deliveredCad: 35_001 }),
      listing("missing-estimate", { deliveredCad: NaN }),
      listing("invalid-estimate", { deliveredCad: 0 }),
      listing("no-basis", { basis: " " }),
    ];
    expect(rank(search, [eligible, ...invalid.map((car,i) => ({...car, chassis: "ABC-123457" + i}))], []).map(match => match.ref)).toEqual(["eligible"]);
    expect(rank(search, invalid, [])).toEqual([]);
  });

  it("honours specific manual transmission requirements", () => {
    const candidates = [listing("five-speed", { transmission: "5MT", chassis: "JZX100-1234567" }), listing("unknown-speed", {chassis: "JZX100-1234568"})];
    expect(rank({ ...search, transmission: "5MT" }, candidates, []).map(match => match.ref)).toEqual(["five-speed"]);
  });

  it("ranks matching year, colour, condition and distance to target and returns at most three", () => {
    const candidates = [
      listing("wrong-colour", { colour: "Black", condition: 5 }),
      listing("older", { year: 1998, condition: 5 }),
      listing("lower-grade", { condition: 3.5 }),
      listing("further-from-target", { deliveredCad: 33_000 }),
      listing("closer-to-target", { deliveredCad: 31_900 }),
      listing("higher-grade", { condition: 4.5 }),
    ];
    expect(rank(search, candidates.map((car,i) => ({...car, chassis: "ABC-123457" + i})), []).map(match => match.ref)).toEqual([
      "higher-grade", "closer-to-target", "further-from-target",
    ]);
  });

  it("merges confirmed cross-source duplicates and retains every reference", () => {
    const a = listing("A1", { chassis: "JZX100-1234567", deliveredCad: 33_000 });
    const b = listing("B1", { source: "japan_stock", chassis: "jzx100 1234567", km: 96_100 });
    const c = listing("B2", { source: "japan_stock", chassis: "JZX100-1234568" });
    expect(rank(search, [a, b, b, c], [])).toMatchObject([
      { ref: "B1", sources: [{ source: "asnet", ref: "A1" }, { source: "japan_stock", ref: "B1" }] },
      { ref: "B2", sources: [{ source: "japan_stock", ref: "B2" }] },
    ]);
  });

  it("excludes the quoted car and its cross-feed alias before selecting three alternatives", () => {
    const quoted = listing("JS0", { source: "japan_stock", chassis: "JZX100-1234567" });
    const alias = listing("A1", { chassis: quoted.chassis });
    const alternatives = [8, 9, 0].map(n => listing("JS" + (n + 1), {
      source: "japan_stock", chassis: "JZX100-123456" + n, deliveredCad: 34_000,
    }));
    const cars = [quoted, alias, ...alternatives];
    expect(rank(search, cars, [], " js0 ").map(car => car.ref).sort()).toEqual(["JS1", "JS9", "JS10"].sort());
    expect(rank(search, cars, [], null)[0].sources).toHaveLength(2);
  });

  it("withholds unresolved cross-source duplicate candidates", () => {
    const a = listing("A1", { chassis: "JZX100" });
    const b = listing("B1", { source: "japan_stock", chassis: "JZX100" });
    const separate = listing("A2", { colour: "Black" });
    expect(rank(search, [a, b, separate], []).map(match => match.ref)).toEqual(["A2"]);
    expect(rank(search, [a, { ...b, chassis: "JZX100-1234567" }], [])).toEqual([]);
  });

  it("withholds inconsistent identity claims including a different model or contradictory chassis for a reused reference", () => {
    const a = listing("A1", { chassis: "JZX100-1234567" });
    const b = listing("B1", { source: "japan_stock", chassis: a.chassis, model: "Mark II" });
    expect(rank(search, [a, b], [])).toEqual([]);
    expect(rank(search, [a, { ...a, chassis: "JZX100-1234568" }], [])).toEqual([]);
  });

  it("preserves source references through an overlap and reuses only a qualifying listing estimate", () => {
    const a = listing("A1", { available: false });
    const b = { ...a, chassis: "JZX100-1234567" };
    const c = listing("B1", { source: "japan_stock", chassis: b.chassis });
    expect(rank(search, [a, c, b], [])).toMatchObject([
      { ref: "B1", available: true, sources: [{ source: "asnet", ref: "A1" }, { source: "japan_stock", ref: "B1" }] },
    ]);
  });

  it("recognizes prior vehicles through alternate references and chassis IDs even after meaningful price drops", () => {
    const old = previous(listing("A1", { chassis: "JZX100-1234567", deliveredCad: 34_000 }), [
      { source: "asnet", ref: "A1" }, { source: "japan_stock", ref: "B1" },
    ]);
    const alias = listing("B1", { source: "japan_stock", deliveredCad: 33_000 });
    expect(rank(search, [alias], [old])).toEqual([]);
    expect(rank(search, [{ ...alias, deliveredCad: 32_300 }], [old])).toHaveLength(0);
    const relisted = { ...alias, ref: "B2", chassis: "jzx100-1234567", deliveredCad: 32_300 };
    expect(rank(search, [relisted], [old])).toHaveLength(0);
    expect(rank(search, [relisted], [old, previous({ ...old, deliveredCad: 32_900 })])).toEqual([]);
    expect(rank(search, [relisted], [{ ...old, destination: "Calgary" }])).toEqual([]);
    expect(rank(search, [relisted], [{ ...old, deliveredCad: Infinity }])).toEqual([]);
    expect(rank(search, [{ ...relisted, ref: "B3", chassis: undefined }], [old])).toEqual([]);
  });

  it("omits unapproved photo URLs and preserves approved photos without mutating listings", () => {
    const unapproved = listing("A1", { chassis: "JZX100-1234567", photoUrl: "https://example.com/private.jpg" });
    const approved = listing("A2", { chassis: "JZX100-1234568", photoAllowed: true, photoUrl: "https://example.com/approved.jpg" });
    const rawUnapproved = { ...unapproved, inventoryUrl: "https://example.com/private" };
    const matches = rank(search, [rawUnapproved, approved], []);
    expect(matches[0]).not.toHaveProperty("photoUrl");
    expect(matches[0]).not.toHaveProperty("inventoryUrl");
    expect(matches[1].photoUrl).toBe(approved.photoUrl);
    expect(unapproved.photoUrl).toBe("https://example.com/private.jpg");
  });
});

it("discloses every allowed deviation and puts the exact match first", () => {
  const request = { ...search, maxKm: 100000 };
  const near = listing("near", { year: 2001, condition: 5, colour: "Blue", km: 110000 });
  const result = rank(request, [near, listing("exact")], []);
  expect(result.map(car => car.ref)).toEqual(["exact", "near"]);
  expect(result[1].deviations).toEqual([
    "2 years newer than requested", "10,000 km above your preference", "Blue instead of White",
  ]);
  for (const overrides of [{km: 110001}, {km: undefined}, {year: 1996}, {year: 2002}, {colour: undefined}]) {
    expect(rank(request, [{ ...near, ...overrides }], [])).toEqual([]);
  }
});

it("allows two years on either side of a requested range", () => {
  const range = { ...search, preferredYear: undefined, minYear: 1995, maxYear: 1999 };
  for (const year of [1993, 2001]) expect(rank(range, [listing("a", {year})], [])).toHaveLength(1);
  for (const year of [1992, 2002]) expect(rank(range, [listing("a", {year})], [])).toHaveLength(0);
});

it("requires positive evidence for specified equipment and minimum auction grade", () => {
  const request = { ...search, engine: "1JZ", drivetrain: "RWD", minGrade: 4 };
  const good = listing("a", { engine: "1JZ", drivetrain: "RWD" });
  expect(rank(request, [good], [])).toHaveLength(1);
  for (const overrides of [{engine: undefined}, {drivetrain: "AWD"}, {condition: undefined}, {condition: 3.5}]) {
    expect(rank(request, [{ ...good, ...overrides }], [])).toEqual([]);
  }
});

it("withholds possible same-feed relists without a reliable chassis", () => {
  expect(rank(search, [listing("X"), listing("Y")], [])).toEqual([]);
});
