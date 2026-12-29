export type VehicleType = "regular" | "suv";
export type DutyType = "duty-free" | "full-duty";
export type DestinationCity =
  | "victoria-bc"
  | "duncan-bc"
  | "richmond-bc"
  | "kamloops-bc"
  | "kelowna-bc"
  | "okanagan-bc"
  | "regina-sk"
  | "saskatoon-sk"
  | "winnipeg-mb"
  | "toronto-on"
  | "calgary-ab"
  | "edmonton-ab"
  | "montreal-qc";

type Province = "BC" | "SK" | "MB" | "ON" | "AB" | "QC";

export type CalculatorInput = {
  vehiclePriceJPY: number;
  destinationCity: DestinationCity;
  vehicleType: VehicleType;
  dutyType: DutyType;
  exchangeRate: number;
};

export type FeeBreakdown = {
  input: CalculatorInput;
  destinationLabel: string;
  province: Province;
  vehicleValueCAD: number;
  dealerPriceCAD: number;
  shippingInsuranceJPY: number;
  shippingInsuranceCAD: number;
  exportAgentFeeJPY: number;
  exportAgentFeeCAD: number;
  jdmRushFeeCAD: number;
  dutyRate: number;
  dutyCAD: number;
  exciseTaxCAD: number;
  gstRate: number;
  gstCAD: number;
  wwsTerminalFeeCAD: number;
  brokerageFeeCAD: number;
  networkFeeCAD: number;
  financeAdminFeeCAD: number;
  transportCostCAD: number;
  valueForDutyCAD: number;
  valueForGSTCAD: number;
  totalDeliveredCAD: number;
};

// ── Loop 2.1-i: SUV model lookup (for quote endpoint vehicleType) ───────

/**
 * Curated set of model names that should be treated as SUVs for transport
 * pricing.  Lowercased, matched case-insensitively.  Easy to edit: just
 * add/remove entries.  Defaults to "regular" for anything not listed.
 */
export const SUV_MODELS = new Set([
  "4runner",
  "armada",
  "cx-5",
  "cx-7",
  "cx-9",
  "cr-v",
  "forester",
  "harrier",
  "highlander",
  "kluger",
  "land cruiser",
  "land cruiser prado",
  "murano",
  "outlander",
  "pajero",
  "pathfinder",
  "pilot",
  "rav4",
  "rx",
  "sequoia",
  "tribeca",
  "vanguard",
  "x-trail",
  "x3",
  "x5",
]);

/**
 * Return "suv" if the model matches any SUV entry by contains/startsWith,
 * "regular" otherwise.  Trim/variant matching ensures "RAV4 Hybrid" and
 * "Land Cruiser Prado/70" classify correctly.
 */
export function classifyVehicleType(model: string | null): VehicleType {
  if (!model) return "regular";
  const m = model.trim().toLowerCase();
  for (const suv of SUV_MODELS) {
    // Must start at beginning or be a variant ("... Prado/70" matches "land cruiser prado")
    if (m === suv || m.startsWith(suv + " ") || m.includes(" " + suv)) {
      return "suv";
    }
  }
  return "regular";
}

const FEES = {
  shippingInsuranceJPY: 250000,
  exciseTaxCAD: 100,
  gstRate: 0.05,
  wwsTerminalFeeCAD: 508.77,
  brokerageFeeCAD: 375,
  networkFeeCAD: 800,
  financeAdminFeeCAD: 225,
} as const;

const DUTY_RATES: Record<DutyType, number> = {
  "duty-free": 0,
  "full-duty": 0.061,
};

const TRANSPORT_COSTS: Record<
  VehicleType,
  Record<DestinationCity, { cost: number; province: Province; label: string }>
