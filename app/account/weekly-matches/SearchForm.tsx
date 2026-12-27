"use client";

import {
  useId,
  useState,
  type FormEvent,
  type InputHTMLAttributes,
} from "react";
import type { Criteria } from "./premium";
import {
  bodyText,
  card,
  primaryButton,
  secondaryButton,
  sectionTitle,
} from "./styles";

const control =
  "mt-2 block min-h-12 w-full min-w-0 rounded-none border border-white/[0.14] bg-[#111111] px-4 text-[16px] text-white placeholder:text-white/30 focus:border-[#E55125] focus:outline-none";
const label = "block text-[12px] font-bold text-white/70";

type Values = Record<
  | "make"
  | "model"
  | "minYear"
  | "maxYear"
  | "maxCad"
  | "destination"
  | "trim"
  | "transmission"
  | "drivetrain"
  | "engine"
  | "maxKm"
  | "minGrade"
  | "colour"
  | "notes",
  string
>;

function toValues(criteria?: Criteria): Values {
  const text = (value?: string | number) =>
    value === undefined || value === null ? "" : String(value);
  return {
    make: text(criteria?.make),
    model: text(criteria?.model),
    minYear: text(criteria?.minYear ?? criteria?.preferredYear),
    maxYear: text(criteria?.maxYear ?? criteria?.preferredYear),
    maxCad: text(criteria?.maxCad),
    destination: text(criteria?.destination),
    trim: text(criteria?.trim),
    transmission: text(criteria?.transmission),
    drivetrain: text(criteria?.drivetrain),
    engine: text(criteria?.engine),
    maxKm: text(criteria?.maxKm),
    minGrade: text(criteria?.minGrade),
    colour: text(criteria?.colour),
    notes: text(criteria?.notes),
  };
}

const toText = (value: string) => value.trim() || undefined;
const toNumber = (value: string) => {
  const cleaned = value.replace(/[$,\s]/g, "");
  return cleaned ? Number(cleaned) : undefined;
};

function buildCriteria(values: Values, initial?: Criteria): Criteria | string {
  const make = values.make.trim();
  const model = values.model.trim();
  const destination = values.destination.trim();
  if (!make || !model || !destination)
    return "Add a make, model and delivery destination.";

  const minYear = toNumber(values.minYear);
  const maxYear = toNumber(values.maxYear);
  const newest = new Date().getFullYear();
  for (const year of [minYear, maxYear]) {
    if (
      year !== undefined &&
      (!Number.isInteger(year) || year < 1950 || year > newest)
    ) {
      return `Enter years between 1950 and ${newest}.`;
    }
  }
  if (minYear !== undefined && maxYear !== undefined && minYear > maxYear) {
    return "The first year can't be later than the last year.";
  }

  const maxCad = toNumber(values.maxCad);
  const maxKm = toNumber(values.maxKm);
  const minGrade = toNumber(values.minGrade);
  if (maxCad !== undefined && !(Number.isFinite(maxCad) && maxCad > 0))
    return "Enter your budget as a dollar amount.";
  if (maxKm !== undefined && !(Number.isInteger(maxKm) && maxKm > 0))
    return "Enter mileage as a whole number.";
  if (minGrade !== undefined && !(minGrade >= 0 && minGrade <= 6))
    return "Enter an auction grade between 0 and 6.";

  // Keep the original year preference unless the customer changed the years.
  const before = toValues(initial);
  const yearsUnchanged =
    values.minYear === before.minYear && values.maxYear === before.maxYear;
  const targetCad = initial?.targetCad;

  return {
    ...initial,
    make,
    model,
    destination,
    minYear: yearsUnchanged ? initial?.minYear : minYear,
    maxYear: yearsUnchanged ? initial?.maxYear : maxYear,
    preferredYear: yearsUnchanged ? initial?.preferredYear : undefined,
    maxCad,
    targetCad:
      targetCad && maxCad && targetCad > maxCad ? undefined : targetCad,
    trim: toText(values.trim),
    transmission: toText(values.transmission),
    drivetrain: toText(values.drivetrain),
    engine: toText(values.engine),
    maxKm,
    minGrade,
    colour: toText(values.colour),
    notes: toText(values.notes),
  };
}

function Field({
  name,
  ...props
}: { name: string } & InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label className={label}>
      {name}
      <input {...props} className={control} />
    </label>
  );
}

