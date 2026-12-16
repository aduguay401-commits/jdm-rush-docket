"use client";

import { briefSummary, guidance, readinessOf } from "@/lib/dockets/qualification";

import Link from "next/link";
import { use, useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent, type DragEvent } from "react";
import { useRouter } from "next/navigation";

import CustomerCommunicationTimeline, {
  type TimelineCustomerQuestion,
  type TimelineMarcusQuestion,
} from "@/components/CustomerCommunicationTimeline";
import SuccessToast from "@/components/SuccessToast";
import VehicleRequestEditor from "@/components/VehicleRequestEditor";
import { createBrowserSupabaseClient, createBrowserSupabaseClientWithAuth } from "@/lib/supabase/client";
import { InvoiceLedger } from "./InvoiceLedger";
import { ShipmentPanel } from "./ShipmentPanel";
import { getCustomerHomeBaseUrl, getCustomerReportUrl } from "@/lib/urls";
import { resolveChosenPath } from "@/lib/agreements/templates";

type Docket = {
  id: string;
  questions_url_token: string | null;
  report_url_token: string | null;
  status: string | null;
  chosen_path: string | null;
  selected_path: string | null;
  agreement_sent_at?: string | null;
  agreement_signed?: boolean | null;
  deposit_paid?: boolean | null;
  customer_first_name: string | null;
  customer_last_name: string | null;
  customer_email: string | null;
  customer_phone: string | null;
  lead_source_detail: Record<string, unknown> | null;
  vehicle_year: string | null;
  vehicle_make: string | null;
  vehicle_model: string | null;
  vehicle_description: string | null;
  budget_bracket: string | null;
  destination_city: string | null;
  destination_province: string | null;
  timeline: string | null;
  additional_notes: string | null;
  research_draft: unknown | null;
  is_flagged?: boolean | null;
  is_archived?: boolean | null;
  archived_at?: string | null;
};

type SmsLogItem = {
  id: string;
  sms_type: string | null;
  status: string | null;
  to_last4: string | null;
  error_code: string | null;
  error_message: string | null;
  created_at: string | null;
};

type AuctionResearchRecord = {
  hammer_price_low_jpy: number | string | null;
  hammer_price_high_jpy: number | string | null;
  recommended_max_bid_jpy: number | string | null;
  sales_history_notes: string | null;
  auction_listings: unknown;
};

type PrivateDealerOptionRecord = {
  option_number: number | null;
  year: string | null;
  make: string | null;
  model: string | null;
  grade: string | null;
  mileage: string | null;
  colour: string | null;
  transmission: string | null;
  trim: string | null;
  dealer_price_jpy: number | string | null;
  dealer_price_cad: number | string | null;
  photos: unknown;
  sales_sheet_url: string | null;
  marcus_notes: string | null;
};

type ReportEmailLog = {
  sent_at: string | null;
};

type CustomerAnswer = {
  id: string;
  question_text: string;
  answer_text: string | null;
  answered_at: string | null;
};

type SentQuestion = {
  id: string;
  question_text: string;
  created_at: string;
};

type CustomerSubmittedQuestion = {
  id: string;
  question_text: string;
  created_at: string | null;
  read_at: string | null;
};

type AuctionListingForm = {
  lotTitle: string;
  specs: string;
  photos: string[];
};

type TransmissionType = "Manual" | "Auto";

type DealerOptionForm = {
  optionNumber: 1 | 2 | 3 | 4 | 5 | 6;
  expanded: boolean;
  year: string;
  make: string;
  model: string;
  grade: string;
  mileage: string;
  colour: string;
  transmission: TransmissionType;
  trim: string;
  dealerPriceJpy: string;
  dealerPriceCad: string;
  photos: string[];
  salesSheetUrl: string;
  notes: string;
};

type ResearchDraft = {
  hammerPriceLowJpy: string;
  hammerPriceHighJpy: string;
  recommendedMaxBidJpy: string;
  salesHistoryNotes: string;
  overallNotes: string;
  auctionListings: AuctionListingForm[];
  dealerOptions: DealerOptionForm[];
  sectionExpanded?: {
    auction: boolean;
    dealer: boolean;
  };
};

type ResearchSubmitPayload = {
  hammerPriceLowJpy?: number;
  hammerPriceHighJpy?: number;
  recommendedMaxBidJpy?: number;
  salesHistoryNotes?: string;
  auctionListings?: Array<{ lotTitle: string; specs: string; photos: string[] }>;
  privateDealerOptions?: Array<{
    optionNumber: number;
    year: string;
    make: string;
    model: string;
    grade: string;
    mileage: string;
    colour: string;
    transmission: TransmissionType;
    trim: string;
    dealerPriceJpy: number;
    photos: string[];
    salesSheetUrl: string;
    notes: string;
  }>;
  overallNotes: string;
};

type PhotoUploadDropzoneProps = {
  disabled: boolean;
  isUploading: boolean;
  label: string;
  onFilesSelected: (files: FileList | null) => void;
};

const MAX_QUESTIONS = 10;
const RESEARCH_SUBMIT_ERROR_MESSAGE =
  "Unable to submit research. Please check all fields and try again, or contact support at adam@jdmrushimports.ca";
const QUESTIONS_BASE_STATUS = "questions_sent";
const QUESTIONS_SENT_SUCCESS_MESSAGE =
  "Questions sent to customer. You'll receive an email when the customer submits their answers. Once notified, log back in to review their responses and proceed with research.";
const DASHBOARD_REFRESH_FLAG = "dashboard_needs_refresh";
const DASHBOARD_SUCCESS_MESSAGE_KEY = "dashboard_success_message";
const STATUS_ORDER = [
  "new",
  "questions_sent",
  "answers_received",
  "research_in_progress",
  "report_sent",
  "decision_made",
  "sold_in_delivery",
  "unresponsive",
  "paused",
  "cleared",
  "lost",
] as const;
const STATUS_LABELS: Record<string, string> = {
  new: "New",
  questions_sent: "Questions Sent",
  answers_received: "Answers Received",
  research_in_progress: "Research In Progress",
  report_sent: "Report Sent",
  decision_made: "Decision Made",
  sold_in_delivery: "In Delivery",
  cleared: "Cleared",
  lost: "Lost",
  paused: "Paused",
  unresponsive: "Unresponsive",
};
const SALES_SHEET_ACCEPT = "application/pdf,image/jpeg,image/png,image/heic,image/webp";
const SALES_SHEET_MIME_TYPES = new Set(SALES_SHEET_ACCEPT.split(","));

const INITIAL_AUCTION_LISTING: AuctionListingForm = {
  lotTitle: "",
  specs: "",
  photos: [],
};

const INITIAL_DEALER_OPTIONS: DealerOptionForm[] = [
  {
    optionNumber: 1,
    expanded: true,
    year: "",
    make: "",
    model: "",
    grade: "",
    mileage: "",
    colour: "",
    transmission: "Manual",
    trim: "",
    dealerPriceJpy: "",
    dealerPriceCad: "",
    photos: [],
    salesSheetUrl: "",
    notes: "",
  },
  {
    optionNumber: 2,
    expanded: false,
    year: "",
    make: "",
    model: "",
    grade: "",
    mileage: "",
    colour: "",
    transmission: "Manual",
    trim: "",
    dealerPriceJpy: "",
    dealerPriceCad: "",
    photos: [],
    salesSheetUrl: "",
    notes: "",
  },
  {
    optionNumber: 3,
    expanded: false,
    year: "",
    make: "",
    model: "",
    grade: "",
    mileage: "",
    colour: "",
    transmission: "Manual",
    trim: "",
    dealerPriceJpy: "",
    dealerPriceCad: "",
    photos: [],
    salesSheetUrl: "",
    notes: "",
  },
  {
    optionNumber: 4,
    expanded: false,
    year: "",
    make: "",
    model: "",
    grade: "",
    mileage: "",
    colour: "",
    transmission: "Manual",
    trim: "",
    dealerPriceJpy: "",
    dealerPriceCad: "",
    photos: [],
    salesSheetUrl: "",
    notes: "",
  },
  {
    optionNumber: 5,
    expanded: false,
    year: "",
    make: "",
    model: "",
    grade: "",
    mileage: "",
    colour: "",
    transmission: "Manual",
    trim: "",
    dealerPriceJpy: "",
    dealerPriceCad: "",
    photos: [],
    salesSheetUrl: "",
    notes: "",
  },
  {
    optionNumber: 6,
    expanded: false,
    year: "",
    make: "",
    model: "",
    grade: "",
    mileage: "",
    colour: "",
    transmission: "Manual",
    trim: "",
    dealerPriceJpy: "",
    dealerPriceCad: "",
    photos: [],
    salesSheetUrl: "",
    notes: "",
  },
];

function createInitialAuctionListings() {
  return [] as AuctionListingForm[];
}

function createStarterAuctionListing() {
  return { ...INITIAL_AUCTION_LISTING };
}

function createInitialDealerOptions() {
  return [] as DealerOptionForm[];
}

function createDealerOption(optionNumber: 1 | 2 | 3 | 4 | 5 | 6, expanded = true) {
  const template = INITIAL_DEALER_OPTIONS.find((option) => option.optionNumber === optionNumber) ?? INITIAL_DEALER_OPTIONS[0];

  return {
    ...template,
    optionNumber,
    expanded,
    photos: [...template.photos],
  };
}

function createAllDealerOptions() {
  return INITIAL_DEALER_OPTIONS.map((option) => ({
    ...option,
    photos: [...option.photos],
  }));
}

function getNextDealerOptionNumber(options: DealerOptionForm[]) {
  const existingNumbers = new Set(options.map((option) => option.optionNumber));

  return ([1, 2, 3, 4, 5, 6] as const).find((optionNumber) => !existingNumbers.has(optionNumber)) ?? null;
}

function createEmptyResearchDraft(): ResearchDraft {
  return {
    hammerPriceLowJpy: "",
    hammerPriceHighJpy: "",
    recommendedMaxBidJpy: "",
    salesHistoryNotes: "",
    overallNotes: "",
    auctionListings: createInitialAuctionListings(),
    dealerOptions: createInitialDealerOptions(),
    sectionExpanded: {
      auction: false,
      dealer: false,
    },
  };
}

function toDraftString(value: unknown) {
  return typeof value === "string" || typeof value === "number" ? String(value) : "";
}

function normalizeDraftStringArray(value: unknown) {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
}

function normalizeAuctionListingDraft(value: unknown): AuctionListingForm {
  const listing = value && typeof value === "object" ? (value as Partial<AuctionListingForm>) : {};

  return {
    lotTitle: toDraftString(listing.lotTitle),
    specs: toDraftString(listing.specs),
    photos: normalizeDraftStringArray(listing.photos),
  };
}

function normalizeDealerOptionDraft(value: unknown, fallback: DealerOptionForm): DealerOptionForm {
  const option = value && typeof value === "object" ? (value as Partial<DealerOptionForm>) : {};
  const rawOptionNumber =
    typeof option.optionNumber === "number" && option.optionNumber >= 1 && option.optionNumber <= 6
      ? option.optionNumber
      : fallback.optionNumber;

  return {
    optionNumber: rawOptionNumber as 1 | 2 | 3 | 4 | 5 | 6,
    expanded: typeof option.expanded === "boolean" ? option.expanded : fallback.expanded,
    year: toDraftString(option.year),
    make: toDraftString(option.make),
    model: toDraftString(option.model),
    grade: toDraftString(option.grade),
    mileage: toDraftString(option.mileage),
    colour: toDraftString(option.colour),
    transmission: option.transmission === "Auto" || option.transmission === "Manual" ? option.transmission : "Manual",
    trim: toDraftString(option.trim),
    dealerPriceJpy: toDraftString(option.dealerPriceJpy),
    dealerPriceCad: toDraftString(option.dealerPriceCad),
    photos: normalizeDraftStringArray(option.photos),
    salesSheetUrl: toDraftString(option.salesSheetUrl),
    notes: toDraftString(option.notes),
  };
}

function hasMeaningfulAuctionListingData(listing: AuctionListingForm) {
  return listing.lotTitle.trim().length > 0 || listing.specs.trim().length > 0 || listing.photos.length > 0;
}

function hasDealerMeaningfulData(options: DealerOptionForm[]) {
  return options.some((option) =>
    [
      option.year,
      option.make,
      option.model,
      option.grade,
      option.mileage,
      option.colour,
      option.trim,
      option.dealerPriceJpy,
      option.dealerPriceCad,
      option.salesSheetUrl,
      option.notes,
    ].some((value) => value.trim().length > 0) || option.photos.length > 0
  );
}

function hasAuctionMeaningfulData({
  hammerPriceLowJpy,
  hammerPriceHighJpy,
  recommendedMaxBidJpy,
  auctionListings,
  auctionExpanded,
}: {
  hammerPriceLowJpy: string;
  hammerPriceHighJpy: string;
  recommendedMaxBidJpy: string;
  auctionListings: AuctionListingForm[];
  auctionExpanded: boolean;
}) {
  const hasListingData = auctionListings.some(hasMeaningfulAuctionListingData);
  const hasPositiveAuctionPrice = [hammerPriceLowJpy, hammerPriceHighJpy, recommendedMaxBidJpy].some((value) => {
    const numeric = Number(value);
    return Number.isFinite(numeric) && numeric > 0;
  });

  return hasListingData || (auctionExpanded && hasPositiveAuctionPrice);
}

function getDataAwareSectionExpanded(draft: ResearchDraft) {
  if (draft.sectionExpanded) {
    return draft.sectionExpanded;
  }

  return {
    auction: hasAuctionMeaningfulData({
      hammerPriceLowJpy: draft.hammerPriceLowJpy,
      hammerPriceHighJpy: draft.hammerPriceHighJpy,
      recommendedMaxBidJpy: draft.recommendedMaxBidJpy,
      auctionListings: draft.auctionListings,
      auctionExpanded: false,
    }),
    dealer: hasDealerMeaningfulData(draft.dealerOptions),
  };
}

function splitSubmittedResearchNotes(value: unknown) {
  const notes = toDraftString(value);
  const [salesHistoryNotes = "", ...recommendationParts] = notes.split(/\n{2,}/);

  return {
    salesHistoryNotes,
    overallNotes: recommendationParts.join("\n\n"),
  };
}

function normalizeResearchDraft(value: unknown): ResearchDraft | null {
  if (!value || typeof value !== "object") {
    return null;
  }

  const draft = value as Partial<ResearchDraft>;
  const auctionListings = Array.isArray(draft.auctionListings)
    ? draft.auctionListings.map(normalizeAuctionListingDraft)
    : createInitialAuctionListings();
  const dealerOptionDrafts = Array.isArray(draft.dealerOptions) ? draft.dealerOptions : [];
  const dealerOptions = createAllDealerOptions().flatMap((fallback) => {
    const savedOption = dealerOptionDrafts.find((option) => {
      if (!option || typeof option !== "object") {
        return false;
      }

      return (option as Partial<DealerOptionForm>).optionNumber === fallback.optionNumber;
    });

    return savedOption ? [normalizeDealerOptionDraft(savedOption, fallback)] : [];
  });
  const sectionExpanded =
    draft.sectionExpanded &&
    typeof draft.sectionExpanded === "object" &&
    typeof draft.sectionExpanded.auction === "boolean" &&
    typeof draft.sectionExpanded.dealer === "boolean"
      ? {
          auction: draft.sectionExpanded.auction,
          dealer: draft.sectionExpanded.dealer,
        }
      : undefined;

  return {
    hammerPriceLowJpy: toDraftString(draft.hammerPriceLowJpy),
    hammerPriceHighJpy: toDraftString(draft.hammerPriceHighJpy),
    recommendedMaxBidJpy: toDraftString(draft.recommendedMaxBidJpy),
    salesHistoryNotes: toDraftString(draft.salesHistoryNotes),
    overallNotes: toDraftString(draft.overallNotes),
    auctionListings,
    dealerOptions,
    ...(sectionExpanded ? { sectionExpanded } : {}),
  };
}