> = {
  regular: {
    "victoria-bc": { cost: 603.75, province: "BC", label: "Victoria, Vancouver Island" },
    "duncan-bc": { cost: 708.75, province: "BC", label: "Duncan, Vancouver Island" },
    "richmond-bc": { cost: 262.5, province: "BC", label: "Richmond" },
    "kamloops-bc": { cost: 630, province: "BC", label: "Kamloops" },
    "kelowna-bc": { cost: 630, province: "BC", label: "Kelowna" },
    "okanagan-bc": { cost: 630, province: "BC", label: "Okanagan" },
    "regina-sk": { cost: 1785, province: "SK", label: "Regina" },
    "saskatoon-sk": { cost: 1785, province: "SK", label: "Saskatoon & Surrounding" },
    "winnipeg-mb": { cost: 1785, province: "MB", label: "Winnipeg & Surrounding" },
    "toronto-on": { cost: 2300, province: "ON", label: "Toronto/Ottawa & Surrounding" },
    "calgary-ab": { cost: 787.5, province: "AB", label: "Calgary/Airdrie & Surrounding" },
    "edmonton-ab": { cost: 787.5, province: "AB", label: "Edmonton/Sherwood Park & Surrounding" },
    "montreal-qc": { cost: 2205, province: "QC", label: "Montreal & Surrounding" },
  },
  suv: {
    "victoria-bc": { cost: 761.25, province: "BC", label: "Victoria, Vancouver Island" },
    "duncan-bc": { cost: 866.25, province: "BC", label: "Duncan, Vancouver Island" },
    "richmond-bc": { cost: 420, province: "BC", label: "Richmond" },
    "kamloops-bc": { cost: 787.5, province: "BC", label: "Kamloops" },
    "kelowna-bc": { cost: 787.5, province: "BC", label: "Kelowna" },
    "okanagan-bc": { cost: 787.5, province: "BC", label: "Okanagan" },
    "regina-sk": { cost: 1935, province: "SK", label: "Regina" },
    "saskatoon-sk": { cost: 1935, province: "SK", label: "Saskatoon & Surrounding" },
    "winnipeg-mb": { cost: 1935, province: "MB", label: "Winnipeg & Surrounding" },
    "toronto-on": { cost: 2510, province: "ON", label: "Toronto/Ottawa & Surrounding" },
    "calgary-ab": { cost: 945, province: "AB", label: "Calgary/Airdrie & Surrounding" },
    "edmonton-ab": { cost: 945, province: "AB", label: "Edmonton/Sherwood Park & Surrounding" },
    "montreal-qc": { cost: 2520, province: "QC", label: "Montreal & Surrounding" },
  },
};

const DESTINATION_CITY_ALIASES: Record<string, DestinationCity> = {
  // Canonical slugs
  "victoria-bc": "victoria-bc",
  "duncan-bc": "duncan-bc",
  "richmond-bc": "richmond-bc",
  "kamloops-bc": "kamloops-bc",
  "kelowna-bc": "kelowna-bc",
  "okanagan-bc": "okanagan-bc",
  "regina-sk": "regina-sk",
  "saskatoon-sk": "saskatoon-sk",
  "winnipeg-mb": "winnipeg-mb",
  "toronto-on": "toronto-on",
  "calgary-ab": "calgary-ab",
  "edmonton-ab": "edmonton-ab",
  "montreal-qc": "montreal-qc",

  // Human-readable aliases
  victoria: "victoria-bc",
  duncan: "duncan-bc",
  richmond: "richmond-bc",
  kamloops: "kamloops-bc",
  kelowna: "kelowna-bc",
  okanagan: "okanagan-bc",
  regina: "regina-sk",
  saskatoon: "saskatoon-sk",
  winnipeg: "winnipeg-mb",
  toronto: "toronto-on",
  ottawa: "toronto-on",
  calgary: "calgary-ab",
  edmonton: "edmonton-ab",
  montreal: "montreal-qc",
  vancouver: "richmond-bc",
  halifax: "montreal-qc",
  "vancouver/richmond": "richmond-bc",
  "kelowna/okanagan": "kelowna-bc",
  "toronto/ottawa": "toronto-on",

  // Province variants
  "victoria bc": "victoria-bc",
  "duncan bc": "duncan-bc",
  "richmond bc": "richmond-bc",
  "kamloops bc": "kamloops-bc",
  "kelowna bc": "kelowna-bc",
  "okanagan bc": "okanagan-bc",
  "regina sk": "regina-sk",
  "saskatoon sk": "saskatoon-sk",
  "winnipeg mb": "winnipeg-mb",
  "winnipeg manitoba": "winnipeg-mb",
  "toronto on": "toronto-on",
  "toronto ontario": "toronto-on",
  "ottawa on": "toronto-on",
  "ottawa ontario": "toronto-on",
  "calgary ab": "calgary-ab",
  "calgary alberta": "calgary-ab",
  "edmonton ab": "edmonton-ab",
  "edmonton alberta": "edmonton-ab",
  "montreal qc": "montreal-qc",
  "montreal quebec": "montreal-qc",
  "vancouver bc": "richmond-bc",
  "vancouver british columbia": "richmond-bc",
  "vancouver/richmond bc": "richmond-bc",
  "kelowna/okanagan bc": "kelowna-bc",
  "toronto/ottawa on": "toronto-on",
  "halifax ns": "montreal-qc",
  "halifax nova scotia": "montreal-qc",

  // Comma variants
  "victoria, bc": "victoria-bc",
  "duncan, bc": "duncan-bc",
  "richmond, bc": "richmond-bc",
  "kamloops, bc": "kamloops-bc",
  "kelowna, bc": "kelowna-bc",
  "okanagan, bc": "okanagan-bc",
  "regina, sk": "regina-sk",
  "saskatoon, sk": "saskatoon-sk",
  "winnipeg, mb": "winnipeg-mb",
  "winnipeg, manitoba": "winnipeg-mb",
  "toronto, on": "toronto-on",
  "toronto, ontario": "toronto-on",
  "ottawa, on": "toronto-on",
  "ottawa, ontario": "toronto-on",
  "calgary, ab": "calgary-ab",
  "calgary, alberta": "calgary-ab",
  "edmonton, ab": "edmonton-ab",
  "edmonton, alberta": "edmonton-ab",
  "montreal, qc": "montreal-qc",
  "montreal, quebec": "montreal-qc",
  "vancouver, bc": "richmond-bc",
  "vancouver, british columbia": "richmond-bc",
  "vancouver/richmond, bc": "richmond-bc",
  "kelowna/okanagan, bc": "kelowna-bc",
  "toronto/ottawa, on": "toronto-on",
  "halifax, ns": "montreal-qc",
  "halifax, nova scotia": "montreal-qc",
};

