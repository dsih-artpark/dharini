import type { ComparisonMutation } from './comparison.util';

/**
 * How exactly a sample is placed on the map:
 *  - gps: the lab sample's own collection point (or its site's)
 *  - district: drawn at the district's centre
 *  - state: drawn at the state's centre (district not known)
 */
export type PlacePrecision = 'gps' | 'district' | 'state';

/** Why a run cannot be picked for a population analysis. */
export type RunBlockedReason =
  /** The pipeline cut the run's variant list short. */
  | 'variants_cut_off'
  /** The run finished but no variant list reached Dharini. */
  | 'variants_not_received'
  /** A "New sample" upload: no place or date is collected for these yet. */
  | 'details_missing'
  /** No state could be found for the sample. */
  | 'place_missing';

export interface PopulationRunPlace {
  precision: PlacePrecision | null;
  lat: number | null;
  lng: number | null;
  stateLgd: string | null;
  stateName: string | null;
  districtLgd: string | null;
  districtName: string | null;
  /** Village, site or other place text that names no state or district. */
  locality: string | null;
  /** The NCBI place was matched after correcting a spelling. */
  approximate: boolean;
}

/** One finished run that can be (or, with a reason, cannot be) compared. */
export interface PopulationRun {
  jobId: string;
  seqId: string;
  /** What the user knows the sample by: NCBI accession or sample barcode. */
  label: string;
  source: 'lab' | 'ncbi' | 'manual';
  /** Same value for two runs of the same sample, so it is never counted twice. */
  sampleKey: string;
  pipelineId: string | null;
  pipelineVersion: string | null;
  place: PopulationRunPlace;
  /** YYYY-MM-DD, or null when only a partial date (or none) is known. */
  collectionDate: string | null;
  variantCount: number;
  blockedReason: RunBlockedReason | null;
  finishedAt: string | null;
}

export interface PopulationSample extends PopulationRun {
  totalMutations: number;
  uniqueMutations: number;
}

export interface PopulationAnalysisResult {
  pipelineId: string | null;
  samples: PopulationSample[];
  mutations: ComparisonMutation[];
  /** Impacts found, most severe first. */
  impacts: string[];
}
