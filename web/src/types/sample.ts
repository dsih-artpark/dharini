import { Disease, Species, User } from "@/src/types/global";
import { LAB_TEST_RESULT } from "@/src/utils/constant";
import { Team } from "@/src/types/teams";
import { Site } from "@/src/types/site";

export type TestResultType = (typeof LAB_TEST_RESULT)[number];

export type PreprocessingStepType =
  "homogenisation" | "filtration" | "aliquoting" | "pooling";

export type PreprocessingStep = {
  type: PreprocessingStepType;
  method: string;
  customMethod?: string;
  inputVolume: string;
  inputVolumeUnit: string;
  outputVolume: string;
  outputVolumeUnit: string;
  timestamp: string;
  remarks?: string;
  pooledId?: string;
};

export type SampleStatusType =
  | "picked-up"
  | "received"
  | "pre-processed"
  | "virus-isolation"
  | "rejected"
  | "extracted"
  | "tested"
  | "test-report-generated";

export type Sample = {
  id: string;
  sampleCode: string;
  barcode: string;
  collectedAt: string;
  quantity: number;
  unit: string;
  rejectReason?: string;
  receivedAt?: string;
  receivedVolumeValue?: string;
  receivedVolumeUnit?: string;
  receivedStorageTemperature?: string;
  receivedLabStorageDetails?: string;
  referenceBatchId?: string;
  batchReferenceDocument?: string;
  accessionId?: string;
  extractionDateTime?: string;
  extractionSampleUsedValue?: string;
  extractionSampleUsedUnit?: string;
  extractionSampleRemainingValue?: string;
  extractionSampleRemainingUnit?: string;
  extractionComments?: string;
  // Pre-processing fields
  preprocessingSteps?: PreprocessingStep[];
  preprocessingDate?: string;
  preprocessingStorageTemperature?: string;
  preprocessingStorageDetails?: string;
  preprocessingPerformedBy?: User;
  pooledWith?: Sample[];
  pooledSampleIds?: string[];
  isPooledSample?: boolean;
  collectionTime: string;
  collectedBy: User;
  receivedBy?: User;
  extractedBy?: User;
  testedBy?: User;
  reportGeneratedBy?: User;
  rejectedAt: string;
  // Discard: set when the lab stopped the sample between Pre-processing and
  // Testing. sampleStatus stays at the last step the sample completed.
  discardReason?: string | null;
  discardComment?: string | null;
  discardedAt?: string | null;
  discardedBy?: User | null;
  testedAt: string;
  reportGeneratedAt: string;
  updatedAt: string;
  photos: string[];
  comment: string;
  replicates: string;
  sampleStatus?: SampleStatusType;
  species?: Species;
  site: Partial<Site>;
  visit: {
    id: string;
    round?: number;
    // Everyone who was at the visit, its submitter first.
    visitedBy?: User[];
    collector?: User;
  };
  project: {
    id: string;
    name: string;
  };
  sampleType: {
    id: string;
    name: string;
  };
  diseases: Disease[];
  labTests: LabTest[];
  hasAI?: boolean;
  team: Team;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  details?: any;
};

export type SampleTypeStatus = "active" | "inactive" | "deleted";

export type SampleType = {
  id: string;
  name: string;
  emojiIcon?: string | null;
  abbreviation?: string | null;
  diseaseShortNames?: string[] | null;
  status?: SampleTypeStatus;
  // Every sample type belongs to exactly one project.
  projectId?: string;
  surveillanceType?: {
    id: string;
    name: string;
  };
};

export type LabTest = {
  id: string;
  sample?: Sample;
  disease?: Disease | string;
  ctValue?: string;
  variant?: string;
  viralLoad?: string;
  kitOrProtocol?: string;
  labComment?: string;
  resultDate?: string;
  resultComment?: string;
  testResultReport?: string;
  testedBy: User;
  testedAt?: string;
  testResult?: TestResultType;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  details?: any;
};

export type SampleStatistics = {
  totalPending: number;
  totalCollected: number;
  totalReceived: number;
  totalPreprocessed: number;
  totalRejected: number;
  totalExtracted: number;
  totalCompleted: number;
};

export type DiscardStage =
  "pre-processing" | "virus-isolation" | "extraction" | "testing";

export type DiscardedSampleCounts = Record<DiscardStage | "all", number>;

// One entry in a sample's activity log (from its audit rows).
export type SampleActivity = {
  id: string;
  event: string | null;
  createdAt: string;
  user: Pick<User, "id" | "firstName" | "lastName"> | null;
  // Status saved with the entry (for status changes, the new status)
  status: string | null;
  details: {
    receivedVolumeValue: string | null;
    receivedVolumeUnit: string | null;
    rejectReason: string | null;
    preprocessingMethods: string[];
    extractionSampleUsedValue: string | null;
    extractionSampleUsedUnit: string | null;
    extractionSampleRemainingValue: string | null;
    extractionSampleRemainingUnit: string | null;
    discardReason: string | null;
    discardComment: string | null;
  };
};

export type Kit = {
  id: string;
  name: string;
};

export type SubtypeKitDetail = {
  kitName?: string;
  targets?: {
    name: string;
    ctValue: string;
    result: string;
  }[];
};

export type LabSample = {
  labTestId: string; // sample.id
  barcode: string; // sample.barcode or sampleCode
  sampleCode: string | null; // sample.sampleCode
  siteName: string; // sample.site.name
  collectedAt: string | null; // sample.collectedAt or collectionTime
  diseaseName: string; // diseases[].name joined
  // Where the sample's site is; null when the site has no such detail.
  stateName?: string | null;
  districtName?: string | null;
  stateId?: string | null;
  districtId?: string | null;
  latitude?: number | null;
  longitude?: number | null;
};

/** An ID that belongs to a sample of the project it was checked against. */
export type LabSampleMatch = {
  sampleId: string; // the ID as it was asked for
  barcode: string;
  sample: LabSample | null; // null when it has no test report
};

/**
 * ApiResponse - Standard API response wrapper
 */
export type ApiResponse<T = unknown> = {
  success: boolean;
  message?: string;
  data?: T;
  statusCode?: number;
  timestamp?: string;
  error?: string;
};