const PROVINCE_SUFFIX_PATTERN =
  /(?:,\s*|\s+)(bc|british columbia|ab|alberta|sk|saskatchewan|mb|manitoba|on|ontario|qc|quebec|ns|nova scotia)$/i;

function round2(value: number): number {
  return Number(value.toFixed(2));
}

/**
 * The JDM Rush service fee, tiered by the vehicle's purchase price (the yen
 * price converted to CAD). The customer pays it up front as the deposit; the
 * final invoice lists it and credits the deposit. $500 of the deposit is
 * non-refundable.
 */
export const DEPOSIT_NON_REFUNDABLE_CAD = 500;

export function getJdmRushFee(vehicleValueCAD: number): number {
  if (vehicleValueCAD <= 10000) return 1000;
  if (vehicleValueCAD <= 20000) return 1500;
  if (vehicleValueCAD <= 30000) return 2000;
  return 3500;
}

function getExportAgentFeeJPY(priceJPY: number): number {
  if (priceJPY <= 1000000) {
    return 50000;
  }
  if (priceJPY <= 3000000) {
    return 50000 + (priceJPY - 1000000) * 0.08;
  }
  if (priceJPY <= 5000000) {
    return 50000 + 2000000 * 0.08 + (priceJPY - 3000000) * 0.05;
  }
  return 50000 + 2000000 * 0.08 + 2000000 * 0.05 + (priceJPY - 5000000) * 0.03;
}

export function normalizeDestinationCity(raw: string): DestinationCity | null {
  const trimmed = raw.trim();
  if (!trimmed) {
    return null;
  }

  const cleaned = trimmed.toLowerCase().replace(/\./g, "").replace(/\s+/g, " ");
  const cleanedNoComma = cleaned.replace(/,/g, " ").replace(/\s+/g, " ");
  const withoutProvince = cleanedNoComma.replace(PROVINCE_SUFFIX_PATTERN, "").trim();
  const cleanedSlug = cleanedNoComma.replace(/\s+/g, "-");
  const withoutProvinceSlug = withoutProvince.replace(/\s+/g, "-");

  const destinationCity =
    DESTINATION_CITY_ALIASES[cleaned] ??
    DESTINATION_CITY_ALIASES[cleanedNoComma] ??
    DESTINATION_CITY_ALIASES[cleanedSlug] ??
    DESTINATION_CITY_ALIASES[withoutProvince] ??
    DESTINATION_CITY_ALIASES[withoutProvinceSlug] ??
    null;

  if (!destinationCity) {
    console.warn(`[calculator] Unrecognized destination_city: '${raw}' could not be normalized`);
  }

  return destinationCity;
}

