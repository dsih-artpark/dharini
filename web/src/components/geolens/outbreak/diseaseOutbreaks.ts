import type {
  DiseaseOutbreakState,
  DiseaseOutbreakYear,
  OutbreakCategory,
  OutbreakDisease,
  OutbreakFigures,
  OutbreakMetric,
} from "@/src/app/(dashboard)/geolens/types";
import { computeCensusBins, type CensusBin } from "../census/livestockCensus";

/** The Outbreak layer's tabs, in order. */
export const OUTBREAK_DISEASES: {
  value: OutbreakDisease;
  label: string;
  title: string;
}[] = [
  { value: "AI", label: "AI", title: "Avian influenza" },
  { value: "FMD", label: "FMD", title: "Foot and mouth disease" },
];

export const outbreakDiseaseName = (disease: OutbreakDisease) =>
  OUTBREAK_DISEASES.find((d) => d.value === disease)?.title ?? disease;

/** What the map can be shaded by: the picker's label, and how the legend
 *  names it. Slaughtered is left out: every figure reported is 0. */
export const OUTBREAK_METRICS: {
  value: OutbreakMetric;
  label: string;
  legend: string;
}[] = [
  { value: "cases", label: "Cases", legend: "cases" },
  { value: "deaths", label: "Deaths", legend: "deaths" },
  {
    value: "susceptible",
    label: "Susceptible",
    legend: "susceptible animals",
  },
  {
    value: "killed_and_disposed_of",
    label: "Killed and disposed of",
    legend: "animals killed and disposed of",
  },
  { value: "vaccinated", label: "Vaccinated", legend: "animals vaccinated" },
];

export const outbreakMetric = (metric: OutbreakMetric) =>
  OUTBREAK_METRICS.find((m) => m.value === metric) ?? OUTBREAK_METRICS[0];

export const OUTBREAK_CATEGORIES: { value: OutbreakCategory; label: string }[] =
  [
    { value: "all", label: "All" },
    { value: "domestic", label: "Domestic" },
    { value: "wild", label: "Wild" },
  ];

/** The species picker's "no filter" value. */
export const ALL_SPECIES = "all";

export const WAHIS_URL = "https://wahis.woah.org/#/dashboards/qd-dashboard";

/** "sheep and goats (mixed herd)" → "Sheep and goats". */
export function outbreakSpeciesLabel(species: string): string {
  if (species === ALL_SPECIES) return "All species";
  const name = species.replace(" (mixed herd)", "");
  return name.charAt(0).toUpperCase() + name.slice(1);
}

/**
 * The state outlines the map draws (public/maps/india.geojson), by their own
 * id: the LGD code the figures are keyed by, and the state's current name
 * (the file still has Orissa and Uttaranchal).
 */
export const OUTLINE_STATES: Record<string, { lgd: string; name: string }> = {
  INAN: { lgd: "35", name: "Andaman and Nicobar Islands" },
  INAP: { lgd: "28", name: "Andhra Pradesh" },
  INAR: { lgd: "12", name: "Arunachal Pradesh" },
  INAS: { lgd: "18", name: "Assam" },
  INBR: { lgd: "10", name: "Bihar" },
  INCH: { lgd: "4", name: "Chandigarh" },
  INCT: { lgd: "22", name: "Chhattisgarh" },
  INDH: { lgd: "38", name: "Dadra and Nagar Haveli and Daman and Diu" },
  INDL: { lgd: "7", name: "Delhi" },
  INGA: { lgd: "30", name: "Goa" },
  INGJ: { lgd: "24", name: "Gujarat" },
  INHP: { lgd: "2", name: "Himachal Pradesh" },
  INHR: { lgd: "6", name: "Haryana" },
  INJH: { lgd: "20", name: "Jharkhand" },
  INJK: { lgd: "1", name: "Jammu and Kashmir" },
  INKA: { lgd: "29", name: "Karnataka" },
  INKL: { lgd: "32", name: "Kerala" },
  INLA: { lgd: "37", name: "Ladakh" },
  INLD: { lgd: "31", name: "Lakshadweep" },
  INMH: { lgd: "27", name: "Maharashtra" },
  INML: { lgd: "17", name: "Meghalaya" },
  INMN: { lgd: "14", name: "Manipur" },
  INMP: { lgd: "23", name: "Madhya Pradesh" },
  INMZ: { lgd: "15", name: "Mizoram" },
  INNL: { lgd: "13", name: "Nagaland" },
  INOR: { lgd: "21", name: "Odisha" },
  INPB: { lgd: "3", name: "Punjab" },
  INPY: { lgd: "34", name: "Puducherry" },
  INRJ: { lgd: "8", name: "Rajasthan" },
  INSK: { lgd: "11", name: "Sikkim" },
  INTG: { lgd: "36", name: "Telangana" },
  INTN: { lgd: "33", name: "Tamil Nadu" },
  INTR: { lgd: "16", name: "Tripura" },
  INUP: { lgd: "9", name: "Uttar Pradesh" },
  INUT: { lgd: "5", name: "Uttarakhand" },
  INWB: { lgd: "19", name: "West Bengal" },
};