function Choice({
  name,
  value,
  options,
  onChange,
}: {
  name: string;
  value: string;
  options: string[];
  onChange: (value: string) => void;
}) {
  const choices =
    value && !options.includes(value) ? [value, ...options] : options;
  return (
    <label className={label}>
      {name}
      <select
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className={control}
      >
        <option value="">Any</option>
        {choices.map((option) => (
          <option key={option}>{option}</option>
        ))}
      </select>
    </label>
  );
}

export function SearchForm({
  title,
  submitLabel,
  initial,
  busy,
  saving,
  onSubmit,
  onClose,
}: {
  title: string;
  submitLabel: string;
  initial?: Criteria;
  busy: boolean;
  saving: boolean;
  onSubmit: (criteria: Criteria) => void;
  onClose: () => void;
}) {
  const [values, setValues] = useState(() => toValues(initial));
  const [error, setError] = useState<string | null>(null);
  const titleId = useId();

  const set = (key: keyof Values) => (value: string) =>
    setValues((current) => ({ ...current, [key]: value }));
  const bind = (key: keyof Values) => ({
    value: values[key],
    onChange: (event: { target: { value: string } }) =>
      set(key)(event.target.value),
  });

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const result = buildCriteria(values, initial);
    if (typeof result === "string") {
      setError(result);
      return;
    }
    setError(null);
    onSubmit(result);
  }

  return (
    <form
      onSubmit={submit}
      aria-labelledby={titleId}
      className={`${card} p-5 sm:p-6`}
    >
      <h3 id={titleId} className={sectionTitle}>
        {title}
      </h3>

      <div className="mt-5 grid gap-4 sm:grid-cols-2">
        <Field
          name="Make"
          placeholder="Nissan"
          required
          autoFocus
          maxLength={60}
          {...bind("make")}
        />
        <Field
          name="Model"
          placeholder="Skyline"
          required
          maxLength={80}
          {...bind("model")}
        />
        <div className="grid grid-cols-2 gap-3">
          <Field
            name="From year"
            placeholder="1995"
            inputMode="numeric"
            maxLength={4}
            {...bind("minYear")}
          />
          <Field
            name="To year"
            placeholder="1998"
            inputMode="numeric"
            maxLength={4}
            {...bind("maxYear")}
          />
        </div>
        <Field
          name="Maximum landed budget (CAD)"
          placeholder="45,000"
          inputMode="decimal"
          {...bind("maxCad")}
        />
        <div className="sm:col-span-2">
          <Field
            name="Delivery destination"
            placeholder="City, province"
            required
            maxLength={120}
            {...bind("destination")}
          />
        </div>
      </div>

      <details className="mt-5 border-y border-white/[0.08]">
        <summary className="flex min-h-12 cursor-pointer items-center text-[13px] font-bold text-white/80 hover:text-white">
          More details
        </summary>
        <div className="grid gap-4 pb-5 pt-2 sm:grid-cols-2">
          <Field
            name="Trim"
            placeholder="GT-R"
            maxLength={80}
            {...bind("trim")}
          />
          <Field
            name="Engine"
            placeholder="RB26"
            maxLength={80}
            {...bind("engine")}
          />
          <Choice
            name="Transmission"
            value={values.transmission}
            options={["Manual", "Automatic"]}
            onChange={set("transmission")}
          />
          <Choice
            name="Drivetrain"
            value={values.drivetrain}
            options={["RWD", "FWD", "AWD", "4WD"]}
            onChange={set("drivetrain")}
          />
          <Field
            name="Preferred maximum mileage (km)"
            placeholder="100,000"
            inputMode="numeric"
            {...bind("maxKm")}
          />
          <Field
            name="Minimum auction grade"
            placeholder="4"
            inputMode="decimal"
            {...bind("minGrade")}
          />
          <Field
            name="Preferred colour"
            placeholder="White"
            maxLength={60}
            {...bind("colour")}
          />
          <label className={`${label} sm:col-span-2`}>
            Notes for review (drafts only)
            <textarea
              rows={3}
              maxLength={500}
              {...bind("notes")}
              className={`${control} resize-y py-3`}
            />
          </label>
        </div>
      </details>

      <p className={`${bodyText} mt-4`}>
        We never go over your maximum budget. Close matches can be up to two
        years outside your range, up to 10% over your preferred mileage, or a
        different colour.
      </p>

      {error && (
        <p role="alert" className="mt-4 text-[13px] font-bold text-amber-400">
          {error}
        </p>
      )}

      <div className="mt-5 flex flex-col gap-3 sm:flex-row">
        <button type="submit" disabled={busy} className={primaryButton}>
          {saving ? "Saving…" : submitLabel}
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={onClose}
          className={secondaryButton}
        >
          Close
        </button>
      </div>
    </form>
  );
}
