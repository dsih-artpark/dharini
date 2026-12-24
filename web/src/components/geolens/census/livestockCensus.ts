import type {
  LivestockCensusDistrict,
  LivestockMeasure,
  LivestockSpecies,
} from "@/src/app/(dashboard)/geolens/types";

/** The species the census layer can shade by, in the picker's order. */
export const LIVESTOCK_SPECIES: { value: LivestockSpecies; label: string }[] = [
  { value: "cattle", label: "Cattle" },
  { value: "buffalo", label: "Buffalo" },
  { value: "sheep", label: "Sheep" },
  { value: "goat", label: "Goat" },
  { value: "pig", label: "Pig" },
];

export const speciesLabel = (species: LivestockSpecies) =>
  LIVESTOCK_SPECIES.find((s) => s.value === species)?.label ?? species;

export const LIVESTOCK_MEASURES: { value: LivestockMeasure; label: string }[] =
  [
    { value: "count", label: "Head count" },
    { value: "density", label: "Density" },
  ];

/**
 * The number a district is shaded by. A species the census doesn't list there
 * counts as none. Density is null for a district without an area. It divides
 * by the area the census counted, never the outline's: many districts have
 * been split since, and their smaller outlines would inflate it.
 */
export function censusValue(
  district: LivestockCensusDistrict,
  species: LivestockSpecies,
  measure: LivestockMeasure,
): number | null {
  const total = district.species[species]?.total ?? 0;
  if (measure === "count") return total;
  return district.areaSqKm ? total / district.areaSqKm : null;
}

// One hue, light blue (few) to deep blue (many). Checked as an ordinal ramp
// against the OSM base map's land colour (#f2efe9): monotone lightness,
// visible step gaps, single hue, light end clears 2:1. It leans away from cyan
// so the lightest districts don't blend into the sea (#aad3df).
const RAMP = ["#7ba7f2", "#4f84ea", "#2b62d8", "#1643b0", "#062583"] as const;

/** Fill for a district without a figure: newer than the census, or (density)
 *  without an area. */
export const CENSUS_NO_DATA_COLOR = "#9ca3af";

export interface CensusBin {
  /** Lowest value in the bin (inclusive). */
  min: number;
  label: string;
  color: string;
}

const compact = new Intl.NumberFormat("en", {
  notation: "compact",
  maximumSignificantDigits: 2,
});

/** 1234 → "1.2K", 4128932 → "4.1M", 0.22 → "0.22": exact for a bin break. */
export const formatCompact = (n: number) => compact.format(n);

/** Animals per sq km, with decimals only where they matter. */
export function formatDensity(n: number): string {
  if (n > 0 && n < 0.01) return "<0.01";
  return n.toLocaleString(undefined, {
    maximumFractionDigits: n >= 100 ? 0 : n >= 1 ? 1 : 2,
  });
}

/** Round to two significant figures, so the legend reads 21K, not 21,384. */
function roundBreak(n: number): number {
  if (n <= 0) return 0;
  return Number(n.toPrecision(2));
}

/**
 * Five colour bins from the districts' head counts or densities, split at
 * quintiles so each colour covers about a fifth of the districts. Both are
 * heavily skewed (a few districts hold millions), and equal-width bins would
 * paint nearly every district the lightest colour. Breaks that round to the same
 * number are merged, so a sparse species may get fewer bins. Lowest first.
 * The Outbreak layer bins its states the same way, over its own ramp.
 */
export function computeCensusBins(
  values: number[],
  ramp: readonly string[] = RAMP,
): CensusBin[] {
  const sorted = values.filter((n) => Number.isFinite(n)).sort((a, b) => a - b);
  if (!sorted.length) return [];

  const breaks: number[] = [];
  for (const q of [0.2, 0.4, 0.6, 0.8]) {
    const b = roundBreak(sorted[Math.floor(q * (sorted.length - 1))]);
    if (b > 0 && b > (breaks[breaks.length - 1] ?? 0)) breaks.push(b);
  }

  const mins = [0, ...breaks];
  // Spread the bins over the whole ramp when there are fewer than five
  const colorAt = (i: number) =>
    ramp[
      mins.length === 1
        ? ramp.length - 1
        : Math.round((i * (ramp.length - 1)) / (mins.length - 1))
    ];

  return mins.map((min, i) => {
    const next = mins[i + 1];
    const label =
      next === undefined
        ? `${formatCompact(min)}+`
        : i === 0
          ? `Under ${formatCompact(next)}`
          : `${formatCompact(min)}–${formatCompact(next)}`;
    return { min, label, color: colorAt(i) };
  });
}

/** The colour of the bin a value falls in. */
export function censusColor(value: number, bins: CensusBin[]): string {
  for (let i = bins.length - 1; i >= 0; i--)
    if (value >= bins[i].min) return bins[i].color;
  return CENSUS_NO_DATA_COLOR;
}