/** What the layer is showing: the disease tab, its three filters and the
 *  year picked on the map. */
export interface OutbreakSelection {
  disease: OutbreakDisease;
  metric: OutbreakMetric;
  category: OutbreakCategory;
  /** A species as the data names it, or ALL_SPECIES. */
  species: string;
  /** Null adds up every year. */
  year: number | null;
}

/** Where a disease's tab starts. */
export const defaultOutbreakSelection = (
  disease: OutbreakDisease,
): OutbreakSelection => ({
  disease,
  metric: "cases",
  category: "all",
  species: ALL_SPECIES,
  year: null,
});

/** Adds each state's years up, for the all-years view. */
export function combineOutbreakYears(
  rows: DiseaseOutbreakYear[],
): DiseaseOutbreakState[] {
  const byState = new Map<string, DiseaseOutbreakState>();
  for (const row of rows) {
    const key = `${row.disease}|${row.lgdStateCode}`;
    let state = byState.get(key);
    if (!state) {
      state = {
        disease: row.disease,
        lgdStateCode: row.lgdStateCode,
        firstYear: row.year,
        lastYear: row.year,
        outbreaks: null,
        species: [],
      };
      byState.set(key, state);
    }
    state.firstYear = Math.min(state.firstYear, row.year);
    state.lastYear = Math.max(state.lastYear, row.year);
    if (row.outbreaks !== null)
      state.outbreaks = (state.outbreaks ?? 0) + row.outbreaks;
    for (const s of row.species) {
      let entry = state.species.find(
        (e) => e.animalCategory === s.animalCategory && e.species === s.species,
      );
      if (!entry) {
        entry = { ...s, figures: {} };
        state.species.push(entry);
      }
      for (const [name, value] of Object.entries(s.figures)) {
        const metric = name as OutbreakMetric;
        entry.figures[metric] = (entry.figures[metric] ?? 0) + value;
      }
    }
  }
  return Array.from(byState.values());
}

const inCategory = (state: OutbreakFigures, category: OutbreakCategory) =>
  state.species.filter(
    (s) => category === "all" || s.animalCategory === category,
  );

/** A state's figure for one metric in the picked category and species; null
 *  when none was reported (not the same as 0). */
export function outbreakFigure(
  state: OutbreakFigures,
  {
    metric,
    category,
    species,
  }: Pick<OutbreakSelection, "metric" | "category" | "species">,
): number | null {
  const reported = outbreakBySpecies(state, { metric, category }).filter(
    (s) => species === ALL_SPECIES || s.species === species,
  );
  return reported.length ? reported.reduce((sum, s) => sum + s.value, 0) : null;
}

/** The state's figure per species for a metric and category, most first. */
export const outbreakBySpecies = (
  state: OutbreakFigures,
  { metric, category }: Pick<OutbreakSelection, "metric" | "category">,
) =>
  inCategory(state, category)
    .flatMap((s) => {
      const value = s.figures[metric];
      return value === undefined ? [] : [{ species: s.species, value }];
    })
    .sort((a, b) => b.value - a.value);

/** The species with figures for a metric and category, across all states,
 *  most first. */
export function outbreakSpeciesOptions(
  states: OutbreakFigures[],
  {
    disease,
    metric,
    category,
  }: Pick<OutbreakSelection, "disease" | "metric" | "category">,
): string[] {
  const totals = new Map<string, number>();
  for (const state of states) {
    if (state.disease !== disease) continue;
    for (const s of outbreakBySpecies(state, { metric, category }))
      totals.set(s.species, (totals.get(s.species) ?? 0) + s.value);
  }
  return Array.from(totals.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([species]) => species);
}

/** The metrics worth picking for a disease: those with a figure above 0. FMD
 *  has none killed, and every AI vaccination figure is 0, for example. */
