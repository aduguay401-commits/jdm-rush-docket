export type Source = "asnet" | "japan_stock";
export interface Listing {
  source: Source;
  ref: string;
  chassis?: string;
  year: number;
  make: string;
  model: string;
  trim?: string;
  transmission?: string;
  drivetrain?: string;
  engine?: string;
  colour?: string;
  km?: number;
  condition?: number;
  available: boolean;
  eligible: boolean;
  destination: string;
  deliveredCad: number;
  basis: string;
  photoUrl?: string;
  photoAllowed: boolean;
}
export interface Search {
  make: string;
  model: string;
  destination: string;
  trim?: string;
  transmission?: string;
  drivetrain?: string;
  engine?: string;
  minGrade?: number;
  maxCad?: number;
  targetCad?: number;
  preferredYear?: number;
  minYear?: number;
  maxYear?: number;
  maxKm?: number;
  colour?: string;
}
export interface Match extends Listing {
  deviations?: string[];
  sources: { source: Source; ref: string }[];
}
export interface Snapshot extends Match {
  reference: string;
}