function normalizeSubmittedResearchDraft(
  auctionResearch: AuctionResearchRecord | null,
  dealerOptionRows: PrivateDealerOptionRecord[]
): ResearchDraft {
  const submittedNotes = splitSubmittedResearchNotes(auctionResearch?.sales_history_notes);
  const dealerOptionsByNumber = new Map(
    dealerOptionRows
      .filter((option) => typeof option.option_number === "number")
      .map((option) => [option.option_number, option])
  );

  return {
    hammerPriceLowJpy: toDraftString(auctionResearch?.hammer_price_low_jpy),
    hammerPriceHighJpy: toDraftString(auctionResearch?.hammer_price_high_jpy),
    recommendedMaxBidJpy: toDraftString(auctionResearch?.recommended_max_bid_jpy),
    salesHistoryNotes: submittedNotes.salesHistoryNotes,
    overallNotes: submittedNotes.overallNotes,
    auctionListings:
      Array.isArray(auctionResearch?.auction_listings) && auctionResearch.auction_listings.length > 0
        ? auctionResearch.auction_listings.map(normalizeAuctionListingDraft)
        : createInitialAuctionListings(),
    dealerOptions: createAllDealerOptions().flatMap((fallback) => {
      const savedOption = dealerOptionsByNumber.get(fallback.optionNumber);

      if (!savedOption) {
        return [];
      }

      return [{
        optionNumber: fallback.optionNumber,
        expanded: true,
        year: toDraftString(savedOption.year),
        make: toDraftString(savedOption.make),
        model: toDraftString(savedOption.model),
        grade: toDraftString(savedOption.grade),
        mileage: toDraftString(savedOption.mileage),
        colour: toDraftString(savedOption.colour),
        transmission: savedOption.transmission === "Auto" || savedOption.transmission === "Manual" ? savedOption.transmission : "Manual",
        trim: toDraftString(savedOption.trim),
        dealerPriceJpy: toDraftString(savedOption.dealer_price_jpy),
        dealerPriceCad: toDraftString(savedOption.dealer_price_cad),
        photos: normalizeDraftStringArray(savedOption.photos),
        salesSheetUrl: toDraftString(savedOption.sales_sheet_url),
        notes: toDraftString(savedOption.marcus_notes),
      }];
    }),
  };
}

async function getUserRole(userId: string, supabase: ReturnType<typeof createBrowserSupabaseClient>) {
  const byId = await supabase
    .from("profiles")
    .select("role")
    .eq("id", userId)
    .maybeSingle();

  if (byId.data?.role) {
    return byId.data.role as string;
  }

  const byUserId = await supabase
    .from("profiles")
    .select("role")
    .eq("user_id", userId)
    .maybeSingle();

  if (byUserId.data?.role) {
    return byUserId.data.role as string;
  }

  return null;
}

function cleanFileName(value: string) {
  return value.replace(/[^a-zA-Z0-9._-]/g, "_");
}

function formatStatus(status: string | null | undefined) {
  const normalized = status ?? "new";
  return STATUS_LABELS[normalized] ?? normalized;
}

function formatReportDate(timestamp: string | null) {
  if (!timestamp) {
    return null;
  }

  const date = new Date(timestamp);
  if (Number.isNaN(date.getTime())) {
    return null;
  }

  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(date);
}

function formatReportSentMessage(timestamp: string | null) {
  const formattedDate = formatReportDate(timestamp);
  return formattedDate ? `Report sent to customer on ${formattedDate}.` : "Report sent to customer.";
}

function formatDraftSavedAgo(savedAt: string, now: number) {
  const savedTime = new Date(savedAt).getTime();
  if (!Number.isFinite(savedTime)) {
    return "0 seconds ago";
  }

  const seconds = Math.max(0, Math.floor((now - savedTime) / 1000));
  if (seconds < 60) {
    return `${seconds} second${seconds === 1 ? "" : "s"} ago`;
  }

  const minutes = Math.floor(seconds / 60);
  return `${minutes} minute${minutes === 1 ? "" : "s"} ago`;
}

function formatChosenPath(path: string | null | undefined) {
  if (path === "private_dealer") {
    return "Private Dealer";
  }

  if (path === "auction") {
    return "Auction";
  }

  return path ? path.replace(/_/g, " ") : "Path not specified";
}

function getCustomerDisplayName(docket: Docket | null) {
  const name = [docket?.customer_first_name, docket?.customer_last_name]
    .filter((value): value is string => typeof value === "string" && value.trim().length > 0)
    .join(" ");

  return name || "this customer";
}

function getCustomerFirstName(docket: Docket | null) {
  return docket?.customer_first_name?.trim() || "customer";
}

function formatJpy(value: string | number | null | undefined) {
  const amount = typeof value === "number" ? value : Number(value);
  return Number.isFinite(amount) && amount > 0 ? `¥${amount.toLocaleString()}` : "N/A";
}

function formatCad(value: string | number | null | undefined) {
  const amount = typeof value === "number" ? value : Number(value);
  return Number.isFinite(amount) && amount > 0
    ? amount.toLocaleString("en-CA", { style: "currency", currency: "CAD" })
    : "N/A";
}

function formatDealerOptionHeader(option: DealerOptionForm) {
  const vehicle = [option.year, option.make, option.model].map((value) => value.trim()).filter(Boolean).join(" ");
  const details = [
    vehicle,
    formatJpy(option.dealerPriceJpy),
    option.photos.length > 0 ? `${option.photos.length} ${option.photos.length === 1 ? "photo" : "photos"}` : "",
  ].filter((value) => value && value !== "N/A");

  return details.length > 0 ? `Option ${option.optionNumber} · ${details.join(" · ")}` : `Option ${option.optionNumber}`;
}

function PhotoUploadDropzone({ disabled, isUploading, label, onFilesSelected }: PhotoUploadDropzoneProps) {
  const [isDragging, setIsDragging] = useState(false);

  function handleFiles(files: FileList | null) {
    if (disabled || isUploading || !files || files.length === 0) {
      return;
    }

    onFilesSelected(files);
  }

  function handleChange(event: ChangeEvent<HTMLInputElement>) {
    handleFiles(event.target.files);
    event.target.value = "";
  }

  function handleDragOver(event: DragEvent<HTMLSpanElement>) {
    event.preventDefault();

    if (!disabled && !isUploading) {
      setIsDragging(true);
    }
  }

  function handleDragLeave() {
    setIsDragging(false);
  }

  function handleDrop(event: DragEvent<HTMLSpanElement>) {
    event.preventDefault();
    setIsDragging(false);
    handleFiles(event.dataTransfer.files);
  }

  return (
    <label className="block text-sm text-white/85">
      {label}
      <span
        className={`mt-1 flex min-h-32 cursor-pointer flex-col items-center justify-center rounded-lg border border-dashed px-4 py-6 text-center transition ${
          isDragging
            ? "border-[#E55125] bg-[#E55125]/10"
            : "border-white/25 bg-black/35 hover:border-[#E55125] hover:bg-white/[0.04]"
        } ${disabled || isUploading ? "cursor-not-allowed opacity-60" : ""}`}
        onDragLeave={handleDragLeave}
        onDragOver={handleDragOver}
        onDrop={handleDrop}
      >
        <input
          accept="image/*"
          className="sr-only"
          disabled={disabled || isUploading}
          multiple
          onChange={handleChange}
          type="file"
        />
        <span className="text-sm font-medium text-white">
          {isUploading ? "Uploading photos..." : "Drag photos here, or click to select multiple images"}
        </span>
        <span className="mt-1 text-xs text-white/50">JPG, PNG, HEIC, or WEBP. Multiple files are supported.</span>
      </span>
    </label>
  );
}

function isStatusAtOrAfter(status: string | null | undefined, baseStatus: string) {
  const normalized = status ?? "new";
  const currentIndex = STATUS_ORDER.indexOf(normalized as (typeof STATUS_ORDER)[number]);
  const baseIndex = STATUS_ORDER.indexOf(baseStatus as (typeof STATUS_ORDER)[number]);

  if (currentIndex === -1 || baseIndex === -1) {
    return normalized === baseStatus;
  }

  return currentIndex >= baseIndex;
}

function extractStoragePath(filePath: string) {
  const trimmed = filePath.trim();
  if (!trimmed) {
    return "";
  }

  if (trimmed.startsWith("http://") || trimmed.startsWith("https://")) {
    try {
      const url = new URL(trimmed);
      const marker = "/docket-files/";
      const markerIndex = url.pathname.indexOf(marker);
      if (markerIndex >= 0) {
        return decodeURIComponent(url.pathname.slice(markerIndex + marker.length));
      }
    } catch {
      return trimmed;
    }
  }

  if (trimmed.startsWith("docket-files/")) {
    return trimmed.slice("docket-files/".length);
  }

  return trimmed.replace(/^\/+/, "");
}

function extractOriginalFileName(filePath: string) {
  const storagePath = extractStoragePath(filePath);
  if (!storagePath) {
    return "file";
  }

  const basename = storagePath.split("/").pop() ?? storagePath;
  return basename.replace(/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}-/i, "");
}

function getUploadFileExtension(filePath: string) {
  const fileName = extractOriginalFileName(filePath).split("?")[0]?.toLowerCase() ?? "";
  const extension = fileName.split(".").pop();
  return extension && extension !== fileName ? extension : "";
}

function isImageUpload(filePath: string) {
  return ["jpg", "jpeg", "png", "heic", "webp"].includes(getUploadFileExtension(filePath));
}

function isPdfUpload(filePath: string) {
  return getUploadFileExtension(filePath) === "pdf";
}

function getPublicDocketFileUrl(filePath: string) {
  const storagePath = extractStoragePath(filePath);
  if (!storagePath) {
    return filePath;
  }

  const encodedPath = storagePath
    .split("/")
    .map((part) => encodeURIComponent(part))
    .join("/");

  return `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/docket-files/${encodedPath}`;
}