export function calculateImportCost(input: CalculatorInput): FeeBreakdown {
  const transportData = TRANSPORT_COSTS[input.vehicleType][input.destinationCity];
  const dutyRate = DUTY_RATES[input.dutyType];

  const vehicleValueCAD = input.vehiclePriceJPY * input.exchangeRate;
  const shippingInsuranceCAD = FEES.shippingInsuranceJPY * input.exchangeRate;
  const exportAgentFeeJPY = getExportAgentFeeJPY(input.vehiclePriceJPY);
  const exportAgentFeeCAD = exportAgentFeeJPY * input.exchangeRate;
  const jdmRushFeeCAD = getJdmRushFee(vehicleValueCAD);

  const valueForDutyCAD = vehicleValueCAD + shippingInsuranceCAD;
  const dutyCAD = valueForDutyCAD * dutyRate;
  const valueForGSTCAD = vehicleValueCAD + dutyCAD + FEES.exciseTaxCAD;
  const gstCAD = valueForGSTCAD * FEES.gstRate;
  const totalDeliveredCAD =
    vehicleValueCAD +
    shippingInsuranceCAD +
    dutyCAD +
    FEES.exciseTaxCAD +
    gstCAD +
    FEES.wwsTerminalFeeCAD +
    FEES.brokerageFeeCAD +
    jdmRushFeeCAD +
    exportAgentFeeCAD +
    FEES.networkFeeCAD +
    FEES.financeAdminFeeCAD +
    transportData.cost;
  return {
    input,
    destinationLabel: transportData.label,
    province: transportData.province,
    vehicleValueCAD: round2(vehicleValueCAD),
    dealerPriceCAD: round2(vehicleValueCAD),
    shippingInsuranceJPY: FEES.shippingInsuranceJPY,
    shippingInsuranceCAD: round2(shippingInsuranceCAD),
    exportAgentFeeJPY: round2(exportAgentFeeJPY),
    exportAgentFeeCAD: round2(exportAgentFeeCAD),
    jdmRushFeeCAD: round2(jdmRushFeeCAD),
    dutyRate: round2(dutyRate),
    dutyCAD: round2(dutyCAD),
    exciseTaxCAD: FEES.exciseTaxCAD,
    gstRate: FEES.gstRate,
    gstCAD: round2(gstCAD),
    wwsTerminalFeeCAD: FEES.wwsTerminalFeeCAD,
    brokerageFeeCAD: FEES.brokerageFeeCAD,
    networkFeeCAD: FEES.networkFeeCAD,
    financeAdminFeeCAD: FEES.financeAdminFeeCAD,
    transportCostCAD: round2(transportData.cost),
    valueForDutyCAD: round2(valueForDutyCAD),
    valueForGSTCAD: round2(valueForGSTCAD),
    totalDeliveredCAD: round2(totalDeliveredCAD),
  };
}

// ── Loop 3.2a-i: Card estimate (for Browse Japan Stock cards) ───────

export type CardEstimateInput = {
  vehiclePriceJPY: number;
  dutyType: DutyType;
  exchangeRate: number;
};

/**
 * Card estimate = full landed cost minus inland transport.
 *
 * A placeholder destination + vehicle type is used because neither affects
 * the result after stripping `transportCostCAD`.
 *
 * All fee constants live in this file — this is the single source.
 */
export function calculateCardEstimate(input: CardEstimateInput): number {
  const breakdown = calculateImportCost({
    vehiclePriceJPY: input.vehiclePriceJPY,
    destinationCity: "richmond-bc",
    vehicleType: "regular",
    dutyType: input.dutyType,
    exchangeRate: input.exchangeRate,
  });

  return round2(breakdown.totalDeliveredCAD - breakdown.transportCostCAD);
}

// ── Public calculator: every line the total is made of ──────────────────

export type BreakdownLine = { key: string; label: string; amountCAD: number };

/**
 * The lines of a breakdown, in the order the customer report shows them, with
 * the customer-facing labels. They always add up to totalDeliveredCAD (within
 * rounding), so the public calculator never hides a cost.
 */
export function breakdownLines(b: FeeBreakdown, networkFeeLabel = "JPY Auction Fee"): BreakdownLine[] {
  return [
    { key: "vehicle", label: "Vehicle Price", amountCAD: b.vehicleValueCAD },
    { key: "exportAgentFee", label: "Export Agent Fee", amountCAD: b.exportAgentFeeCAD },
    { key: "shippingInsurance", label: "Shipping & Marine Insurance", amountCAD: b.shippingInsuranceCAD },
    { key: "duty", label: "Import Duty", amountCAD: b.dutyCAD },
    { key: "exciseTax", label: "Excise Tax", amountCAD: b.exciseTaxCAD },
    { key: "gst", label: "GST (5%)", amountCAD: b.gstCAD },
    { key: "terminalFee", label: "WWS Terminal Fee", amountCAD: b.wwsTerminalFeeCAD },
    { key: "brokerageFee", label: "Brokerage Fee", amountCAD: b.brokerageFeeCAD },
    { key: "networkFee", label: networkFeeLabel, amountCAD: b.networkFeeCAD },
    { key: "financeAdminFee", label: "Finance & Admin Fee", amountCAD: b.financeAdminFeeCAD },
    { key: "jdmRushFee", label: "JDM Rush Import Fee", amountCAD: b.jdmRushFeeCAD },
    { key: "delivery", label: `Delivery to ${b.destinationLabel}`, amountCAD: b.transportCostCAD },
  ];
}

// The quote form submits a calculator key. Preserve free-form customer cities.
export function displayDestination(city: string): string {
  const slug = city.trim().toLowerCase();
  if (!Object.hasOwn(TRANSPORT_COSTS.regular, slug)) return city;
  const [name, province] = slug.split("-");
  return name[0].toUpperCase() + name.slice(1) + ", " + province.toUpperCase();
}
