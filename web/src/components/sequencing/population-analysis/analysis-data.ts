// Filters, options and counts for the population analysis, ported from the
// lsdv-snp-explorer's snp-data.ts. The data now comes from one Run (the
// selected VCFs) instead of a fixed JSON file, so every helper takes it as
// an argument. Every option comes from the data: a new impact or gene shows
// up in its dropdown with no code change.
import type {
  PopulationAnalysisResult,
  PopulationMutation,
  PopulationSample,
} from "./types";

export type Field = "impact" | "gene";
export type Filters = Record<Field, string>;
export const FIELDS: Field[] = ["impact", "gene"];

/** Dropdown value meaning "no filter" (for any field). */
export const ANY = "__any__";
/** Mutation dropdown value meaning "all mutations of the current filters". */
export const ALL_MUTATIONS = "__all__";
export const NO_FILTERS: Filters = { impact: ANY, gene: ANY };

type Data = Pick<PopulationAnalysisResult, "mutations" | "impacts">;

function passes(m: PopulationMutation, f: Filters, skip?: Field) {
  return FIELDS.every(
    (field) => field === skip || f[field] === ANY || m[field] === f[field],
  );
}

/** Mutations of the selection, most common first. */
export function mutationsFor(data: Data, f: Filters): PopulationMutation[] {
  return data.mutations
    .filter((m) => passes(m, f))
    .sort((a, b) => b.count - a.count || a.pos - b.pos);
}

/**
 * Options for one dropdown given the other active filter: only values that
 * still have mutations, each with its count. Impacts by severity (as the
 * backend orders them), genes by name with numbers in order (LSDV001 …).
 */
export function optionsFor(data: Data, field: Field, f: Filters) {
  const counts = new Map<string, number>();
  for (const m of data.mutations) {
    if (!passes(m, f, field)) continue;
    const v = m[field];
    if (v) counts.set(v, (counts.get(v) ?? 0) + 1);
  }
  const rank = (v: string) => {
    if (field === "gene") return 0;
    const i = data.impacts.indexOf(v);
    return i < 0 ? Infinity : i;
  };
  return [...counts]
    .map(([value, count]) => ({ value, count }))
    .sort(
      (a, b) =>
        rank(a.value) - rank(b.value) ||
        a.value.localeCompare(b.value, undefined, { numeric: true }),
    );
}

/**
 * After one filter changes, any other filter left with no mutations goes
 * back to "All", so the selection never ends up empty because of an old
 * choice.
 */
export function changeFilter(
  data: Data,
  f: Filters,
  field: Field,
  value: string,
): Filters {
  const next = { ...f, [field]: value };
  let changed = true;
  while (changed) {
    changed = false;
    for (const other of FIELDS) {
      if (other === field || next[other] === ANY) continue;
      if (!optionsFor(data, other, next).some((o) => o.value === next[other])) {
        next[other] = ANY;
        changed = true;
      }
    }
  }
  return next;
}

/** For "All …" mode: how many of the selected mutations each sample carries. */
export function selectionCounts(data: Data, f: Filters) {
  const counts = new Map<string, number>();
  for (const m of mutationsFor(data, f))
    for (const id of m.carriers) counts.set(id, (counts.get(id) ?? 0) + 1);
  return counts;
}

/**
 * The default mutation: the most common one that varies between samples.
 * Mutations found in every sample are never picked first, since they light
 * up every place.
 */
export function firstMutationKey(list: PopulationMutation[]) {
  return (
    (list.find((m) => m.class !== "core") ?? list[0])?.key ?? ALL_MUTATIONS
  );
}

/** "HIGH-impact mutations in LSDV026" */
export function describeFilters(f: Filters) {
  const impact = f.impact !== ANY ? `${f.impact}-impact ` : "";
  return `${impact}mutations${f.gene !== ANY ? ` in ${f.gene}` : ""}`;
}

export const mutationLabel = (m: PopulationMutation) =>
  `${m.pos} ${m.ref}→${m.alt}`;

const TYPE_NAMES: Record<string, string> = {
  snp: "SNP",
  mnp: "MNP",
  ins: "Insertion",
  del: "Deletion",
  complex: "Complex",
};
const capital = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

/** missense_variant → Missense */
export function prettyEffect(effect: string) {
  return capital(effect.replace(/_variant$/, "").replaceAll("_", " "));
}

/** del → Deletion; an unknown type is still shown. */
export function typeName(type: string) {
  return TYPE_NAMES[type] ?? capital(type);
}

// ---- Colours -------------------------------------------------------------
// One colour per state, the identity carried also by the state name in the
// district panel and labels. A map shows every pair of colours side by side,
// and only three categorical hues stay apart for colour-blind readers then
// (validated: worst CVD ΔE 12.6, normal-vision 23.0), so the three states
// with the most samples get a colour and any others share a neutral one.
// Assigned once per Run, so changing a filter never repaints a state.
export const STATE_COLORS = ["#257de0", "#f47230", "#00b894"];
export const OTHER_STATE_COLOR = "#8a9099";

export function stateColorMap(samples: PopulationSample[]) {
  const counts = new Map<string, number>();
  for (const s of samples) {
    const state = s.place.stateName ?? "";
    if (state) counts.set(state, (counts.get(state) ?? 0) + 1);
  }
  const ordered = [...counts].sort(
    (a, b) => b[1] - a[1] || a[0].localeCompare(b[0]),
  );
  return new Map(
    ordered.map(([state], i) => [state, STATE_COLORS[i] ?? OTHER_STATE_COLOR]),
  );
}