export default function AgentDocketDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  const router = useRouter();
  const supabase = useMemo(() => createBrowserSupabaseClient(), []);

  const [loading, setLoading] = useState(true);
  const [docket, setDocket] = useState<Docket | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [questions, setQuestions] = useState(["", "", ""]);
  const [savingQuestions, setSavingQuestions] = useState(false);
  const [proceeding, setProceeding] = useState(false);
  const [questionsConfirmation, setQuestionsConfirmation] = useState<string | null>(null);
  const [proceedConfirmation, setProceedConfirmation] = useState<string | null>(null);
  const [customerAnswers, setCustomerAnswers] = useState<CustomerAnswer[]>([]);
  const [sentQuestions, setSentQuestions] = useState<SentQuestion[]>([]);
  const [customerSubmittedQuestions, setCustomerSubmittedQuestions] = useState<CustomerSubmittedQuestion[]>([]);
  const [smsLog, setSmsLog] = useState<SmsLogItem[]>([]);
  const [reportSentAt, setReportSentAt] = useState<string | null>(null);
  const [addingQuestion, setAddingQuestion] = useState(false);
  const [queuedQuestions, setQueuedQuestions] = useState([""]);
  const [addQuestionLoading, setAddQuestionLoading] = useState(false);
  const [addQuestionSuccess, setAddQuestionSuccess] = useState<string | null>(null);
  const [photoPreviewUrls, setPhotoPreviewUrls] = useState<Record<string, string>>({});
  const [isCustomerCommunicationExpanded, setIsCustomerCommunicationExpanded] = useState(true);

  const [hammerPriceLowJpy, setHammerPriceLowJpy] = useState("");
  const [hammerPriceHighJpy, setHammerPriceHighJpy] = useState("");
  const [recommendedMaxBidJpy, setRecommendedMaxBidJpy] = useState("");
  const [salesHistoryNotes, setSalesHistoryNotes] = useState("");
  const [auctionListings, setAuctionListings] = useState<AuctionListingForm[]>(createInitialAuctionListings);
  const [dealerOptions, setDealerOptions] = useState<DealerOptionForm[]>(createInitialDealerOptions);
  const [sectionExpanded, setSectionExpanded] = useState({ auction: false, dealer: false });
  const [overallNotes, setOverallNotes] = useState("");
  const [uploadingTarget, setUploadingTarget] = useState<string | null>(null);
  const [submittingResearch, setSubmittingResearch] = useState(false);
  const [showSendConfirmation, setShowSendConfirmation] = useState(false);
  const [sendModalError, setSendModalError] = useState<string | null>(null);
  const [successToastMessage, setSuccessToastMessage] = useState<string | null>(null);
  const [rollingBackResearch, setRollingBackResearch] = useState(false);
  const [researchConfirmation, setResearchConfirmation] = useState<string | null>(null);
  const [redirectCountdown, setRedirectCountdown] = useState<number | null>(null);
  const [researchLocked, setResearchLocked] = useState(false);
  const [isEditingSentReport, setIsEditingSentReport] = useState(false);
  const [draftSavedAt, setDraftSavedAt] = useState<string | null>(null);
  const [draftSavedNow, setDraftSavedNow] = useState(() => Date.now());
  const [sendingReminder, setSendingReminder] = useState(false);
  const [reminderSent, setReminderSent] = useState(false);
  const [reminderError, setReminderError] = useState<string | null>(null);
  const [sendingAgreement, setSendingAgreement] = useState(false);
  const [agreementConfirmation, setAgreementConfirmation] = useState<string | null>(null);
  const [archiveBusy, setArchiveBusy] = useState(false);
  const [pinBusy, setPinBusy] = useState(false);
  const [depositBusy, setDepositBusy] = useState(false);
  const [deliveryBusy, setDeliveryBusy] = useState(false);
  const [closeOutError, setCloseOutError] = useState<string | null>(null);
  const draftHydratedRef = useRef(false);
  const lastSavedDraftRef = useRef<string | null>(null);
  const sentReportEditSnapshotRef = useRef<ResearchDraft | null>(null);
  const reminderSentTimeoutRef = useRef<number | null>(null);
  const researchBuilderTopRef = useRef<HTMLElement | null>(null);
  const researchBuilderBottomRef = useRef<HTMLDivElement | null>(null);
  const dealerOptionRefs = useRef<Record<number, HTMLDivElement | null>>({});

  const currentStatus = docket?.status ?? "new";
  const isResearchInProgress = currentStatus === "research_in_progress";
  const isSubmittedStatus = isStatusAtOrAfter(currentStatus, "report_sent");
  const canProceedWithoutQuestions =
    currentStatus === "new" || currentStatus === "questions_sent" || currentStatus === "answers_received";
  const shouldShowSmartProceedButton = canProceedWithoutQuestions && !researchLocked;
  const shouldShowResearchSummary = isSubmittedStatus && !isEditingSentReport;
  const isFormReadOnly = shouldShowResearchSummary || (researchLocked && !isEditingSentReport);
  const isQuestionsLocked = isStatusAtOrAfter(currentStatus, QUESTIONS_BASE_STATUS);
  const shouldShowResearchForm = isResearchInProgress || (isSubmittedStatus && isEditingSentReport);
  const shouldHideQuestionsAndProceed = isQuestionsLocked || researchLocked;
  const isFormDisabled = submittingResearch || isFormReadOnly;
  const isEditingSubmittedReport = isSubmittedStatus && isEditingSentReport;
  const smartProceedButtonLabel =
    currentStatus === "new"
      ? "Skip Questions — Proceed to Research"
      : currentStatus === "answers_received"
        ? "Proceed to Research"
        : "I Have What I Need — Proceed to Research";
  const smartProceedButtonClassName =
    currentStatus === "answers_received"
      ? "w-full rounded-lg bg-[#22c55e] px-5 py-3 text-sm font-bold text-white transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-70"
      : "w-full rounded-lg bg-[#E55125] px-5 py-3 text-sm font-bold text-white transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-70";
  const reportUrl = docket?.report_url_token
    ? getCustomerReportUrl(docket.report_url_token)
    : null;
  const chosenPath = resolveChosenPath({ chosen_path: docket?.chosen_path, selected_path: docket?.selected_path });
  const agreementSentAt = docket?.agreement_sent_at ?? null;
  const agreementSigned = Boolean(docket?.agreement_signed);
  const canSendAgreement = Boolean(docket && chosenPath && !agreementSigned);
  const depositPaid = Boolean(docket?.deposit_paid);
  const showCloseOut =
    currentStatus === "decision_made" || currentStatus === "sold_in_delivery" || currentStatus === "cleared";
  const bothGatesGreen = agreementSigned && depositPaid;
  const inDelivery = currentStatus === "sold_in_delivery";
  const isCleared = currentStatus === "cleared";
  const canMoveToDelivery = currentStatus === "decision_made" && bothGatesGreen;
  const auctionHasMeaningfulData = hasAuctionMeaningfulData({
    hammerPriceLowJpy,
    hammerPriceHighJpy,
    recommendedMaxBidJpy,
    auctionListings,
    auctionExpanded: sectionExpanded.auction,
  });
  const dealerHasMeaningfulData = hasDealerMeaningfulData(dealerOptions);
  const meaningfulAuctionListings = auctionListings.filter(hasMeaningfulAuctionListingData);
  const meaningfulDealerOptions = dealerOptions.filter((option) => hasAnyDealerData(option));
  const hasAuctionResearchSummary = auctionHasMeaningfulData || salesHistoryNotes.trim().length > 0;
  const submittedDealerOptions = meaningfulDealerOptions;
  const customerDisplayName = getCustomerDisplayName(docket);
  const customerFirstName = getCustomerFirstName(docket);
  const reportIncludesRecommendation = overallNotes.trim().length > 0;
  const reportIncludesAuctionEstimate =
    Number(hammerPriceLowJpy) > 0 || Number(hammerPriceHighJpy) > 0 || Number(recommendedMaxBidJpy) > 0;
  const dismissSuccessToast = useCallback(() => setSuccessToastMessage(null), []);
  const researchDraft = useMemo<ResearchDraft>(
    () => ({
      hammerPriceLowJpy,
      hammerPriceHighJpy,
      recommendedMaxBidJpy,
      salesHistoryNotes,
      overallNotes,
      auctionListings,
      dealerOptions,
      sectionExpanded,
    }),
    [
      auctionListings,
      dealerOptions,
      hammerPriceHighJpy,
      hammerPriceLowJpy,
      overallNotes,
      recommendedMaxBidJpy,
      sectionExpanded,
      salesHistoryNotes,
    ]
  );
  const customerQuestionsLink = docket?.questions_url_token
    ? getCustomerHomeBaseUrl(docket.questions_url_token)
    : null;
  const unreadCustomerQuestionsCount = customerSubmittedQuestions.filter((question) => question.read_at === null).length;
  const timelineMarcusQuestions = useMemo<TimelineMarcusQuestion[]>(() => {
    const answersById = new Map(customerAnswers.map((answer) => [answer.id, answer]));

    return sentQuestions.map((question) => {
      const answer = answersById.get(question.id);

      return {
        ...question,
        answer_text: answer?.answer_text ?? null,
        answered_at: answer?.answered_at ?? null,
      };
    });
  }, [customerAnswers, sentQuestions]);
  const draftSavedAgeSeconds = draftSavedAt
    ? Math.max(0, Math.floor((draftSavedNow - new Date(draftSavedAt).getTime()) / 1000))
    : null;
  const draftSavedIsFresh = draftSavedAgeSeconds !== null && draftSavedAgeSeconds < 10;

  async function createSignedPreviewUrl(filePath: string) {
    const storagePath = extractStoragePath(filePath);
    if (!storagePath) {
      return null;
    }

    const { data, error } = await supabase.storage.from("docket-files").createSignedUrl(storagePath, 3600);

    if (error || !data?.signedUrl) {
      return null;
    }

    return data.signedUrl;
  }

  async function syncPreviewUrls(filePaths: string[]) {
    const missing = filePaths.filter((path) => Boolean(path) && !photoPreviewUrls[path]);
    if (missing.length === 0) {
      return;
    }

    const entries = await Promise.all(
      missing.map(async (path) => {
        const signedUrl = await createSignedPreviewUrl(path);
        return signedUrl ? [path, signedUrl] : null;
      })
    );

    const next: Record<string, string> = {};
    for (const item of entries) {
      if (!item) {
        continue;
      }

      const [path, signedUrl] = item;
      next[path] = signedUrl;
    }

    if (Object.keys(next).length === 0) {
      return;
    }

    setPhotoPreviewUrls((prev) => ({ ...prev, ...next }));
  }

  async function loadSentQuestions(docketId: string) {
    const { data, error } = await supabase
      .from("marcus_questions")
      .select("id, question_text, created_at")
      .eq("docket_id", docketId)
      .order("created_at", { ascending: true });

    if (error) {
      setError(error.message);
      return;
    }

    setSentQuestions((data ?? []) as SentQuestion[]);
  }

  async function loadLatestReportSentAt(docketId: string) {
    const { data, error } = await supabase
      .from("email_log")
      .select("sent_at")
      .eq("docket_id", docketId)
      .eq("email_type", "email_4_report_ready")
      .not("sent_at", "is", null)
      .order("sent_at", { ascending: false })
      .limit(1)
      .maybeSingle<ReportEmailLog>();

    if (error) {
      console.error("[Email Log] Failed to load report sent timestamp", {
        docketId,
        error: error.message,
      });
      return null;
    }

    return data?.sent_at ?? null;
  }

  async function saveResearchDraft(draft: ResearchDraft | null, options?: { showIndicator?: boolean }) {
    const response = await fetch(`/api/admin/dockets/${id}`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ research_draft: draft }),
    });

    const result = (await response.json()) as { success?: boolean; error?: string };

    if (!response.ok || !result.success) {
      throw new Error(result.error ?? "Failed to save research draft.");
    }

    lastSavedDraftRef.current = draft === null ? null : JSON.stringify(draft);

    if (options?.showIndicator !== false) {
      const savedAt = new Date().toISOString();
      setDraftSavedAt(savedAt);
      setDraftSavedNow(Date.now());
    }
  }

  useEffect(() => {
    async function loadDocket() {
      const { data: userResponse } = await supabase.auth.getUser();
      const user = userResponse.user;

      if (!user) {
        router.replace("/agent/login");
        return;
      }

      const role = await getUserRole(user.id, supabase);

      if (role !== "agent" && role !== "admin") {
        await supabase.auth.signOut();
        router.replace("/agent/login");
        return;
      }

      const { data, error: docketError } = await supabase
        .from("dockets")
        .select(
          "id, questions_url_token, report_url_token, status, chosen_path, selected_path, agreement_sent_at, agreement_signed, deposit_paid, customer_first_name, customer_last_name, customer_email, customer_phone, lead_source_detail, vehicle_year, vehicle_make, vehicle_model, vehicle_description, budget_bracket, destination_city, destination_province, timeline, additional_notes, research_draft, is_flagged, is_archived, archived_at"
        )
        .eq("id", id)
        .maybeSingle();

      if (docketError || !data) {
        setError(docketError?.message ?? "Docket not found.");
        setLoading(false);
        return;
      }

      const loadedDocket = data as Docket;
      const savedDraft = normalizeResearchDraft(loadedDocket.research_draft);
      const initialDraft = savedDraft ?? createEmptyResearchDraft();
      const initialSectionExpanded = getDataAwareSectionExpanded(initialDraft);

      setDocket(loadedDocket);
      setHammerPriceLowJpy(initialDraft.hammerPriceLowJpy);
      setHammerPriceHighJpy(initialDraft.hammerPriceHighJpy);
      setRecommendedMaxBidJpy(initialDraft.recommendedMaxBidJpy);
      setSalesHistoryNotes(initialDraft.salesHistoryNotes);
      setOverallNotes(initialDraft.overallNotes);
      setAuctionListings(initialDraft.auctionListings);
      setDealerOptions(initialDraft.dealerOptions);
      setSectionExpanded(initialSectionExpanded);
      lastSavedDraftRef.current = JSON.stringify({ ...initialDraft, sectionExpanded: initialSectionExpanded });
      draftHydratedRef.current = true;

      const [
        { data: sentQuestionsData, error: sentQuestionsError },
        { data: answersData, error: answersError },
        { data: customerQuestionsData, error: customerQuestionsError },
        { data: auctionResearchData, error: auctionResearchError },
        { data: dealerOptionsData, error: dealerOptionsError },
        latestReportSentAt,
      ] =
        await Promise.all([
          supabase
            .from("marcus_questions")
            .select("id, question_text, created_at")
            .eq("docket_id", id)
            .order("created_at", { ascending: true }),
          supabase
            .from("marcus_questions")
            .select("id, question_text, answer_text, answered_at")
            .eq("docket_id", id)
            .not("answered_at", "is", null)
            .order("answered_at", { ascending: true }),
          supabase
            .from("customer_questions")
            .select("id, question_text, created_at, read_at")
            .eq("docket_id", id)
            .order("created_at", { ascending: true }),
          supabase
            .from("auction_research")
            .select("hammer_price_low_jpy, hammer_price_high_jpy, recommended_max_bid_jpy, sales_history_notes, auction_listings")
            .eq("docket_id", id)
            .order("created_at", { ascending: false })
            .limit(1)
            .maybeSingle<AuctionResearchRecord>(),
          supabase
            .from("private_dealer_options")
            .select(
              "option_number, year, make, model, grade, mileage, colour, transmission, trim, dealer_price_jpy, dealer_price_cad, photos, sales_sheet_url, marcus_notes"
            )
            .eq("docket_id", id)
            .order("option_number", { ascending: true })
            .returns<PrivateDealerOptionRecord[]>(),
          loadLatestReportSentAt(id),
        ]);

      if (sentQuestionsError) {
        setError(sentQuestionsError.message);
        setLoading(false);
        return;
      }

      if (answersError) {
        setError(answersError.message);
        setLoading(false);
        return;
      }

      if (customerQuestionsError) {
        setError(customerQuestionsError.message);
        setLoading(false);
        return;
      }

      if (auctionResearchError) {
        setError(auctionResearchError.message);
        setLoading(false);
        return;
      }

      if (dealerOptionsError) {
        setError(dealerOptionsError.message);
        setLoading(false);
        return;
      }

      const hydratedDraft =
        savedDraft ?? normalizeSubmittedResearchDraft(auctionResearchData, dealerOptionsData ?? []);
      const hydratedSectionExpanded = getDataAwareSectionExpanded(hydratedDraft);

      setSentQuestions((sentQuestionsData ?? []) as SentQuestion[]);
      setCustomerAnswers((answersData ?? []) as CustomerAnswer[]);
      setCustomerSubmittedQuestions((customerQuestionsData ?? []) as CustomerSubmittedQuestion[]);
      // SMS telemetry — FAIL-OPEN: skip silently if sms_log is absent (017 unrun).
      const { data: smsData, error: smsError } = await supabase
        .from("sms_log")
        .select("id, sms_type, status, to_last4, error_code, error_message, created_at")
        .eq("docket_id", id)
        .order("created_at", { ascending: false });
      if (!smsError) {
        setSmsLog((smsData ?? []) as SmsLogItem[]);
      }
      setReportSentAt(latestReportSentAt);
      setHammerPriceLowJpy(hydratedDraft.hammerPriceLowJpy);
      setHammerPriceHighJpy(hydratedDraft.hammerPriceHighJpy);
      setRecommendedMaxBidJpy(hydratedDraft.recommendedMaxBidJpy);
      setSalesHistoryNotes(hydratedDraft.salesHistoryNotes);
      setOverallNotes(hydratedDraft.overallNotes);
      setAuctionListings(hydratedDraft.auctionListings);
      setDealerOptions(hydratedDraft.dealerOptions);
      setSectionExpanded(hydratedSectionExpanded);
      lastSavedDraftRef.current = JSON.stringify({ ...hydratedDraft, sectionExpanded: hydratedSectionExpanded });

      const unreadQuestions = (customerQuestionsData ?? []).filter((question) => question.read_at === null);
      if (unreadQuestions.length > 0) {
        await supabase
          .from("customer_questions")
          .update({ read_at: new Date().toISOString() })
          .eq("docket_id", id)
          .is("read_at", null);
      }

      setLoading(false);
    }

    void loadDocket();
  }, [id, router, supabase]);

  useEffect(() => {
    if (
      !draftHydratedRef.current ||
      !docket ||
      !shouldShowResearchForm ||
      isFormDisabled ||
      isFormReadOnly
    ) {
      return;
    }

    const serializedDraft = JSON.stringify(researchDraft);
    if (serializedDraft === lastSavedDraftRef.current) {
      return;
    }

    const timeoutId = window.setTimeout(() => {
      saveResearchDraft(researchDraft).catch((draftError) => {
        console.error("[Research Draft] AUTO_SAVE_FAILED", {
          docketId: id,
          error: draftError instanceof Error ? draftError.message : draftError,
        });
      });
    }, 5000);

    return () => {
      window.clearTimeout(timeoutId);
    };
  }, [docket, id, isFormDisabled, isFormReadOnly, researchDraft, shouldShowResearchForm]);

  useEffect(() => {
    if (!draftSavedAt) {
      return;
    }

    setDraftSavedNow(Date.now());
    const intervalId = window.setInterval(() => {
      setDraftSavedNow(Date.now());
    }, 2000);

    return () => {
      window.clearInterval(intervalId);
    };
  }, [draftSavedAt]);

  useEffect(() => {
    if (!showSendConfirmation) {
      return;
    }

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape" && !submittingResearch) {
        setShowSendConfirmation(false);
        setSendModalError(null);
      }
    }

    window.addEventListener("keydown", handleKeyDown);

    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [showSendConfirmation, submittingResearch]);

  useEffect(() => {
    return () => {
      if (reminderSentTimeoutRef.current) {
        window.clearTimeout(reminderSentTimeoutRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!docket) {
      return;
    }

    let cancelled = false;

    async function hydratePreviewUrls() {
      const paths = [
        ...auctionListings.flatMap((listing) => listing.photos),
        ...dealerOptions.flatMap((option) => option.photos),
      ]
        .map((path) => path.trim())
        .filter((path, index, array) => path.length > 0 && array.indexOf(path) === index);

      if (paths.length === 0) {
        return;
      }

      const signedEntries = await Promise.all(
        paths.map(async (path) => {
          const storagePath = extractStoragePath(path);
          if (!storagePath) {
            return null;
          }

          const { data, error } = await supabase.storage.from("docket-files").createSignedUrl(storagePath, 3600);
          if (error || !data?.signedUrl) {
            return null;
          }

          return [path, data.signedUrl] as const;
        })
      );

      if (cancelled) {
        return;
      }

      const nextEntries = signedEntries.filter((item): item is readonly [string, string] => Boolean(item));

      if (nextEntries.length === 0) {
        return;
      }

      setPhotoPreviewUrls((prev) => ({ ...prev, ...Object.fromEntries(nextEntries) }));
    }

    void hydratePreviewUrls();

    return () => {
      cancelled = true;
    };
  }, [auctionListings, dealerOptions, docket, supabase]);

  useEffect(() => {
    if (redirectCountdown === null) {
      return;
    }

    if (redirectCountdown <= 0) {
      router.replace("/agent/dashboard");
      return;
    }

    const timeoutId = window.setTimeout(() => {
      setRedirectCountdown((prev) => (prev === null ? null : prev - 1));
    }, 1000);

    return () => {
      window.clearTimeout(timeoutId);
    };
  }, [redirectCountdown, router]);

  function updateQuestion(index: number, value: string) {
    setQuestions((prev) => {
      const next = [...prev];
      next[index] = value;
      return next;
    });
  }

  function addQuestionField() {
    if (shouldHideQuestionsAndProceed) {
      return;
    }

    setQuestions((prev) => {
      if (prev.length >= MAX_QUESTIONS) {
        return prev;
      }

      return [...prev, ""];
    });
  }

  async function sendQuestions() {
    if (shouldHideQuestionsAndProceed) {
      return;
    }

    const cleanedQuestions = questions.map((question) => question.trim()).filter(Boolean);

    if (cleanedQuestions.length === 0) {
      setError("Enter at least one question before sending.");
      return;
    }

    setSavingQuestions(true);
    setError(null);
    setQuestionsConfirmation(null);

    const response = await fetch("/api/agent/send-questions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        docketId: id,
        questions: cleanedQuestions,
      }),
    });

    const result = (await response.json()) as { success?: boolean; error?: string };

    if (!response.ok || !result.success) {
      setError(result.error ?? "Failed to send questions.");
      setSavingQuestions(false);
      return;
    }

    window.sessionStorage.setItem(DASHBOARD_REFRESH_FLAG, "true");
    setDocket((prev) => (prev?.status === "new" ? { ...prev, status: "questions_sent" } : prev));
    await loadSentQuestions(id);
    setQuestionsConfirmation(QUESTIONS_SENT_SUCCESS_MESSAGE);
    setAddQuestionSuccess(null);
    setSavingQuestions(false);
  }

  function updateQueuedQuestion(index: number, value: string) {
    setQueuedQuestions((prev) => {
      const next = [...prev];
      next[index] = value;
      return next;
    });
  }

  function addQueuedQuestionField() {
    setQueuedQuestions((prev) => {
      if (prev.length >= MAX_QUESTIONS) {
        return prev;
      }

      return [...prev, ""];
    });
  }

  async function sendQueuedQuestions() {
    if (!isQuestionsLocked || addQuestionLoading) {
      return;
    }

    const cleanedQuestions = queuedQuestions.map((question) => question.trim()).filter(Boolean);

    if (cleanedQuestions.length === 0) {
      setError("Enter at least one question before sending.");
      return;
    }

    setAddQuestionLoading(true);
    setError(null);
    setAddQuestionSuccess(null);
    setQuestionsConfirmation(null);

    const response = await fetch("/api/agent/send-questions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        docketId: id,
        questions: cleanedQuestions,
      }),
    });

    const result = (await response.json()) as { success?: boolean; error?: string };

    if (!response.ok || !result.success) {
      setError(result.error ?? "Failed to send question.");
      setAddQuestionLoading(false);
      return;
    }

    window.sessionStorage.setItem(DASHBOARD_REFRESH_FLAG, "true");
    await loadSentQuestions(id);
    setDocket((prev) => (prev?.status === "new" ? { ...prev, status: "questions_sent" } : prev));
    setQueuedQuestions([""]);
    setAddingQuestion(false);
    setAddQuestionSuccess(QUESTIONS_SENT_SUCCESS_MESSAGE);
    setAddQuestionLoading(false);
  }

  async function proceedWithoutQuestions() {
    if (!canProceedWithoutQuestions || proceeding) {
      return;
    }

    setProceeding(true);
    setError(null);
    setProceedConfirmation(null);

    const response = await fetch("/api/agent/proceed", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ docketId: id }),
    });

    const result = (await response.json()) as { success?: boolean; error?: string };

    if (!response.ok || !result.success) {
      setError(result.error ?? "Failed to update docket.");
      setProceeding(false);
      return;
    }

    setDocket((prev) => (prev ? { ...prev, status: "research_in_progress" } : prev));
    setProceedConfirmation("Confirmed. You can now complete and send the research report below.");
    setProceeding(false);
  }

  async function sendAgreement() {
    if (!docket || !canSendAgreement || sendingAgreement) {
      return;
    }

    setSendingAgreement(true);
    setAgreementConfirmation(null);
    setError(null);

    const response = await fetch("/api/agent/send-agreement", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ docketId: docket.id }),
    });
    const result = (await response.json()) as { success?: boolean; error?: string; agreementSentAt?: string };

    if (!response.ok || !result.success) {
      setError(result.error ?? "Failed to send agreement.");
      setSendingAgreement(false);
      return;
    }

    setDocket((prev) => (prev ? { ...prev, agreement_sent_at: result.agreementSentAt ?? new Date().toISOString() } : prev));
    setAgreementConfirmation("Agreement sent to customer.");
    setSendingAgreement(false);
  }

  async function rollbackResearchToCommunication() {
    if (!isResearchInProgress || rollingBackResearch) {
      return;
    }

    const confirmed = window.confirm("Roll this docket back to Communication?");
    if (!confirmed) {
      return;
    }

    setRollingBackResearch(true);
    setError(null);

    try {
      const response = await fetch(`/api/agent/rollback-research/${id}`, { method: "POST" });
      const result = (await response.json()) as { success?: boolean; error?: string; status?: string };

      if (!response.ok || !result.success) {
        setError(result.error ?? "Failed to roll docket back to Communication.");
        setRollingBackResearch(false);
        return;
      }

      window.sessionStorage.setItem(DASHBOARD_REFRESH_FLAG, "true");
      window.sessionStorage.setItem(DASHBOARD_SUCCESS_MESSAGE_KEY, "Docket rolled back to Communication.");
      router.push("/agent/dashboard");
    } catch (rollbackError) {
      setError(rollbackError instanceof Error ? rollbackError.message : "Failed to roll docket back to Communication.");
      setRollingBackResearch(false);
    }
  }

  async function sendReportReminder() {
    if (sendingReminder || !docket) {
      return;
    }

    setSendingReminder(true);
    setReminderSent(false);
    setReminderError(null);

    if (reminderSentTimeoutRef.current) {
      window.clearTimeout(reminderSentTimeoutRef.current);
      reminderSentTimeoutRef.current = null;
    }

    try {
      const response = await fetch(`/api/admin/remind/${docket.id}`, { method: "POST" });
      const result = (await response.json()) as { success?: boolean; error?: string };

      if (!response.ok || !result.success) {
        throw new Error(result.error ?? "Failed to send reminder.");
      }

      window.sessionStorage.setItem(DASHBOARD_REFRESH_FLAG, "true");
      setReminderSent(true);
      reminderSentTimeoutRef.current = window.setTimeout(() => {
        setReminderSent(false);
        reminderSentTimeoutRef.current = null;
      }, 3000);
    } catch (sendError) {
      setReminderError(sendError instanceof Error ? sendError.message : "Failed to send reminder.");
    } finally {
      setSendingReminder(false);
    }
  }

  function updateAuctionListing(index: number, patch: Partial<AuctionListingForm>) {
    setAuctionListings((prev) => prev.map((item, itemIndex) => (itemIndex === index ? { ...item, ...patch } : item)));
  }

  function addAuctionListing() {
    setAuctionListings((prev) => [...prev, createStarterAuctionListing()]);
  }

  function toggleAuctionSection() {
    setSectionExpanded((prev) => {
      const nextExpanded = !prev.auction;
      if (nextExpanded) {
        setAuctionListings((current) => (current.length > 0 ? current : [createStarterAuctionListing()]));
      }

      return { ...prev, auction: nextExpanded };
    });
  }

  function removeAuctionListing(index: number) {
    setAuctionListings((prev) => {
      if (prev.length <= 1) {
        return prev;
      }

      return prev.filter((_, itemIndex) => itemIndex !== index);
    });
  }

  function removeAuctionListingPhoto(listingIndex: number, photoIndex: number) {
    setAuctionListings((prev) =>
      prev.map((listing, index) =>
        index === listingIndex
          ? {
              ...listing,
              photos: listing.photos.filter((_, indexInPhotos) => indexInPhotos !== photoIndex),
            }
          : listing
      )
    );
  }

  function updateDealerOption(optionNumber: number, patch: Partial<DealerOptionForm>) {
    setDealerOptions((prev) =>
      prev.map((item) => (item.optionNumber === optionNumber ? { ...item, ...patch } : item))
    );
  }

  function scrollToResearchBuilderTop() {
    researchBuilderTopRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function scrollToResearchBuilderBottom() {
    researchBuilderBottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }

  function scrollToDealerOption(optionNumber: number) {
    window.requestAnimationFrame(() => {
      dealerOptionRefs.current[optionNumber]?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  }

  function addDealerOption() {
    let addedOptionNumber: DealerOptionForm["optionNumber"] | null = null;

    setDealerOptions((prev) => {
      const nextOptionNumber = getNextDealerOptionNumber(prev);

      if (!nextOptionNumber) {
        return prev;
      }

      addedOptionNumber = nextOptionNumber;

      return [...prev, createDealerOption(nextOptionNumber, true)].sort(
        (first, second) => first.optionNumber - second.optionNumber
      );
    });

    if (addedOptionNumber) {
      scrollToDealerOption(addedOptionNumber);
    }
  }

  function toggleDealerSection() {
    setSectionExpanded((prev) => {
      const nextExpanded = !prev.dealer;
      if (nextExpanded) {
        setDealerOptions((current) => (current.length > 0 ? current : [createDealerOption(1, true)]));
      }

      return { ...prev, dealer: nextExpanded };
    });
  }

  function removeDealerOptionPhoto(optionNumber: number, photoIndex: number) {
    setDealerOptions((prev) =>
      prev.map((option) =>
        option.optionNumber === optionNumber
          ? {
              ...option,
              photos: option.photos.filter((_, indexInPhotos) => indexInPhotos !== photoIndex),
            }
          : option
      )
    );
  }

  async function uploadFiles({
    files,
    fileType,
    target,
  }: {
    files: FileList;
    fileType: "images" | "salesSheet";
    target: string;
  }) {
    if (files.length === 0) {
      return [] as string[];
    }

    setError(null);
    setUploadingTarget(target);

    const uploadedPaths: string[] = [];
    console.error("[Research Upload] START", {
      docketId: id,
      target,
      fileCount: files.length,
      fileType,
      at: new Date().toISOString(),
    });

    const {
      data: { session },
      error: sessionError,
    } = await supabase.auth.getSession();

    if (sessionError || !session?.access_token) {
      setUploadingTarget(null);
      const sessionMessage = sessionError?.message ?? "Missing authenticated session token for storage upload.";
      console.error("[Research Upload] SESSION_FAILED", { sessionError });
      throw new Error(`Authentication required for file upload: ${sessionMessage}`);
    }

    const storageClient = createBrowserSupabaseClientWithAuth(session.access_token);

    for (const file of Array.from(files)) {
      if (!(file instanceof File)) {
        setUploadingTarget(null);
        throw new Error("Upload payload must contain File objects.");
      }

      if (file.size <= 0) {
        setUploadingTarget(null);
        throw new Error(`File "${file.name}" is empty and cannot be uploaded.`);
      }

      if (fileType === "images" && !file.type.startsWith("image/")) {
        setUploadingTarget(null);
        throw new Error("Only image files are allowed for photo uploads.");
      }

      if (fileType === "salesSheet" && !SALES_SHEET_MIME_TYPES.has(file.type)) {
        setUploadingTarget(null);
        throw new Error("Only PDF, JPG, PNG, HEIC, or WEBP files are allowed for sales sheets.");
      }

      const storagePath = `${id}/${crypto.randomUUID()}-${cleanFileName(file.name)}`;
      console.error("[Research Upload] FILE_UPLOAD_ATTEMPT", {
        bucketPath: `docket-files/${storagePath}`,
        fileName: file.name,
        mimeType: file.type,
        bytes: file.size,
      });
      const { error: uploadError } = await storageClient.storage
        .from("docket-files")
        .upload(storagePath, file, { upsert: false });

      if (uploadError) {
        console.error("[Research Upload] FILE_UPLOAD_FAILED", {
          bucketPath: `docket-files/${storagePath}`,
          uploadError,
        });
        setUploadingTarget(null);
        throw new Error(
          `Upload failed for "${file.name}" at docket-files/${storagePath}: ${uploadError.message}`
        );
      }

      uploadedPaths.push(storagePath);
      console.error("[Research Upload] FILE_UPLOAD_SUCCESS", {
        bucketPath: `docket-files/${storagePath}`,
      });
    }

    setUploadingTarget(null);
    console.error("[Research Upload] COMPLETE", {
      docketId: id,
      uploadedCount: uploadedPaths.length,
    });
    return uploadedPaths;
  }

  async function handleAuctionListingPhotosUpload(index: number, files: FileList | null) {
    if (!files || files.length === 0 || isFormDisabled) {
      return;
    }

    try {
      const uploaded = await uploadFiles({
        files,
        fileType: "images",
        target: `auction-listing-${index + 1}`,
      });

      updateAuctionListing(index, {
        photos: [...auctionListings[index].photos, ...uploaded],
      });
      await syncPreviewUrls(uploaded);
    } catch (uploadError) {
      const message = uploadError instanceof Error ? uploadError.message : "Failed to upload listing photos.";
      setError(message);
    }
  }

  async function handleDealerOptionPhotosUpload(optionNumber: number, files: FileList | null) {
    if (!files || files.length === 0 || isFormDisabled) {
      return;
    }

    const currentOption = dealerOptions.find((option) => option.optionNumber === optionNumber);

    if (!currentOption) {
      return;
    }

    try {
      const uploaded = await uploadFiles({
        files,
        fileType: "images",
        target: `dealer-option-${optionNumber}-photos`,
      });

      updateDealerOption(optionNumber, {
        photos: [...currentOption.photos, ...uploaded],
      });
      await syncPreviewUrls(uploaded);
    } catch (uploadError) {
      const message = uploadError instanceof Error ? uploadError.message : "Failed to upload dealer photos.";
      setError(message);
    }
  }

  async function handleDealerSalesSheetUpload(optionNumber: number, files: FileList | null) {
    if (!files || files.length === 0 || isFormDisabled) {
      return;
    }

    try {
      const uploaded = await uploadFiles({
        files,
        fileType: "salesSheet",
        target: `dealer-option-${optionNumber}-sales-sheet`,
      });

      if (uploaded.length > 0) {
        updateDealerOption(optionNumber, { salesSheetUrl: uploaded[0] });
        await syncPreviewUrls(uploaded);
      }
    } catch (uploadError) {
      const message = uploadError instanceof Error ? uploadError.message : "Failed to upload sales sheet.";
      setError(message);
    }
  }

  function hasAnyDealerData(option: DealerOptionForm) {
    return [
      option.year,
      option.make,
      option.model,
      option.grade,
      option.mileage,
      option.colour,
      option.trim,
      option.dealerPriceJpy,
      option.dealerPriceCad,
      option.notes,
      option.salesSheetUrl,
    ].some((value) => value.trim().length > 0) || option.photos.length > 0;
  }

  function validateResearchForm() {
    const validationErrors: string[] = [];
    const low = Number(hammerPriceLowJpy);
    const high = Number(hammerPriceHighJpy);
    const maxBid = Number(recommendedMaxBidJpy);
    const hasAuctionData = auctionHasMeaningfulData;
    const hasDealerData = dealerHasMeaningfulData;
    const populatedAuctionListings = auctionListings.filter(hasMeaningfulAuctionListingData);

    if (!hasAuctionData && !hasDealerData) {
      validationErrors.push("Add at least one auction lot or dealer option before sending.");
    }

    if (hasAuctionData) {
      if (!Number.isFinite(low) || low <= 0) {
        validationErrors.push("Hammer Price Low (JPY) is required and must be greater than 0.");
      }

      if (!Number.isFinite(high) || high <= 0) {
        validationErrors.push("Hammer Price High (JPY) is required and must be greater than 0.");
      }

      if (Number.isFinite(low) && Number.isFinite(high) && high < low) {
        validationErrors.push(
          "Hammer Price High (JPY) must be greater than or equal to Hammer Price Low (JPY)."
        );
      }

      if (!Number.isFinite(maxBid) || maxBid <= 0) {
        validationErrors.push("Recommended Max Bid (JPY) is required and must be greater than 0.");
      }

      if (populatedAuctionListings.length === 0) {
        validationErrors.push("At least one auction listing is required when auction data is included.");
      }

      for (const listing of populatedAuctionListings) {
        const listingIndex = auctionListings.indexOf(listing);

        if (!listing.lotTitle.trim() || !listing.specs.trim()) {
          validationErrors.push(`Auction Listing ${listingIndex + 1} requires Lot Title and Specs.`);
        }
      }
    }

    if (hasDealerData) {
      for (const option of dealerOptions) {
        if (!hasAnyDealerData(option)) {
          continue;
        }

        if (!option.year.trim() || !option.make.trim() || !option.model.trim()) {
          validationErrors.push(
            `Private Dealer Option ${option.optionNumber} must include Year, Make, and Model when used.`
          );
        }

        if (!Number.isFinite(Number(option.dealerPriceJpy)) || Number(option.dealerPriceJpy) <= 0) {
          validationErrors.push(
            `Private Dealer Option ${option.optionNumber} must include a valid Dealer Price (JPY) when used.`
          );
        }
      }
    }

    if (!overallNotes.trim()) {
      validationErrors.push("Overall Notes are required before sending to the customer.");
    }

    return validationErrors;
  }

  function buildResearchSubmitPayload(): ResearchSubmitPayload {
    const payload: ResearchSubmitPayload = {
      overallNotes: overallNotes.trim(),
    };

    if (auctionHasMeaningfulData) {
      payload.hammerPriceLowJpy = Number(hammerPriceLowJpy);
      payload.hammerPriceHighJpy = Number(hammerPriceHighJpy);
      payload.recommendedMaxBidJpy = Number(recommendedMaxBidJpy);
      payload.salesHistoryNotes = salesHistoryNotes.trim();
      payload.auctionListings = auctionListings
        .filter(hasMeaningfulAuctionListingData)
        .map((listing) => ({
          lotTitle: listing.lotTitle.trim(),
          specs: listing.specs.trim(),
          photos: listing.photos,
        }));
    }

    if (dealerHasMeaningfulData) {
      payload.privateDealerOptions = dealerOptions
        .filter(hasAnyDealerData)
        .map((option) => ({
          optionNumber: option.optionNumber,
          year: option.year.trim(),
          make: option.make.trim(),
          model: option.model.trim(),
          grade: option.grade.trim(),
          mileage: option.mileage.trim(),
          colour: option.colour.trim(),
          transmission: option.transmission,
          trim: option.trim.trim(),
          dealerPriceJpy: Number(option.dealerPriceJpy),
          photos: option.photos,
          salesSheetUrl: option.salesSheetUrl.trim(),
          notes: option.notes.trim(),
        }));
    }

    return payload;
  }

  async function previewResearchReport() {
    if (isFormDisabled) {
      return;
    }

    const validationErrors = validateResearchForm();

    if (validationErrors.length > 0) {
      const message = `Validation failed. Fix the following fields:\n${validationErrors
        .map((item) => `- ${item}`)
        .join("\n")}`;
      console.error("[Research Preview] VALIDATION_FAILED", { validationErrors });
      setError(message);
      return;
    }

    setError(null);
    setResearchConfirmation(null);
    setSubmittingResearch(true);

    try {
      await saveResearchDraft(researchDraft, { showIndicator: false });
      router.push(`/agent/docket/${id}/preview`);
    } catch (draftError) {
      console.error("[Research Preview] DRAFT_SAVE_FAILED", {
        docketId: id,
        error: draftError instanceof Error ? draftError.message : draftError,
      });
      setError(draftError instanceof Error ? draftError.message : "Failed to save draft before preview.");
      setSubmittingResearch(false);
    }
  }

  function openSendConfirmation() {
    if (isFormDisabled || uploadingTarget !== null) {
      return;
    }

    const validationErrors = validateResearchForm();

    if (validationErrors.length > 0) {
      const message = `Validation failed. Fix the following fields:\n${validationErrors
        .map((item) => `- ${item}`)
        .join("\n")}`;
      console.error("[Research Submit] VALIDATION_FAILED", { validationErrors });
      setError(message);
      return;
    }

    setError(null);
    setSendModalError(null);
    setShowSendConfirmation(true);
  }

  function closeSendConfirmation() {
    if (submittingResearch) {
      return;
    }

    setShowSendConfirmation(false);
    setSendModalError(null);
  }

  function setResearchSubmitError(message: string) {
    if (showSendConfirmation) {
      setSendModalError(message);
      return;
    }

    setError(message);
  }

  async function submitResearchReport() {
    console.log("[Research Submit] START", {
      docketId: id,
      submittingResearch,
      researchLocked,
      at: new Date().toISOString(),
    });

    if (isFormDisabled) {
      console.log("[Research Submit] BLOCKED", {
        reason: researchLocked ? "research_locked" : "submit_in_progress",
      });
      return;
    }

    const validationErrors = validateResearchForm();

    if (validationErrors.length > 0) {
      const message = `Validation failed. Fix the following fields:\n${validationErrors
        .map((item) => `- ${item}`)
        .join("\n")}`;
      console.error("[Research Submit] VALIDATION_FAILED", { validationErrors });
      setResearchSubmitError(message);
      return;
    }

    setError(null);
    setResearchConfirmation(null);
    setSendModalError(null);
    setSubmittingResearch(true);

    const payload = buildResearchSubmitPayload();

    console.log("[Research Submit] PAYLOAD", payload);

    let result: { success?: boolean; error?: string; details?: unknown } | null = null;
    let response: Response;

    try {
      response = await fetch(`/api/agent/research/${id}`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(payload),
      });
    } catch (requestError) {
      console.error("[Research Submit] FETCH_FAILED", { requestError });
      setResearchSubmitError(RESEARCH_SUBMIT_ERROR_MESSAGE);
      setSubmittingResearch(false);
      return;
    }

    try {
      result = (await response.json()) as { success?: boolean; error?: string; details?: unknown };
    } catch (parseError) {
      console.error("[Research Submit] RESPONSE_PARSE_FAILED", { parseError });
      setResearchSubmitError(RESEARCH_SUBMIT_ERROR_MESSAGE);
      setSubmittingResearch(false);
      return;
    }

    if (!response.ok || !result?.success) {
      console.error("[Research Submit] API_FAILED", {
        status: response.status,
        result,
      });
      setResearchSubmitError(RESEARCH_SUBMIT_ERROR_MESSAGE);
      setSubmittingResearch(false);
      return;
    }

    try {
      await saveResearchDraft(null, { showIndicator: false });
    } catch (draftError) {
      console.error("[Research Draft] CLEAR_AFTER_SUBMIT_FAILED", {
        docketId: id,
        error: draftError instanceof Error ? draftError.message : draftError,
      });
    }

    setDocket((prev) => (prev ? { ...prev, status: "report_sent" } : prev));
    setReportSentAt(await loadLatestReportSentAt(id));
    setResearchLocked(true);
    setIsEditingSentReport(false);
    setShowSendConfirmation(false);
    setSendModalError(null);
    setSuccessToastMessage(`Report sent to ${customerFirstName}`);
    window.sessionStorage.setItem(DASHBOARD_REFRESH_FLAG, "true");
    setRedirectCountdown(4);
    setResearchConfirmation("Research submitted successfully. Returning to your dockets in 4 seconds...");
    setSubmittingResearch(false);
  }

  async function resetResearchForm() {
    if (isFormDisabled) {
      return;
    }

    const confirmed = window.confirm(
      "Are you sure? This will clear all research form fields and delete your saved draft."
    );

    if (!confirmed) {
      return;
    }

    const emptyDraft = createEmptyResearchDraft();

    setError(null);
    setHammerPriceLowJpy(emptyDraft.hammerPriceLowJpy);
    setHammerPriceHighJpy(emptyDraft.hammerPriceHighJpy);
    setRecommendedMaxBidJpy(emptyDraft.recommendedMaxBidJpy);
    setSalesHistoryNotes(emptyDraft.salesHistoryNotes);
    setOverallNotes(emptyDraft.overallNotes);
    setAuctionListings(emptyDraft.auctionListings);
    setDealerOptions(emptyDraft.dealerOptions);
    setSectionExpanded(emptyDraft.sectionExpanded ?? { auction: false, dealer: false });
    lastSavedDraftRef.current = JSON.stringify(emptyDraft);

    try {
      await saveResearchDraft(null, { showIndicator: false });
      lastSavedDraftRef.current = JSON.stringify(emptyDraft);
    } catch (draftError) {
      setError(draftError instanceof Error ? draftError.message : "Failed to clear saved draft.");
    }
  }

  function restoreResearchDraft(draft: ResearchDraft) {
    setHammerPriceLowJpy(draft.hammerPriceLowJpy);
    setHammerPriceHighJpy(draft.hammerPriceHighJpy);
    setRecommendedMaxBidJpy(draft.recommendedMaxBidJpy);
    setSalesHistoryNotes(draft.salesHistoryNotes);
    setOverallNotes(draft.overallNotes);
    setAuctionListings(draft.auctionListings.map((listing) => ({ ...listing, photos: [...listing.photos] })));
    setDealerOptions(
      draft.dealerOptions.map((option) => ({
        ...option,
        photos: [...option.photos],
      }))
    );
    setSectionExpanded(getDataAwareSectionExpanded(draft));
  }

  function startSentReportEdit() {
    sentReportEditSnapshotRef.current = {
      ...researchDraft,
      auctionListings: researchDraft.auctionListings.map((listing) => ({ ...listing, photos: [...listing.photos] })),
      dealerOptions: researchDraft.dealerOptions.map((option) => ({
        ...option,
        photos: [...option.photos],
      })),
    };
    setIsEditingSentReport(true);
    setResearchLocked(false);
    setResearchConfirmation(null);
    setRedirectCountdown(null);
  }

  function cancelSentReportEdit() {
    if (sentReportEditSnapshotRef.current) {
      restoreResearchDraft(sentReportEditSnapshotRef.current);
      lastSavedDraftRef.current = JSON.stringify(sentReportEditSnapshotRef.current);
    }

    sentReportEditSnapshotRef.current = null;
    setIsEditingSentReport(false);
    setResearchLocked(true);
    setResearchConfirmation(null);
    setRedirectCountdown(null);
    setError(null);
  }

  async function patchDocketField(body: Record<string, unknown>) {
    const response = await fetch(`/api/agent/docket/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const result = (await response.json()) as { success?: boolean; error?: string };
    if (!response.ok || !result.success) {
      throw new Error(result.error ?? "Update failed.");
    }
  }

  async function handleToggleArchive() {
    if (!docket) {
      return;
    }
    const archiving = !docket.is_archived;
    if (archiving) {
      const confirmed = window.confirm(
        "Archive this docket? It will be hidden from the main dashboard. You can find it anytime under Show Archived.",
      );
      if (!confirmed) {
        return;
      }
    }
    setArchiveBusy(true);
    setError(null);
    try {
      await patchDocketField({ is_archived: archiving });
      if (archiving) {
        router.push("/agent/dashboard");
        return;
      }
      setDocket((previous) => (previous ? { ...previous, is_archived: false, archived_at: null } : previous));
    } catch (archiveError) {
      setError(archiveError instanceof Error ? archiveError.message : "Failed to update archive state.");
    } finally {
      setArchiveBusy(false);
    }
  }

  async function handleTogglePin() {
    if (!docket) {
      return;
    }
    const nextPinned = !docket.is_flagged;
    setPinBusy(true);
    setError(null);
    setDocket((previous) => (previous ? { ...previous, is_flagged: nextPinned } : previous));
    try {
      await patchDocketField({ is_flagged: nextPinned });
    } catch (pinError) {
      setDocket((previous) => (previous ? { ...previous, is_flagged: !nextPinned } : previous));
      setError(pinError instanceof Error ? pinError.message : "Failed to update pin.");
    } finally {
      setPinBusy(false);
    }
  }

  async function handleToggleDepositPaid() {
    if (!docket) {
      return;
    }
    const next = !Boolean(docket.deposit_paid);
    setDepositBusy(true);
    setCloseOutError(null);
    try {
      await patchDocketField({ deposit_paid: next });
      setDocket((previous) => (previous ? { ...previous, deposit_paid: next } : previous));
    } catch (depositError) {
      setCloseOutError(depositError instanceof Error ? depositError.message : "Failed to update deposit status.");
    } finally {
      setDepositBusy(false);
    }
  }

  async function handleMoveToDelivery() {
    if (!docket) {
      return;
    }
    setDeliveryBusy(true);
    setCloseOutError(null);
    try {
      const response = await fetch("/api/agent/move-to-delivery", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ docketId: id }),
      });
      const result = (await response.json()) as { success?: boolean; error?: string };
      if (!response.ok || !result.success) {
        throw new Error(result.error ?? "Failed to move to delivery.");
      }
      setDocket((previous) => (previous ? { ...previous, status: "sold_in_delivery" } : previous));
    } catch (deliveryError) {
      setCloseOutError(deliveryError instanceof Error ? deliveryError.message : "Failed to move to delivery.");
    } finally {
      setDeliveryBusy(false);
    }
  }

  return (
    <main className="min-h-screen bg-[#0d0d0d] px-6 py-8 text-white">
      <SuccessToast message={successToastMessage} onDismiss={dismissSuccessToast} />
      <div className="mx-auto max-w-5xl space-y-8">
        <header className="border-b border-white/10 pb-5">
          <img
            src="https://scfezjqjbzqbtfsveedl.supabase.co/storage/v1/object/public/docket-files/Assets/JDMRUSH_Imports_RGB_Colour-white_png.png"
            alt="JDM Rush Imports"
            style={{ height: "36px", display: "block", marginBottom: "4px" }}
          />
          <h1 className="mt-2 text-3xl font-semibold">Docket Details</h1>
        </header>

        {loading ? <p className="text-white/75">Loading docket...</p> : null}
        {error ? <p className="whitespace-pre-line text-red-400">{error}</p> : null}
        {questionsConfirmation ? (
          <p className="whitespace-pre-line text-emerald-400">{questionsConfirmation}</p>
        ) : null}
        {!loading && docket ? (
          <>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <Link
                className="inline-flex items-center rounded-md border border-white/15 bg-white/5 px-3 py-1.5 text-sm text-white/80 transition hover:bg-white/10 hover:text-white"
                href="/agent/dashboard"
              >
                ← Back to Dockets
              </Link>
              <div className="flex items-center gap-2">
                <button
                  aria-pressed={Boolean(docket.is_flagged)}
                  className={`inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-sm font-medium transition disabled:opacity-50 ${
                    docket.is_flagged
                      ? "border-[#E55125] bg-[#E55125]/15 text-[#E55125]"
                      : "border-white/15 bg-white/5 text-white/80 hover:bg-white/10 hover:text-white"
                  }`}
                  disabled={pinBusy}
                  onClick={handleTogglePin}
                  type="button"
                >
                  <span aria-hidden="true">{docket.is_flagged ? "★" : "☆"}</span>
                  {docket.is_flagged ? "Pinned" : "Pin"}
                </button>
                <button
                  className="inline-flex items-center rounded-md border border-white/15 bg-white/5 px-3 py-1.5 text-sm font-medium text-white/80 transition hover:bg-white/10 hover:text-white disabled:opacity-50"
                  disabled={archiveBusy}
                  onClick={handleToggleArchive}
                  type="button"
                >
                  {archiveBusy ? "Working…" : docket.is_archived ? "Unarchive" : "Archive"}
                </button>
              </div>
            </div>

            <section className="rounded-xl border border-white/12 bg-[#171717] p-5">
              <h2 className="mb-4 text-xl font-semibold">Sales Lead Information</h2>
              <div className="grid gap-2 text-sm text-white/85 sm:grid-cols-2">
                <VehicleRequestEditor
                  docketId={docket.id}
                  value={docket.vehicle_description}
                  onSaved={(vehicleDescription) =>
                    setDocket((previous) =>
                      previous ? { ...previous, vehicle_description: vehicleDescription } : previous
                    )
                  }
                />
                <p>
                  <span className="text-white">Name:</span> {docket.customer_first_name || ""} {docket.customer_last_name || ""}
                </p>
                <p>
                  <span className="text-white">Email:</span> {docket.customer_email || "N/A"}
                </p>
                <p>
                  <span className="text-white">Phone:</span> {docket.customer_phone || "N/A"}
                </p>
                <p>
                  <span className="text-white">Year:</span>{" "}
                  {[docket.vehicle_year, docket.vehicle_make, docket.vehicle_model].filter(Boolean).join(" ") || "N/A"}
                </p>
                <p>
                  <span className="text-white">Budget:</span> {docket.budget_bracket || "N/A"}
                </p>
                <p>
                  <span className="text-white">Destination:</span>{" "}
                  {[docket.destination_city, docket.destination_province].filter(Boolean).join(", ") || "N/A"}
                </p>
                <p>
                  <span className="text-white">Timeline:</span> {docket.timeline || "N/A"}
                </p>
                {readinessOf(docket) && (
                  <div className="break-words text-sm text-white/85">
                    <p className="font-semibold text-[#f47a55]">{briefSummary(docket)}</p>
                    <p>{guidance[readinessOf(docket)!]}</p>
                    <p>Permission covers this request only.</p>
                  </div>
                )}
                <p>
                  <span className="text-white">Current Status:</span> {formatStatus(docket.status)}
                </p>
                <p className="sm:col-span-2">
                  <span className="text-white">Additional Notes:</span> {docket.additional_notes || "N/A"}
                </p>
              </div>
              {customerQuestionsLink ? (
                <div className="mt-4 border-t border-white/10 pt-4 text-sm leading-6">
                  <p className="text-white/85">
                    <span className="text-white/60">Customer Home Base: </span>
                    <a
                      className="text-[#E55125] underline underline-offset-2 transition hover:text-[#f47a55]"
                      href={customerQuestionsLink}
                      rel="noreferrer"
                      target="_blank"
                    >
                      {customerQuestionsLink}
                    </a>
                  </p>
                  <p className="text-xs text-white/45">The customer&apos;s bookmark-able project page</p>
                </div>
              ) : null}
            </section>

            <section className="rounded-xl border border-white/12 border-l-4 border-l-[#E55125] bg-[#171717] p-5">
              <button
                aria-expanded={isCustomerCommunicationExpanded}
                className="flex w-full items-center justify-between text-left"
                onClick={() => setIsCustomerCommunicationExpanded((prev) => !prev)}
                type="button"
              >
                <h2 className="text-xl font-semibold">
                  Customer Communication
                  {unreadCustomerQuestionsCount > 0 ? (
                    <span className="ml-2 inline-flex items-center rounded-full bg-[#E55125]/20 px-2 py-0.5 text-xs font-medium text-[#E55125]">
                      {unreadCustomerQuestionsCount}
                    </span>
                  ) : null}
                </h2>
                <span
                  aria-hidden="true"
                  className={`text-xl text-[#E55125] transition-transform ${isCustomerCommunicationExpanded ? "rotate-180" : ""}`}
                >
                  v
                </span>
              </button>

              {isCustomerCommunicationExpanded ? (
                <div className="mt-5 space-y-6">
                  <div className="rounded-lg border border-white/10 bg-black/20 p-4">
                    <CustomerCommunicationTimeline
                      customerQuestions={customerSubmittedQuestions as TimelineCustomerQuestion[]}
                      marcusQuestions={timelineMarcusQuestions}
                      readOnly={!isQuestionsLocked}
                    />

                    {isQuestionsLocked ? (
                      <>
                        {customerQuestionsLink ? (
                          <div className="mt-4 text-xs leading-5">
                            <p className="text-white/80">
                              Customer Home Base:{" "}
                              <a
                                className="text-[#E55125] underline underline-offset-2 hover:text-[#f47a55]"
                                href={customerQuestionsLink}
                                rel="noreferrer"
                                target="_blank"
                              >
                                {customerQuestionsLink}
                              </a>
                            </p>
                            <p className="text-white/45">The customer&apos;s bookmark-able project page</p>
                          </div>
                        ) : (
                          <p className="mt-4 text-xs text-white/70">Customer Home Base unavailable for this docket.</p>
                        )}

                        <div className="mt-4">
                          <button
                            className="rounded-lg border border-[#E55125] px-4 py-2 text-sm font-medium text-[#E55125] transition hover:bg-[#E55125] hover:text-white disabled:cursor-not-allowed disabled:opacity-60"
                            disabled={addQuestionLoading}
                            onClick={() => {
                              setAddingQuestion((prev) => !prev);
                              setQueuedQuestions((prev) => (prev.length > 0 ? prev : [""]));
                              setAddQuestionSuccess(null);
                            }}
                            type="button"
                          >
                            + Add a Question
                          </button>
                        </div>

                        {addingQuestion ? (
                          <div className="mt-4 space-y-3 rounded-lg border border-white/10 bg-black/20 p-4">
                            <div className="space-y-3">
                              {queuedQuestions.map((queuedQuestion, index) => (
                                <label className="block text-sm text-white/85" key={`queued-question-${index + 1}`}>
                                  New Question {index + 1}
                                  <textarea
                                    className="mt-1 min-h-[120px] w-full resize-y rounded-lg border border-white/20 bg-black/45 px-3 py-2 text-white outline-none transition focus:border-[#E55125]"
                                    disabled={addQuestionLoading}
                                    onChange={(event) => updateQueuedQuestion(index, event.target.value)}
                                    placeholder="Type your question here..."
                                    value={queuedQuestion}
                                  />
                                </label>
                              ))}
                            </div>
                            <button
                              className="text-sm font-medium text-[#E55125] underline underline-offset-2 transition hover:text-[#f47a55] disabled:cursor-not-allowed disabled:opacity-60"
                              disabled={addQuestionLoading || queuedQuestions.length >= MAX_QUESTIONS}
                              onClick={addQueuedQuestionField}
                              type="button"
                            >
                              + Add Another
                            </button>
                            <button
                              className="rounded-lg bg-[#E55125] px-4 py-2 text-sm font-medium text-white transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-70"
                              disabled={addQuestionLoading}
                              onClick={sendQueuedQuestions}
                              type="button"
                            >
                              {addQuestionLoading ? "Sending..." : "Send Questions"}
                            </button>
                          </div>
                        ) : null}

                        {addQuestionSuccess ? <p className="mt-3 text-sm text-emerald-400">{addQuestionSuccess}</p> : null}
                      </>
                    ) : !shouldHideQuestionsAndProceed ? (
                      <>
                        <div className="mt-4 space-y-3 border-t border-white/10 pt-4">
                          {questions.map((question, index) => (
                            <label className="block text-sm text-white/85" key={`question-${index + 1}`}>
                              Question {index + 1}
                              <textarea
                                className="mt-1 min-h-[120px] w-full resize-y rounded-lg border border-white/20 bg-black/45 px-3 py-2 text-white outline-none transition focus:border-[#E55125]"
                                disabled={false}
                                onChange={(event) => updateQuestion(index, event.target.value)}
                                placeholder="Type your question here..."
                                value={question}
                              />
                            </label>
                          ))}
                        </div>

                        <div className="mt-4 flex flex-wrap gap-3">
                          <button
                            className="rounded-lg border border-[#E55125] px-4 py-2 text-sm font-medium text-[#E55125] transition hover:bg-[#E55125] hover:text-white disabled:cursor-not-allowed disabled:opacity-60"
                            disabled={questions.length >= MAX_QUESTIONS}
                            onClick={addQuestionField}
                            type="button"
                          >
                            + Add Question
                          </button>
                          <button
                            className="rounded-lg bg-[#E55125] px-4 py-2 text-sm font-medium text-white transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-70"
                            disabled={savingQuestions}
                            onClick={sendQuestions}
                            type="button"
                          >
                            {savingQuestions ? "Sending..." : "Send Questions to Customer"}
                          </button>
                        </div>
                      </>
                    ) : null}
                  </div>
                </div>
              ) : null}
            </section>

            {smsLog.length > 0 ? (
              <section className="rounded-xl border border-white/12 bg-[#171717] p-5">
                <h2 className="text-lg font-semibold">SMS Notifications</h2>
                <p className="mt-1 text-sm text-white/60">Twilio send + delivery status. Failed sends are flagged.</p>
                <div className="mt-4 space-y-2">
                  {smsLog.map((sms) => {
                    const failed =
                      sms.status === "failed" || sms.status === "undelivered" || sms.status === "send_error";
                    return (
                      <div
                        className={`flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3 text-sm ${
                          failed ? "border-red-500/40 bg-red-500/10" : "border-white/10 bg-black/20"
                        }`}
                        key={sms.id}
                      >
                        <div className="min-w-0">
                          <p className={`font-medium ${failed ? "text-red-300" : "text-white/85"}`}>
                            {failed ? "📱 SMS FAILED" : "📱 SMS sent"}
                            <span className="ml-2 text-xs font-normal text-white/50">
                              {sms.sms_type ?? "sms"}
                              {sms.to_last4 ? ` · ••••${sms.to_last4}` : ""}
                              {` · ${sms.status ?? "sent"}`}
                            </span>
                          </p>
                          {failed && (sms.error_code || sms.error_message) ? (
                            <p className="mt-0.5 text-xs text-red-300/80">
                              {sms.error_code ? `[${sms.error_code}] ` : ""}
                              {sms.error_message ?? ""}
                            </p>
                          ) : null}
                        </div>
                        {sms.created_at ? (
                          <span className="shrink-0 text-xs text-white/40">
                            {new Date(sms.created_at).toLocaleString("en-CA", { dateStyle: "medium", timeStyle: "short" })}
                          </span>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              </section>
            ) : null}

            {shouldShowSmartProceedButton ? (
              <section>
                <button
                  className={smartProceedButtonClassName}
                  disabled={proceeding}
                  onClick={proceedWithoutQuestions}
                  type="button"
                >
                  {proceeding ? "Confirming..." : smartProceedButtonLabel}
                </button>
                {proceedConfirmation ? <p className="mt-3 text-sm text-emerald-400">{proceedConfirmation}</p> : null}
              </section>
            ) : null}

            {isSubmittedStatus ? (
              <section className="rounded-xl border border-white/12 border-l-4 border-l-[#22c55e] bg-[#22c55e]/10 p-5">
                <p className="text-sm font-medium text-white">{formatReportSentMessage(reportSentAt)}</p>
                {reportUrl ? (
                  <>
                    <div className="mt-3 flex flex-wrap gap-3">
                      <a
                        className="inline-flex rounded-lg border border-[#22c55e] px-4 py-2 text-sm font-medium text-[#22c55e] transition hover:bg-[#22c55e]/10"
                        href={reportUrl}
                        rel="noreferrer"
                        target="_blank"
                      >
                        View Report
                      </a>
                      <button
                        className="inline-flex rounded-lg border border-[#22c55e] px-4 py-2 text-sm font-medium text-[#22c55e] transition hover:bg-[#22c55e]/10 disabled:cursor-not-allowed disabled:opacity-60"
                        disabled={sendingReminder}
                        onClick={sendReportReminder}
                        type="button"
                      >
                        {sendingReminder ? "Sending..." : reminderSent ? "Reminder Sent ✓" : "Send Reminder"}
                      </button>
                    </div>
                    {reminderError ? <p className="mt-2 text-sm text-red-300">{reminderError}</p> : null}
                  </>
                ) : null}
              </section>
            ) : null}

            {currentStatus === "decision_made" ? (
              <section className="rounded-xl border border-white/12 border-l-4 border-l-[#22c55e] bg-[#22c55e]/10 p-5">
                <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
                  <div>
                    <p className="text-sm font-medium text-white">
                      Customer has approved - {formatChosenPath(chosenPath)}. {agreementSigned ? "Agreement signed." : agreementSentAt ? "Agreement sent; awaiting signature." : "Send the purchase agreement when ready."}
                    </p>
                    {agreementConfirmation ? <p className="mt-2 text-sm text-emerald-300">{agreementConfirmation}</p> : null}
                  </div>
                  <button
                    className="inline-flex rounded-lg bg-[#E55125] px-4 py-2 text-sm font-bold text-white transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-60"
                    disabled={!canSendAgreement || sendingAgreement}
                    onClick={sendAgreement}
                    type="button"
                  >
                    {sendingAgreement ? "Sending..." : agreementSentAt ? "Resend Agreement" : "Send Agreement"}
                  </button>
                </div>
              </section>
            ) : null}

            {showCloseOut ? (
              <section className="rounded-xl border border-white/12 bg-[#171717] p-5">
                <h2 className="text-xl font-semibold">Purchase Close-Out</h2>
                <p className="mt-1 text-sm text-white/60">Both must be confirmed before this deal can move to delivery.</p>
                <div className="mt-4 grid gap-3 sm:grid-cols-2">
                  <div
                    className={`flex items-center justify-between rounded-lg border p-4 ${
                      agreementSigned ? "border-[#22c55e]/40 bg-[#22c55e]/10" : "border-white/10 bg-black/20"
                    }`}
                  >
                    <div>
                      <p className="text-sm font-medium text-white">Agreement signed</p>
                      <p className="mt-0.5 text-xs text-white/55">
                        {agreementSigned
                          ? "Signed by the customer."
                          : agreementSentAt
                            ? "Sent; awaiting signature."
                            : "Not sent yet."}
                      </p>
                    </div>
                    <span className={`text-sm font-semibold ${agreementSigned ? "text-[#4ade80]" : "text-white/40"}`}>
                      {agreementSigned ? "✓ Done" : "Pending"}
                    </span>
                  </div>
                  <div
                    className={`flex items-center justify-between rounded-lg border p-4 ${
                      depositPaid ? "border-[#22c55e]/40 bg-[#22c55e]/10" : "border-white/10 bg-black/20"
                    }`}
                  >
                    <div>
                      <p className="text-sm font-medium text-white">Deposit paid</p>
                      <p className="mt-0.5 text-xs text-white/55">
                        {depositPaid ? "Payment confirmed." : "Mark once accounting confirms the deposit."}
                      </p>
                    </div>
                    <span className={`text-sm font-semibold ${depositPaid ? "text-[#4ade80]" : "text-white/40"}`}>
                      {depositPaid ? "✓ Done" : "Pending"}
                    </span>
                  </div>
                </div>
                <div className="mt-4 flex flex-wrap items-center gap-3">
                  {currentStatus === "decision_made" ? (
                    <button
                      className="inline-flex rounded-lg border border-white/15 px-4 py-2 text-sm font-medium text-white/80 transition hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-60"
                      disabled={depositBusy}
                      onClick={handleToggleDepositPaid}
                      type="button"
                    >
                      {depositBusy ? "Saving..." : depositPaid ? "Unmark Deposit Paid" : "Mark Deposit Paid"}
                    </button>
                  ) : null}
                  {inDelivery ? (
                    <span className="inline-flex items-center gap-2 rounded-lg border border-[#38bdf8]/40 bg-[#38bdf8]/10 px-4 py-2 text-sm font-semibold text-[#7dd3fc]">
                      🚚 In delivery
                    </span>
                  ) : isCleared ? (
                    <span className="inline-flex items-center gap-2 rounded-lg border border-[#22c55e]/40 bg-[#22c55e]/10 px-4 py-2 text-sm font-semibold text-[#4ade80]">
                      ✅ Purchase complete
                    </span>
                  ) : canMoveToDelivery ? (
                    <button
                      className="inline-flex rounded-lg bg-[#E55125] px-4 py-2 text-sm font-bold text-white transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-60"
                      disabled={deliveryBusy}
                      onClick={handleMoveToDelivery}
                      type="button"
                    >
                      {deliveryBusy ? "Moving..." : "Move to Delivery →"}
                    </button>
                  ) : (
                    <span className="text-xs text-white/45">Move to Delivery unlocks once both are green.</span>
                  )}
                </div>
                {closeOutError ? <p className="mt-3 text-sm text-red-300">{closeOutError}</p> : null}
              </section>
            ) : null}

            {showCloseOut ? (
              <InvoiceLedger
                docketId={id}
                onDepositSynced={() => setDocket((previous) => (previous ? { ...previous, deposit_paid: true } : previous))}
              />
            ) : null}

            {inDelivery ? <ShipmentPanel docketId={id} /> : null}

            {shouldShowResearchSummary ? (
              <section className="space-y-6 rounded-xl border border-white/12 bg-[#171717] p-5">
                <div>
                  <h2 className="text-xl font-semibold">Research Summary</h2>
                  <p className="mt-1 text-sm text-white/60">Submitted report data for review.</p>
                </div>

                {hasAuctionResearchSummary ? (
                  <div className="rounded-lg border border-white/10 bg-black/20 p-4">
                    <h3 className="text-lg font-medium">Auction Research</h3>
                    <div className="mt-4 grid gap-3 sm:grid-cols-3">
                      <div className="rounded-md border border-white/10 bg-black/25 p-3">
                        <p className="text-xs uppercase tracking-wide text-white/45">Hammer Price Range</p>
                        <p className="mt-1 text-sm font-semibold text-white">
                          {formatJpy(hammerPriceLowJpy)} - {formatJpy(hammerPriceHighJpy)}
                        </p>
                      </div>
                      <div className="rounded-md border border-white/10 bg-black/25 p-3">
                        <p className="text-xs uppercase tracking-wide text-white/45">Recommended Max Bid</p>
                        <p className="mt-1 text-sm font-semibold text-white">{formatJpy(recommendedMaxBidJpy)}</p>
                      </div>
                      <div className="rounded-md border border-white/10 bg-black/25 p-3">
                        <p className="text-xs uppercase tracking-wide text-white/45">Auction Lots</p>
                        <p className="mt-1 text-sm font-semibold text-white">{auctionListings.length}</p>
                      </div>
                    </div>
                    {salesHistoryNotes.trim() ? (
                      <div className="mt-4">
                        <p className="text-xs uppercase tracking-wide text-white/45">Sales History Notes</p>
                        <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-white/85">{salesHistoryNotes}</p>
                      </div>
                    ) : null}
                  </div>
                ) : null}

                {submittedDealerOptions.length > 0 ? (
                  <div className="space-y-4">
                    <h3 className="text-lg font-medium">Private Dealer Options</h3>
                    {submittedDealerOptions.map((option) => {
                      const vehicleDetails = [
                        option.year,
                        option.make,
                        option.model,
                        option.grade,
                        option.mileage,
                        option.colour,
                        option.transmission,
                        option.trim,
                      ].filter((value) => value.trim().length > 0);

                      return (
                        <article
                          className="rounded-lg border border-white/10 bg-black/20 p-4"
                          key={`summary-dealer-option-${option.optionNumber}`}
                        >
                          <div className="flex flex-wrap items-start justify-between gap-3">
                            <div>
                              <h4 className="text-base font-semibold text-white">Option {option.optionNumber}</h4>
                              <p className="mt-1 text-sm text-white/70">
                                {vehicleDetails.length > 0 ? vehicleDetails.join(" / ") : "Vehicle details not provided"}
                              </p>
                            </div>
                            <div className="text-right text-sm">
                              <p className="font-semibold text-white">{formatJpy(option.dealerPriceJpy)}</p>
                              <p className="text-white/60">{formatCad(option.dealerPriceCad)}</p>
                            </div>
                          </div>

                          {option.photos.length > 0 ? (
                            <div className="mt-4 grid grid-cols-3 gap-3 sm:grid-cols-6">
                              {option.photos.map((photoPath, photoIndex) => {
                                const previewUrl = photoPreviewUrls[photoPath];
                                const fileName = extractOriginalFileName(photoPath);

                                return (
                                  <div
                                    className="aspect-square overflow-hidden rounded-md border border-white/15 bg-black/35"
                                    key={`${option.optionNumber}-${photoPath}-${photoIndex}`}
                                    title={fileName}
                                  >
                                    {previewUrl ? (
                                      // eslint-disable-next-line @next/next/no-img-element
                                      <img alt={fileName} className="h-full w-full object-cover" src={previewUrl} />
                                    ) : (
                                      <div className="flex h-full w-full items-center justify-center text-[10px] text-white/45">
                                        No preview
                                      </div>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          ) : null}

                          {option.notes.trim() ? (
                            <div className="mt-4">
                              <p className="text-xs uppercase tracking-wide text-white/45">Notes</p>
                              <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-white/85">{option.notes}</p>
                            </div>
                          ) : null}
                        </article>
                      );
                    })}
                  </div>
                ) : null}

                {overallNotes.trim() ? (
                  <div className="rounded-lg border border-white/10 bg-black/20 p-4">
                    <h3 className="text-lg font-medium">Overall Notes / Recommendation</h3>
                    <p className="mt-3 whitespace-pre-wrap text-sm leading-6 text-white/85">{overallNotes}</p>
                  </div>
                ) : null}

                {!hasAuctionResearchSummary && submittedDealerOptions.length === 0 && !overallNotes.trim() ? (
                  <p className="rounded-lg border border-white/10 bg-black/20 p-4 text-sm text-white/65">
                    No submitted research data was found for this docket.
                  </p>
                ) : null}

                <div className="flex justify-end">
                  <button
                    className="rounded-lg border border-white/25 bg-transparent px-5 py-2.5 text-sm font-medium text-white/75 transition hover:border-[#E55125] hover:text-white disabled:cursor-not-allowed disabled:opacity-60"
                    onClick={startSentReportEdit}
                    type="button"
                  >
                    Edit &amp; Resend Report
                  </button>
                </div>
              </section>
            ) : null}

            {shouldShowResearchForm ? (
              <section className="space-y-6 rounded-xl border border-white/12 bg-[#171717] p-5" ref={researchBuilderTopRef}>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h2 className="text-xl font-semibold">Research Report Builder</h2>
                  <div className="flex items-center gap-2">
                    {isResearchInProgress && !isEditingSubmittedReport ? (
                      <button
                        className="rounded-lg border border-white/20 bg-transparent px-3 py-1.5 text-xs font-medium text-white/70 transition hover:border-white/35 hover:bg-white/5 hover:text-white disabled:cursor-not-allowed disabled:opacity-60"
                        disabled={rollingBackResearch || submittingResearch}
                        onClick={() => void rollbackResearchToCommunication()}
                        title="Roll back to the previous stage"
                        type="button"
                      >
                        {rollingBackResearch ? "Rolling Back..." : "Back to Communication"}
                      </button>
                    ) : null}
                    <button
                      className="rounded-lg border border-white/15 px-3 py-1.5 text-xs font-medium text-white/60 transition hover:border-white/30 hover:text-white disabled:cursor-not-allowed disabled:opacity-60"
                      disabled={isFormDisabled || rollingBackResearch}
                      onClick={scrollToResearchBuilderTop}
                      type="button"
                    >
                      Top
                    </button>
                    <button
                      className="rounded-lg border border-white/15 px-3 py-1.5 text-xs font-medium text-white/60 transition hover:border-white/30 hover:text-white disabled:cursor-not-allowed disabled:opacity-60"
                      disabled={isFormDisabled || rollingBackResearch}
                      onClick={scrollToResearchBuilderBottom}
                      type="button"
                    >
                      Bottom
                    </button>
                  </div>
                </div>

                {draftSavedAt ? (
                  <div>
                    <span
                      className={`inline-flex rounded-full border px-3 py-1 text-xs font-medium transition-colors duration-500 ${
                        draftSavedIsFresh
                          ? "border-green-500 text-green-400"
                          : "border-gray-500 text-gray-500"
                      }`}
                    >
                      ✓ Draft saved · {formatDraftSavedAgo(draftSavedAt, draftSavedNow)}
                    </span>
                  </div>
                ) : null}

                <div className="overflow-hidden rounded-lg border border-white/10 bg-black/20">
                  <button
                    className="flex w-full items-center justify-between gap-4 px-4 py-4 text-left transition hover:bg-white/[0.03] disabled:cursor-not-allowed"
                    disabled={isFormDisabled}
                    onClick={toggleAuctionSection}
                    type="button"
                  >
                    <span className="flex min-w-0 flex-wrap items-center gap-2 text-lg font-medium">
                      <span>🔨 Auction Lots</span>
                      {!sectionExpanded.auction && !auctionHasMeaningfulData ? (
                        <>
                          <span className="text-white/45">·</span>
                          <span className="text-sm font-normal text-white/45">Click to start</span>
                        </>
                      ) : null}
                    </span>
                    <span className="flex shrink-0 items-center gap-3">
                      {!sectionExpanded.auction && auctionHasMeaningfulData ? (
                        <span className="inline-flex items-center gap-2 text-xs font-medium text-white/65">
                          <span className="h-2 w-2 rounded-full bg-[#E55125]" />
                          {meaningfulAuctionListings.length} {meaningfulAuctionListings.length === 1 ? "lot" : "lots"}
                        </span>
                      ) : null}
                      <span
                        className={`inline-block text-sm text-white/45 transition-transform duration-200 ${
                          sectionExpanded.auction ? "rotate-90" : ""
                        }`}
                      >
                        ›
                      </span>
                    </span>
                  </button>

                  <div
                    className={`grid transition-all duration-300 ${
                      sectionExpanded.auction ? "grid-rows-[1fr]" : "grid-rows-[0fr]"
                    }`}
                  >
                    {sectionExpanded.auction ? (
                      <div className="overflow-hidden">
                        <div className="space-y-4 border-t border-white/10 p-4">
                          <div className="grid gap-4 sm:grid-cols-3">
                            <label className="text-sm text-white/85">
                              Hammer Price Low (JPY)
                              <input
                                className="mt-1 w-full rounded-lg border border-white/20 bg-black/45 px-3 py-2 text-white outline-none transition focus:border-[#E55125]"
                                disabled={isFormDisabled}
                                min={0}
                                onChange={(event) => setHammerPriceLowJpy(event.target.value)}
                                placeholder="e.g. 1200000"
                                type="number"
                                value={hammerPriceLowJpy}
                              />
                            </label>
                            <label className="text-sm text-white/85">
                              Hammer Price High (JPY)
                              <input
                                className="mt-1 w-full rounded-lg border border-white/20 bg-black/45 px-3 py-2 text-white outline-none transition focus:border-[#E55125]"
                                disabled={isFormDisabled}
                                min={0}
                                onChange={(event) => setHammerPriceHighJpy(event.target.value)}
                                placeholder="e.g. 1700000"
                                type="number"
                                value={hammerPriceHighJpy}
                              />
                            </label>
                            <label className="text-sm text-white/85">
                              Recommended Max Bid (JPY)
                              <input
                                className="mt-1 w-full rounded-lg border border-white/20 bg-black/45 px-3 py-2 text-white outline-none transition focus:border-[#E55125]"
                                disabled={isFormDisabled}
                                min={0}
                                onChange={(event) => setRecommendedMaxBidJpy(event.target.value)}
                                placeholder="e.g. 1600000"
                                type="number"
                                value={recommendedMaxBidJpy}
                              />
                            </label>
                          </div>
                          <label className="block text-sm text-white/85">
                            Sales History Notes
                            <textarea
                              className="mt-1 min-h-28 w-full rounded-lg border border-white/20 bg-black/45 px-3 py-2 text-white outline-none transition focus:border-[#E55125]"
                              disabled={isFormDisabled}
                              onChange={(event) => setSalesHistoryNotes(event.target.value)}
                              placeholder="Include previous sales and market behavior."
                              value={salesHistoryNotes}
                            />
                          </label>

                          <div className="flex flex-wrap items-center justify-between gap-3">
                            <h3 className="text-lg font-medium">Current Weekly Auction Listings</h3>
                            <button
                              className="rounded-lg border border-[#E55125] px-4 py-2 text-sm font-medium text-[#E55125] transition hover:bg-[#E55125] hover:text-white disabled:cursor-not-allowed disabled:opacity-60"
                              disabled={isFormDisabled}
                              onClick={addAuctionListing}
                              type="button"
                            >
                              + Add Another Auction Lot
                            </button>
                          </div>

                          <div className="space-y-4">
                            {auctionListings.map((listing, listingIndex) => (
                              <div className="space-y-3 rounded-lg border border-white/10 bg-black/25 p-4" key={`auction-listing-${listingIndex + 1}`}>
                                <div className="flex items-center justify-between gap-3">
                                  <p className="text-sm font-medium text-white/90">Auction Listing {listingIndex + 1}</p>
                                  {auctionListings.length > 1 ? (
                                    <button
                                      className="rounded-md border border-red-400/60 px-3 py-1 text-xs text-red-300 transition hover:bg-red-400/10"
                                      disabled={isFormDisabled}
                                      onClick={() => removeAuctionListing(listingIndex)}
                                      type="button"
                                    >
                                      Remove
                                    </button>
                                  ) : null}
                                </div>
                                <label className="block text-sm text-white/85">
                                  Lot Title
                                  <input
                                    className="mt-1 w-full rounded-lg border border-white/20 bg-black/45 px-3 py-2 text-white outline-none transition focus:border-[#E55125]"
                                    disabled={isFormDisabled}
                                    onChange={(event) => updateAuctionListing(listingIndex, { lotTitle: event.target.value })}
                                    type="text"
                                    value={listing.lotTitle}
                                  />
                                </label>
                                <label className="block text-sm text-white/85">
                                  Specs
                                  <textarea
                                    className="mt-1 min-h-24 w-full rounded-lg border border-white/20 bg-black/45 px-3 py-2 text-white outline-none transition focus:border-[#E55125]"
                                    disabled={isFormDisabled}
                                    onChange={(event) => updateAuctionListing(listingIndex, { specs: event.target.value })}
                                    value={listing.specs}
                                  />
                                </label>
                                <PhotoUploadDropzone
                                  disabled={isFormDisabled}
                                  isUploading={uploadingTarget === `auction-listing-${listingIndex + 1}`}
                                  label="Photos"
                                  onFilesSelected={(files) => void handleAuctionListingPhotosUpload(listingIndex, files)}
                                />
                                {listing.photos.length > 0 ? (
                                  <div className="flex flex-wrap gap-3">
                                    {listing.photos.map((photoPath, photoIndex) => {
                                      const previewUrl = photoPreviewUrls[photoPath];
                                      const fileName = extractOriginalFileName(photoPath);

                                      return (
                                        <div className="w-20" key={`${photoPath}-${photoIndex}`}>
                                          <div className="relative h-20 w-20 overflow-hidden rounded-md border border-white/20 bg-black/45">
                                            {previewUrl ? (
                                              // eslint-disable-next-line @next/next/no-img-element
                                              <img
                                                alt={fileName}
                                                className="h-full w-full object-cover"
                                                src={previewUrl}
                                              />
                                            ) : (
                                              <div className="flex h-full w-full items-center justify-center text-[10px] text-white/50">
                                                No preview
                                              </div>
                                            )}
                                            <button
                                              aria-label={`Remove ${fileName}`}
                                              className="absolute right-1 top-1 h-5 w-5 rounded-full bg-black/70 text-xs text-white transition hover:bg-red-500"
                                              disabled={isFormDisabled}
                                              onClick={() => removeAuctionListingPhoto(listingIndex, photoIndex)}
                                              type="button"
                                            >
                                              ×
                                            </button>
                                          </div>
                                          <p className="mt-1 truncate text-[10px] text-white/70" title={fileName}>
                                            {fileName}
                                          </p>
                                        </div>
                                      );
                                    })}
                                  </div>
                                ) : null}
                              </div>
                            ))}
                          </div>
                        </div>
                      </div>
                    ) : null}
                  </div>
                </div>

                <div className="overflow-hidden rounded-lg border border-white/10 bg-black/20">
                  <button
                    className="flex w-full items-center justify-between gap-4 px-4 py-4 text-left transition hover:bg-white/[0.03] disabled:cursor-not-allowed"
                    disabled={isFormDisabled}
                    onClick={toggleDealerSection}
                    type="button"
                  >
                    <span className="flex min-w-0 flex-wrap items-center gap-2 text-lg font-medium">
                      <span>🚗 Private Dealer Options</span>
                      {!sectionExpanded.dealer && !dealerHasMeaningfulData ? (
                        <>
                          <span className="text-white/45">·</span>
                          <span className="text-sm font-normal text-white/45">Click to start</span>
                        </>
                      ) : null}
                    </span>
                    <span className="flex shrink-0 items-center gap-3">
                      {!sectionExpanded.dealer && dealerHasMeaningfulData ? (
                        <span className="inline-flex items-center gap-2 text-xs font-medium text-white/65">
                          <span className="h-2 w-2 rounded-full bg-[#E55125]" />
                          {meaningfulDealerOptions.length} {meaningfulDealerOptions.length === 1 ? "option" : "options"}
                        </span>
                      ) : null}
                      <span
                        className={`inline-block text-sm text-white/45 transition-transform duration-200 ${
                          sectionExpanded.dealer ? "rotate-90" : ""
                        }`}
                      >
                        ›
                      </span>
                    </span>
                  </button>

                  <div
                    className={`grid transition-all duration-300 ${
                      sectionExpanded.dealer ? "grid-rows-[1fr]" : "grid-rows-[0fr]"
                    }`}
                  >
                    {sectionExpanded.dealer ? (
                      <div className="overflow-hidden space-y-3 border-t border-white/10 p-4">
                        <div className="space-y-3">
                          {dealerOptions.map((option) => (
                            <div
                              className="rounded-lg border border-white/10 bg-black/25"
                              key={`dealer-option-${option.optionNumber}`}
                              ref={(element) => {
                                dealerOptionRefs.current[option.optionNumber] = element;
                              }}
                            >
                              <button
                                className="flex w-full items-center justify-between px-4 py-3 text-left text-sm font-medium text-white/90"
                                disabled={isFormDisabled}
                                onClick={() =>
                                  updateDealerOption(option.optionNumber, {
                                    expanded: !option.expanded,
                                  })
                                }
                                type="button"
                              >
                                <span className="min-w-0 truncate pr-3">{formatDealerOptionHeader(option)}</span>
                                <span>{option.expanded ? "Hide" : "Expand"}</span>
                              </button>

                        {option.expanded ? (
                          <div className="space-y-3 border-t border-white/10 px-4 py-4">
                            <div className="grid gap-3 sm:grid-cols-3">
                              <label className="text-sm text-white/85">
                                Year
                                <input
                                  className="mt-1 w-full rounded-lg border border-white/20 bg-black/45 px-3 py-2 text-white outline-none transition focus:border-[#E55125]"
                                  disabled={isFormDisabled}
                                  onChange={(event) => updateDealerOption(option.optionNumber, { year: event.target.value })}
                                  type="text"
                                  value={option.year}
                                />
                              </label>
                              <label className="text-sm text-white/85">
                                Make
                                <input
                                  className="mt-1 w-full rounded-lg border border-white/20 bg-black/45 px-3 py-2 text-white outline-none transition focus:border-[#E55125]"
                                  disabled={isFormDisabled}
                                  onChange={(event) => updateDealerOption(option.optionNumber, { make: event.target.value })}
                                  type="text"
                                  value={option.make}
                                />
                              </label>
                              <label className="text-sm text-white/85">
                                Model
                                <input
                                  className="mt-1 w-full rounded-lg border border-white/20 bg-black/45 px-3 py-2 text-white outline-none transition focus:border-[#E55125]"
                                  disabled={isFormDisabled}
                                  onChange={(event) => updateDealerOption(option.optionNumber, { model: event.target.value })}
                                  type="text"
                                  value={option.model}
                                />
                              </label>
                            </div>

                            <div className="grid gap-3 sm:grid-cols-3">
                              <label className="text-sm text-white/85">
                                Grade
                                <input
                                  className="mt-1 w-full rounded-lg border border-white/20 bg-black/45 px-3 py-2 text-white outline-none transition focus:border-[#E55125]"
                                  disabled={isFormDisabled}
                                  onChange={(event) => updateDealerOption(option.optionNumber, { grade: event.target.value })}
                                  type="text"
                                  value={option.grade}
                                />
                              </label>
                              <label className="text-sm text-white/85">
                                Mileage
                                <input
                                  className="mt-1 w-full rounded-lg border border-white/20 bg-black/45 px-3 py-2 text-white outline-none transition focus:border-[#E55125]"
                                  disabled={isFormDisabled}
                                  onChange={(event) => updateDealerOption(option.optionNumber, { mileage: event.target.value })}
                                  type="text"
                                  value={option.mileage}
                                />
                              </label>
                              <label className="text-sm text-white/85">
                                Colour
                                <input
                                  className="mt-1 w-full rounded-lg border border-white/20 bg-black/45 px-3 py-2 text-white outline-none transition focus:border-[#E55125]"
                                  disabled={isFormDisabled}
                                  onChange={(event) => updateDealerOption(option.optionNumber, { colour: event.target.value })}
                                  type="text"
                                  value={option.colour}
                                />
                              </label>
                            </div>

                            <div className="grid gap-3 sm:grid-cols-3">
                              <div className="text-sm text-white/85">
                                Transmission
                                <div className="mt-1 flex rounded-lg border border-white/20 bg-black/35 p-1">
                                  <button
                                    className={`flex-1 rounded-md px-3 py-2 text-xs font-medium transition ${
                                      option.transmission === "Manual"
                                        ? "bg-[#E55125] text-white"
                                        : "text-white/75 hover:bg-white/10"
                                    }`}
                                    disabled={isFormDisabled}
                                    onClick={() => updateDealerOption(option.optionNumber, { transmission: "Manual" })}
                                    type="button"
                                  >
                                    Manual
                                  </button>
                                  <button
                                    className={`flex-1 rounded-md px-3 py-2 text-xs font-medium transition ${
                                      option.transmission === "Auto"
                                        ? "bg-[#E55125] text-white"
                                        : "text-white/75 hover:bg-white/10"
                                    }`}
                                    disabled={isFormDisabled}
                                    onClick={() => updateDealerOption(option.optionNumber, { transmission: "Auto" })}
                                    type="button"
                                  >
                                    Auto
                                  </button>
                                </div>
                              </div>
                              <label className="text-sm text-white/85">
                                Trim
                                <input
                                  className="mt-1 w-full rounded-lg border border-white/20 bg-black/45 px-3 py-2 text-white outline-none transition focus:border-[#E55125]"
                                  disabled={isFormDisabled}
                                  onChange={(event) => updateDealerOption(option.optionNumber, { trim: event.target.value })}
                                  type="text"
                                  value={option.trim}
                                />
                              </label>
                              <label className="text-sm text-white/85">
                                Dealer Price (JPY)
                                <input
                                  className="mt-1 w-full rounded-lg border border-white/20 bg-black/45 px-3 py-2 text-white outline-none transition focus:border-[#E55125]"
                                  disabled={isFormDisabled}
                                  min={0}
                                  onChange={(event) =>
                                    updateDealerOption(option.optionNumber, { dealerPriceJpy: event.target.value })
                                  }
                                  type="number"
                                  value={option.dealerPriceJpy}
                                />
                              </label>
                            </div>

                            <PhotoUploadDropzone
                              disabled={isFormDisabled}
                              isUploading={uploadingTarget === `dealer-option-${option.optionNumber}-photos`}
                              label="Photos"
                              onFilesSelected={(files) => void handleDealerOptionPhotosUpload(option.optionNumber, files)}
                            />

                            <label className="block text-sm text-white/85">
                              Sales Sheet
                              <input
                                accept={SALES_SHEET_ACCEPT}
                                className="mt-1 block w-full text-sm text-white/75 file:mr-4 file:rounded-md file:border-0 file:bg-white/10 file:px-3 file:py-2 file:text-sm file:text-white"
                                disabled={isFormDisabled || uploadingTarget === `dealer-option-${option.optionNumber}-sales-sheet`}
                                onChange={(event) => void handleDealerSalesSheetUpload(option.optionNumber, event.target.files)}
                                type="file"
                              />
                              <span className="mt-1 block text-xs text-[#888]">PDF or image file</span>
                            </label>

                            {option.photos.length > 0 ? (
                              <div className="flex flex-wrap gap-3">
                                {option.photos.map((photoPath, photoIndex) => {
                                  const previewUrl = photoPreviewUrls[photoPath];
                                  const fileName = extractOriginalFileName(photoPath);

                                  return (
                                    <div className="w-20" key={`${option.optionNumber}-${photoPath}-${photoIndex}`}>
                                      <div className="relative h-20 w-20 overflow-hidden rounded-md border border-white/20 bg-black/45">
                                        {previewUrl ? (
                                          // eslint-disable-next-line @next/next/no-img-element
                                          <img
                                            alt={fileName}
                                            className="h-full w-full object-cover"
                                            src={previewUrl}
                                          />
                                        ) : (
                                          <div className="flex h-full w-full items-center justify-center text-[10px] text-white/50">
                                            No preview
                                          </div>
                                        )}
                                        <button
                                          aria-label={`Remove ${fileName}`}
                                          className="absolute right-1 top-1 h-5 w-5 rounded-full bg-black/70 text-xs text-white transition hover:bg-red-500"
                                          disabled={isFormDisabled}
                                          onClick={() => removeDealerOptionPhoto(option.optionNumber, photoIndex)}
                                          type="button"
                                        >
                                          ×
                                        </button>
                                      </div>
                                      <p className="mt-1 truncate text-[10px] text-white/70" title={fileName}>
                                        {fileName}
                                      </p>
                                    </div>
                                  );
                                })}
                              </div>
                            ) : null}
                            {option.salesSheetUrl ? (
                              (() => {
                                const salesSheetUrl =
                                  photoPreviewUrls[option.salesSheetUrl] ?? getPublicDocketFileUrl(option.salesSheetUrl);

                                return (
                                  <div className="rounded-lg border border-white/10 bg-black/25 p-3">
                                    <p className="text-xs text-emerald-300">
                                      ✅ {extractOriginalFileName(option.salesSheetUrl)} uploaded
                                    </p>
                                    {isImageUpload(option.salesSheetUrl) ? (
                                      // eslint-disable-next-line @next/next/no-img-element
                                      <img
                                        alt={extractOriginalFileName(option.salesSheetUrl)}
                                        className="mt-3 max-h-72 w-full rounded-md border border-white/10 object-contain"
                                        src={salesSheetUrl}
                                      />
                                    ) : isPdfUpload(option.salesSheetUrl) ? (
                                      <a
                                        className="mt-2 inline-flex text-xs text-[#E55125] underline underline-offset-2 hover:text-[#f47a55]"
                                        href={salesSheetUrl}
                                        rel="noreferrer"
                                        target="_blank"
                                      >
                                        Open sales sheet PDF
                                      </a>
                                    ) : null}
                                  </div>
                                );
                              })()
                            ) : null}

                            <label className="block text-sm text-white/85">
                              Notes
                              <textarea
                                className="mt-1 min-h-24 w-full rounded-lg border border-white/20 bg-black/45 px-3 py-2 text-white outline-none transition focus:border-[#E55125]"
                                disabled={isFormDisabled}
                                onChange={(event) => updateDealerOption(option.optionNumber, { notes: event.target.value })}
                                value={option.notes}
                              />
                            </label>
                          </div>
                        ) : null}
                            </div>
                          ))}
                        </div>
                        <div className="flex flex-wrap items-center justify-end gap-3 border-t border-white/10 pt-3">
                          {dealerOptions.length >= 6 ? (
                            <p className="text-xs text-white/45">Maximum 6 options reached</p>
                          ) : null}
                          <button
                            className="rounded-lg border border-[#E55125] px-4 py-2 text-sm font-medium text-[#E55125] transition hover:bg-[#E55125] hover:text-white disabled:cursor-not-allowed disabled:opacity-60"
                            disabled={isFormDisabled || dealerOptions.length >= 6}
                            onClick={addDealerOption}
                            type="button"
                          >
                            + Add Dealer Option
                          </button>
                        </div>
                      </div>
                    ) : null}
                </div>
                </div>

                <div className="space-y-4 rounded-lg border border-white/10 bg-black/20 p-4">
                  <h3 className="text-lg font-medium">Your Recommendation</h3>
                  <label className="block text-sm text-white/85">
                    Overall Notes
                    <textarea
                      className="mt-1 min-h-32 w-full rounded-lg border border-white/20 bg-black/45 px-3 py-2 text-white outline-none transition focus:border-[#E55125]"
                      disabled={isFormDisabled}
                      onChange={(event) => setOverallNotes(event.target.value)}
                      value={overallNotes}
                    />
                  </label>
                </div>

                {!isFormReadOnly ? (
                  <div className="flex flex-wrap items-center justify-end gap-3" ref={researchBuilderBottomRef}>
                    {!auctionHasMeaningfulData && !dealerHasMeaningfulData ? (
                      <p className="w-full text-right text-sm text-white/45">
                        Add at least one auction lot or dealer option
                      </p>
                    ) : null}
                    {isEditingSubmittedReport ? (
                      <button
                        className="rounded-lg border border-white/20 bg-transparent px-5 py-2.5 text-sm font-medium text-white/70 transition hover:border-white/35 hover:bg-white/5 hover:text-white disabled:cursor-not-allowed disabled:opacity-60"
                        disabled={isFormDisabled}
                        onClick={cancelSentReportEdit}
                        type="button"
                      >
                        Cancel
                      </button>
                    ) : (
                      <button
                        className="rounded-lg border border-white/20 bg-transparent px-5 py-2.5 text-sm font-medium text-white/70 transition hover:border-white/35 hover:bg-white/5 hover:text-white disabled:cursor-not-allowed disabled:opacity-60"
                        disabled={isFormDisabled}
                        onClick={() => void resetResearchForm()}
                        type="button"
                      >
                        Reset Form
                      </button>
                    )}
                    <button
                      className="rounded-lg bg-[#E55125] px-5 py-2.5 text-sm font-bold text-white transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-70"
                      disabled={isFormDisabled || uploadingTarget !== null}
                      onClick={() => void previewResearchReport()}
                      type="button"
                    >
                      {submittingResearch
                        ? "Preparing preview..."
                        : isEditingSubmittedReport
                          ? "Preview Updated Report"
                          : "Preview Report"}
                    </button>
                    <button
                      className="w-full text-right text-xs font-medium text-white/45 transition hover:text-white/70 disabled:cursor-not-allowed disabled:opacity-60"
                      disabled={isFormDisabled || uploadingTarget !== null}
                      onClick={openSendConfirmation}
                      type="button"
                    >
                      Send to Customer
                    </button>
                  </div>
                ) : null}
                {researchConfirmation && redirectCountdown !== null && redirectCountdown > 0 ? (
                  <p className="text-right text-sm text-emerald-400">
                    ✅ Research submitted successfully. Returning to your dockets in {redirectCountdown} second
                    {redirectCountdown === 1 ? "" : "s"}...
                  </p>
                ) : null}
              </section>
            ) : null}

          </>
        ) : null}
      </div>
      {showSendConfirmation && docket ? (
        <div
          aria-modal="true"
          className="fixed inset-0 z-[70] flex items-center justify-center bg-black/75 px-4 py-6 backdrop-blur-sm"
          role="dialog"
        >
          <div className="w-full max-w-lg rounded-xl border border-white/10 bg-[#141414] p-5 shadow-2xl shadow-black/50 sm:p-6">
            <div className="space-y-2">
              <h2 className="text-xl font-semibold text-white">Send Report to Customer?</h2>
              <p className="text-sm leading-6 text-white/65">
                Review the delivery details before sending this report.
              </p>
            </div>

            <div className="mt-5 space-y-5 rounded-lg border border-white/10 bg-black/25 p-4 text-sm">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.16em] text-white/45">Sending to</p>
                <p className="mt-2 font-semibold text-white">{customerDisplayName}</p>
                <p className="text-white/65">{docket.customer_email || "No email on file"}</p>
              </div>

              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.16em] text-white/45">Report includes</p>
                <ul className="mt-2 space-y-2 text-white/80">
                  <li>
                    {meaningfulAuctionListings.length > 0
                      ? `${meaningfulAuctionListings.length} auction ${
                          meaningfulAuctionListings.length === 1 ? "listing" : "listings"
                        }`
                      : "No auction listings"}
                  </li>
                  <li>
                    {meaningfulDealerOptions.length > 0
                      ? `${meaningfulDealerOptions.length} dealer ${
                          meaningfulDealerOptions.length === 1 ? "option" : "options"
                        }`
                      : "No dealer options"}
                  </li>
                  <li>{reportIncludesRecommendation ? "Agent recommendation" : "No agent recommendation"}</li>
                  <li>{reportIncludesAuctionEstimate ? "Auction estimate" : "No auction estimate"}</li>
                </ul>
              </div>

              <p className="border-t border-white/10 pt-4 text-sm leading-6 text-white/65">
                Once sent, the customer will receive an email and can view their custom report.
              </p>
            </div>

            {sendModalError ? (
              <div className="mt-4 rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm leading-6 text-red-200">
                {sendModalError}
              </div>
            ) : null}

            <div className="mt-6 flex flex-col-reverse gap-3 sm:flex-row sm:justify-between">
              <button
                className="inline-flex min-h-11 items-center justify-center rounded-lg border border-white/20 bg-transparent px-5 py-2.5 text-sm font-medium text-white/75 transition hover:border-white/35 hover:bg-white/5 hover:text-white disabled:cursor-not-allowed disabled:opacity-60"
                disabled={submittingResearch}
                onClick={closeSendConfirmation}
                type="button"
              >
                Cancel
              </button>
              <button
                className="inline-flex min-h-11 items-center justify-center rounded-lg bg-[#E55125] px-5 py-2.5 text-sm font-bold text-white transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-70"
                disabled={submittingResearch}
                onClick={() => void submitResearchReport()}
                type="button"
              >
                {submittingResearch ? "Sending..." : "Yes, Send Report"}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </main>
  );
}
