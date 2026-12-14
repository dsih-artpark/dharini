/**
 * Builds the samples × mutations comparison for the population analysis tab
 * from the variant rows Dharini already stores per run (pipeline_variants).
 * The same steps as the lsdv-snp-explorer's build_matrix.py, done on request
 * instead of offline:
 *
 *  - a mutation is one change at one position, keyed CHROM:POS:REF>ALT, so
 *    the same change in two runs is the same mutation;
 *  - its annotation (effect, impact, gene, protein) is taken from the first
 *    run that has it — the same pipeline gives the same annotation;
 *  - `carriers` lists the runs that have it (the matrix in compact form);
 *  - class: in every selected run → core, in one → singleton, else shared.
 *
 * "Not in a run" means the run's VCF does not list it, not that the run was
 * confirmed to match the reference there (low-coverage regions look the
 * same). Kept pure so it can be unit tested without a database.
 */

export interface ComparisonVariantRow {
  jobId: string;
  chrom: string | null;
  pos: number | null;
  ref: string | null;
  alt: string | null;
  effect: string | null;
  impact: string | null;
  gene: string | null;
  hgvsP: string | null;
}

export type MutationClass = 'core' | 'shared' | 'singleton';

export interface ComparisonMutation {
  key: string;
  chrom: string;
  pos: number;
  ref: string;
  alt: string;
  type: string;
  /** snpEff's full effect, e.g. 'frameshift_variant&stop_gained'. */
  effect: string;
  /** The effect split into its parts. */
  effects: string[];
  impact: string;
  gene: string;
  protein: string;
  count: number;
  freq: number;
  class: MutationClass;
  /** Job ids of the runs that carry it. */
  carriers: string[];
}

export interface ComparisonResult {
  mutations: ComparisonMutation[];
  /** Per job id: how many mutations the run has, and how many only it has. */
  perRun: Record<string, { total: number; unique: number }>;
  /** Impacts found, most severe first (snpEff's scale), then any others. */
  impacts: string[];
}

// snpEff's own severity scale; any other value found is listed after these.
const IMPACT_ORDER = ['HIGH', 'MODERATE', 'LOW', 'MODIFIER'];

/**
 * Variant type from the change itself (the stored rows carry no TYPE):
 * same as the web VCF parser's fallback, so both name a change the same way.
 */
export function variantType(ref: string, alt: string): string {
  if (ref.length === 1 && alt.length === 1) return 'snp';
  if (ref.length > alt.length) return 'del';
  if (ref.length < alt.length) return 'ins';
  if (ref.length > 1) return 'mnp';
  return 'complex';
}

function classify(count: number, runs: number): MutationClass {
  if (count === runs) return 'core';
  if (count === 1) return 'singleton';
  return 'shared';
}

export function buildComparison(
  jobIds: string[],
  rows: ComparisonVariantRow[],
): ComparisonResult {
  const selected = new Set(jobIds);
  const byKey = new Map<string, ComparisonMutation>();
  const carriers = new Map<string, Set<string>>();

  for (const row of rows) {
    if (!selected.has(row.jobId)) continue;
    if (row.pos == null || !row.ref || !row.alt) continue;
    const chrom = row.chrom ?? '';
    const key = `${chrom}:${row.pos}:${row.ref}>${row.alt}`;
    if (!byKey.has(key)) {
      const effect = row.effect ?? '';
      byKey.set(key, {
        key,
        chrom,
        pos: row.pos,
        ref: row.ref,
        alt: row.alt,
        type: variantType(row.ref, row.alt),
        effect,
        effects: effect.split('&').filter(Boolean),
        impact: row.impact ?? '',
        gene: row.gene ?? '',
        protein: row.hgvsP ?? '',
        count: 0,
        freq: 0,
        class: 'singleton',
        carriers: [],
      });
      carriers.set(key, new Set());
    }
    carriers.get(key)!.add(row.jobId);
  }

  const runs = jobIds.length;
  const order = jobIds.filter((id, i) => jobIds.indexOf(id) === i);
  const mutations = [...byKey.values()]
    .map((m) => {
      const has = carriers.get(m.key)!;
      const count = has.size;
      return {
        ...m,
        count,
        freq: runs ? Math.round((count / runs) * 1000) / 1000 : 0,
        class: classify(count, runs),
        carriers: order.filter((id) => has.has(id)),
      };
    })
    .sort(
      (a, b) =>
        a.chrom.localeCompare(b.chrom) ||
        a.pos - b.pos ||
        (a.key < b.key ? -1 : 1),
    );

  const perRun: ComparisonResult['perRun'] = {};
  for (const id of order) perRun[id] = { total: 0, unique: 0 };
  for (const m of mutations) {
    for (const id of m.carriers) {
      perRun[id].total += 1;
      if (m.class === 'singleton') perRun[id].unique += 1;
    }
  }

  const found = new Set(mutations.map((m) => m.impact).filter(Boolean));
  const rank = (impact: string) => {
    const i = IMPACT_ORDER.indexOf(impact);
    return i < 0 ? IMPACT_ORDER.length : i;
  };
  const impacts = [...found].sort(
    (a, b) => rank(a) - rank(b) || a.localeCompare(b),
  );

  return { mutations, perRun, impacts };
}
