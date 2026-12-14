// Shapes returned by /sequencing/population-analysis/* (backend
// population-analysis.types.ts). Kept in one place so the picker, the
// analysis logic and the map agree on them.

/** gps: exact collection point · district / state: drawn at that centre. */
export type PlacePrecision = "gps" | "district" | "state";

export type RunBlockedReason =
  | "variants_cut_off"
  | "variants_not_received"
  | "details_missing"
  | "place_missing";

export interface PopulationRunPlace {
  precision: PlacePrecision | null;
  lat: number | null;
  lng: number | null;
  stateLgd: string | null;
  stateName: string | null;
  districtLgd: string | null;
  districtName: string | null;
  locality: string | null;
  approximate: boolean;
}

export interface PopulationRun {
  jobId: string;
  seqId: string;
  label: string;
  source: "lab" | "ncbi" | "manual";
  sampleKey: string;
  pipelineId: string | null;
  pipelineVersion: string | null;
  place: PopulationRunPlace;
  collectionDate: string | null;
  variantCount: number;
  blockedReason: RunBlockedReason | null;
  finishedAt: string | null;
}

export interface PopulationSample extends PopulationRun {
  totalMutations: number;
  uniqueMutations: number;
}

export interface PopulationMutation {
  key: string;
  chrom: string;
  pos: number;
  ref: string;
  alt: string;
  type: string;
  effect: string;
  effects: string[];
  impact: string;
  gene: string;
  protein: string;
  count: number;
  freq: number;
  class: "core" | "shared" | "singleton";
  /** Job ids of the samples that carry it. */
  carriers: string[];
}

export interface PopulationAnalysisResult {
  pipelineId: string | null;
  samples: PopulationSample[];
  mutations: PopulationMutation[];
  impacts: string[];
}