export const outbreakMetricOptions = (
  states: OutbreakFigures[],
  disease: OutbreakDisease,
) =>
  OUTBREAK_METRICS.filter(
    ({ value: metric }) =>
      metric === "cases" ||
      states.some(
        (s) =>
          s.disease === disease &&
          s.species.some(({ figures }) => (figures[metric] ?? 0) > 0),
      ),
  );

export type OutbreakMetricOptions = ReturnType<typeof outbreakMetricOptions>;

/** The categories a metric has figures for; wild animals aren't vaccinated,
 *  for example. */
export const outbreakCategoryOptions = (
  states: OutbreakFigures[],
  { disease, metric }: Pick<OutbreakSelection, "disease" | "metric">,
) =>
  OUTBREAK_CATEGORIES.filter(
    ({ value: category }) =>
      category === "all" ||
      outbreakSpeciesOptions(states, { disease, metric, category }).length > 0,
  );

/** The selection with a category or species its metric has no figures for put
 *  back to all, so a filter never empties the map. */
export function keepReportedFilters(
  states: OutbreakFigures[],
  selection: OutbreakSelection,
): OutbreakSelection {
  const category = outbreakCategoryOptions(states, selection).some(
    (c) => c.value === selection.category,
  )
    ? selection.category
    : "all";
  const species = outbreakSpeciesOptions(states, {
    ...selection,
    category,
  }).includes(selection.species)
    ? selection.species
    : ALL_SPECIES;
  return { ...selection, category, species };
}

/** The selection's figure over all states given, null when none reported it,
 *  and how many of them it is from. */
export function outbreakTotal(
  states: OutbreakFigures[],
  selection: OutbreakSelection,
) {
  const reported = states
    .filter((s) => s.disease === selection.disease)
    .map((s) => outbreakFigure(s, selection))
    .filter((v) => v !== null);
  return {
    total: reported.length ? reported.reduce((a, b) => a + b, 0) : null,
    states: reported.filter((v) => v > 0).length,
  };
}

export interface OutbreakYear {
  year: number;
  total: number | null;
  states: number;
}

/** Every year from a disease's first to its last, with the selection's
 *  total: the steps of the map's year bar. */
export function outbreakYears(
  rows: DiseaseOutbreakYear[],
  selection: OutbreakSelection,
): OutbreakYear[] {
  const ofDisease = rows.filter((r) => r.disease === selection.disease);
  if (!ofDisease.length) return [];
  const first = Math.min(...ofDisease.map((r) => r.year));
  const last = Math.max(...ofDisease.map((r) => r.year));
  return Array.from({ length: last - first + 1 }, (_, i) => {
    const year = first + i;
    const ofYear = ofDisease.filter((r) => r.year === year);
    return {
      year,
      ...outbreakTotal(ofYear, selection),
    };
  });
}

/** What the map is showing: the picked year, or "2005–2025" for all. */
export function outbreakPeriod(
  years: OutbreakYear[],
  year: number | null,
): string {
  if (!years.length) return "";
  if (year !== null) return String(year);
  const first = years[0].year;
  const last = years[years.length - 1].year;
  return first === last ? String(first) : `${first}–${last}`;
}

/** "FMD cases, wild, nilgai"; a unit (" per state") goes after the metric. */
export const outbreakTitle = (
  { disease, metric, category, species }: OutbreakSelection,
  unit = "",
) =>
  [
    `${disease} ${outbreakMetric(metric).legend}${unit}`,
    category === "all" ? "" : category,
    species === ALL_SPECIES ? "" : outbreakSpeciesLabel(species).toLowerCase(),
  ]
    .filter(Boolean)
    .join(", ");

// One hue, light red (few) to deep red (many), checked the same way as the
// census layer's blue ramp (see livestockCensus.ts).
const RAMP = ["#ff8080", "#f9484a", "#dc1a26", "#ab0719", "#74000f"];

/**
 * Colour bins for the selection, split like the census layer's. Given every
 * state's every year, they are one scale for all single years, so a colour
 * means the same number whichever year is shown.
 */
export function computeOutbreakBins(
  states: OutbreakFigures[],
  selection: OutbreakSelection,
): CensusBin[] {
  const values = states
    .filter((s) => s.disease === selection.disease)
    .map((s) => outbreakFigure(s, selection))
    .filter((v) => v !== null);
  // Reported, but 0 everywhere: the lightest red, not the only bin's darkest
  if (values.length && values.every((v) => v === 0))
    return [{ min: 0, label: "0", color: RAMP[0] }];
  return computeCensusBins(values, RAMP);
}
