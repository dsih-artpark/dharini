/**
 * The samples in a sequencing submission, and the rules a batch of them has
 * to meet before its runs can start. Pure: no React, no API calls.
 */
import type {
  ExistingRun,
  RunSample,
} from "@/src/app/(dashboard)/sequencing/sequencing-processing-types";
import type { LabSample, LabSampleMatch } from "@/src/types/sample";
import { usableHeaderId } from "./fasta-file-scan";
import { withoutIlluminaEnding } from "./fastq-pair-check";
import { normalizeExtensions } from "./submission-file-picker";

/** A platform (lab) sample as the upload modal shows it. */
export type LabSampleOption = {
  labTestId: string;
  id: string;
  sampleCode: string | null;
  siteName: string;
  diseaseName: string;
  collectionDate: string;
  stateName: string | null;
  districtName: string | null;
  /** Region ids, to prefill the place lists when the user edits it. */
  stateId: string | null;
  districtId: string | null;
  latitude: number | null;
  longitude: number | null;
};

/** What NCBI knows about an accession. Place and date are often missing. */
export type NcbiRecord = {
  accession: string;
  title: string;
  organism: string;
  length: number;
  /** As NCBI writes it, e.g. "India: Padhegaon, Ahmednagar". */
  geoLocName?: string | null;
  /** YYYY-MM-DD; day 01 when NCBI gives only month and year. */
  collectionDate?: string | null;
};

/** Typed by the user for a sample that isn't on the platform. */
export type NewSampleDetails = {
  stateId: string;
  districtId: string;
  collectionDate: string;
  latitude: string;
  longitude: string;
};

/** A question the pipeline asks about a new sample, as this form asks it. */
export type SampleDetailField = {
  name: keyof NewSampleDetails;
  label: string;
  required: boolean;
};

/** The pipeline's sample_metadata keys this form has a control for. */
const DETAIL_NAME_BY_KEY: Record<string, keyof NewSampleDetails> = {
  state: "stateId",
  district: "districtId",
  collection_date: "collectionDate",
  latitude: "latitude",
  longitude: "longitude",
};

/** "Choose a state." or "Enter the collection date.", in the pipeline's own words. */
function requiredMessage({ name, label }: SampleDetailField): string {
  const words = label.charAt(0).toLowerCase() + label.slice(1);
  if (name !== "stateId" && name !== "districtId") return `Enter the ${words}.`;
  return `Choose ${/^[aeiou]/i.test(words) ? "an" : "a"} ${words}.`;
}

/**
 * The fields the pipeline asks for, with its own labels and required flags.
 * A key this form has no control for is left out.
 */
export function sampleDetailFields(pipeline: {
  sampleMetadata: {
    fields: { key: string; label: string; required: boolean }[];
  };
}): SampleDetailField[] {
  const fields: SampleDetailField[] = [];
  for (const { key, label, required } of pipeline.sampleMetadata.fields) {
    const name = DETAIL_NAME_BY_KEY[key];
    if (name && !fields.some((f) => f.name === name))
      fields.push({ name, label, required });
  }
  return fields;
}

/**
 * What a new sample's run saves about it: only fields the pipeline asks for
 * and the user filled in. Coordinates go as a pair, as the form checks them.
 */
export function newSampleDetailsPayload(
  details: NewSampleDetails,
  fields: SampleDetailField[],
): {
  manualStateId?: string;
  manualDistrictId?: string;
  manualLatitude?: number;
  manualLongitude?: number;
  manualCollectionDate?: string;
} {
  const asked = (name: keyof NewSampleDetails) =>
    fields.some((f) => f.name === name) && details[name].trim() !== "";
  const hasPoint = asked("latitude") && asked("longitude");
  return {
    ...(asked("stateId") && { manualStateId: details.stateId }),
    ...(asked("districtId") && { manualDistrictId: details.districtId }),
    ...(hasPoint && {
      manualLatitude: Number(details.latitude),
      manualLongitude: Number(details.longitude),
    }),
    ...(asked("collectionDate") && {
      manualCollectionDate: details.collectionDate,
    }),
  };
}

/** A platform sample's own place and date, as the form holds them. */
export function platformDetails(lab: LabSampleOption): NewSampleDetails {
  return {
    stateId: lab.stateId ?? "",
    districtId: lab.districtId ?? "",
    collectionDate: /^\d{4}-\d{2}-\d{2}$/.test(lab.collectionDate)
      ? lab.collectionDate
      : "",
    latitude: lab.latitude == null ? "" : String(lab.latitude),
    longitude: lab.longitude == null ? "" : String(lab.longitude),
  };
}

const PLACE_FIELDS: (keyof NewSampleDetails)[] = [
  "stateId",
  "districtId",
  "latitude",
  "longitude",
];

const differs = (
  a: NewSampleDetails,
  b: NewSampleDetails,
  name: keyof NewSampleDetails,
) => a[name].trim() !== b[name].trim();

/**
 * What a linked file's card shows: the platform's values, or this run's edits.
 * Edits count only while they differ from the platform's values.
 */
export function linkedDetails(
  sample: UploadedBatchSample,
): { details: NewSampleDetails; edited: boolean } | null {
  const lab = sample.labSample;
  if (!lab) return null;
  const original = platformDetails(lab);
  const edits = sample.linkedEdits;
  if (edits?.labTestId !== lab.labTestId)
    return { details: original, edited: false };
  return {
    details: edits.details,
    edited: [...PLACE_FIELDS, "collectionDate" as const].some((name) =>
      differs(edits.details, original, name),
    ),
  };
}

/**
 * What a linked file's run saves: only the place, the date, or both, where the
 * user changed them. Anything unchanged keeps coming from the platform sample.
 */
export function editedDetailsPayload(
  sample: UploadedBatchSample,
  fields: SampleDetailField[],
): ReturnType<typeof newSampleDetailsPayload> {
  const linked = linkedDetails(sample);
  if (!linked?.edited || !sample.labSample) return {};
  const original = platformDetails(sample.labSample);
  const changed = (name: keyof NewSampleDetails) =>
    differs(linked.details, original, name);
  const { manualCollectionDate, ...place } = newSampleDetailsPayload(
    linked.details,
    fields,
  );
  return {
    ...(PLACE_FIELDS.some(changed) && place),
    ...(changed("collectionDate") && { manualCollectionDate }),
  };
}

/** Where a sample ID came from: the file's first ">" line, or its name. */
export type SampleIdOrigin = "file" | "name";

export type UploadedBatchSample = {
  kind: "upload";
  id: string;
  file: File;
  /** The sample's part of the file name; used to find the platform sample. */
  fileStem: string;
  /** The first word of the file's first ">" line, as written; null if unread. */
  headerId: string | null;
  /** How many sequences the file holds; null if it wasn't counted. */
  sequenceCount: number | null;
  /** The platform sample this file belongs to, or null for a new sample. */
  labSample: LabSampleOption | null;
  /** How `labSample` was found; null when there is none or the user chose it. */
  linkedBy: SampleIdOrigin | null;
  /** The file's ID and its name point to two different platform samples. */
  linkConflict: {
    fromFile: LabSampleOption;
    fromName: LabSampleOption;
  } | null;
  /** True once the user picked the link by hand, so matching leaves it alone. */
  linkChosen: boolean;
  /** Where the server's check of this file's IDs stands. */
  check: "idle" | "checking" | "done" | "failed";
  /** The project whose samples this file was last checked against. */
  matchedProjectId: string | null;
  /** The IDs it was checked by then (see candidatesKey). */
  matchedIds: string;
  /** The platform samples the check found, for the user to choose from. */
  found: LabSampleOption[];
  /** A lab sample one of the IDs belongs to that has no test report. */
  noReportId: string | null;
  /** An ID the user typed, checked instead of the file's own. */
  typedId: string | null;
  /** Used only while `labSample` is null. */
  sampleId: string;
  /** Where `sampleId` came from; "typed" once the user edits it. */
  sampleIdSource: SampleIdOrigin | "typed";
  /** Typed for a new sample; used only while `labSample` is null. */
  details: NewSampleDetails;
  /**
   * A platform sample's place and date as edited for this run only. Kept with
   * the sample they were made on, so linking another sample starts afresh.
   */
  linkedEdits: { labTestId: string; details: NewSampleDetails } | null;
  submitError: string | null;
};

export type NcbiBatchSample = {
  kind: "ncbi";
  id: string;
  record: NcbiRecord;
  submitError: string | null;
};

export type BatchSample = UploadedBatchSample | NcbiBatchSample;

export type BatchSampleErrors = Partial<
  Record<"duplicate" | "link" | "sampleId" | keyof NewSampleDetails, string>
>;

const EMPTY_DETAILS: NewSampleDetails = {
  stateId: "",
  districtId: "",
  collectionDate: "",
  latitude: "",
  longitude: "",
};

export function formatSampleDate(date?: string | null) {
  if (!date) return "N/A";
  const parsedDate = new Date(date);
  if (Number.isNaN(parsedDate.getTime())) return date;
  return parsedDate.toISOString().slice(0, 10);
}

export function mapSampleToLabOption(sample: LabSample): LabSampleOption {
  return {
    labTestId: sample.labTestId,
    id: sample.barcode,
    sampleCode: sample.sampleCode,
    siteName: sample.siteName,
    diseaseName: sample.diseaseName,
    collectionDate: formatSampleDate(sample.collectedAt),
    stateName: sample.stateName ?? null,
    districtName: sample.districtName ?? null,
    stateId: sample.stateId ?? null,
    districtId: sample.districtId ?? null,
    latitude: sample.latitude ?? null,
    longitude: sample.longitude ?? null,
  };
}

/** "FASTA", "FASTQ", or "sequence" when the extensions say neither. */
export function sequenceFileKind(extensions: string[]): string {
  const exts = normalizeExtensions(extensions).map((e) => e.toLowerCase());
  const isFastq = exts.some((e) => /^\.(fastq|fq)(\.|$)/.test(e));
  const isFasta = exts.some((e) => /^\.(fasta|fa|fna|fas)(\.|$)/.test(e));
  if (isFasta && !isFastq) return "FASTA";
  if (isFastq && !isFasta) return "FASTQ";
  return "sequence";
}

/** The accepted extension this file name ends with (longest wins), or null. */
export function matchExtension(
  fileName: string,
  extensions: string[],
): string | null {
  const name = fileName.toLowerCase();
  return (
    normalizeExtensions(extensions)
      .filter((ext) => name.endsWith(ext.toLowerCase()))
      .sort((a, b) => b.length - a.length)[0] ?? null
  );
}

/**
 * The part of a file's name that names the sample. Files that come as an R1
 * and R2 pair also lose the ending Illumina adds.
 */
export function sampleFileStem(
  file: File,
  extension: string,
  isPaired: boolean,
): string {
  const stem = file.name.slice(0, -extension.length).trim();
  return isPaired ? withoutIlluminaEnding(stem) : stem;
}

export function createUploadedSample(
  id: string,
  file: File,
  extension: string,
  scan: { headerId: string | null; sequenceCount: number | null },
  isPaired: boolean,
): UploadedBatchSample {
  const fileStem = sampleFileStem(file, extension, isPaired);
  const fromFile = usableHeaderId(scan.headerId);
  return {
    kind: "upload",
    id,
    file,
    fileStem,
    headerId: scan.headerId,
    sequenceCount: scan.sequenceCount,
    labSample: null,
    linkedBy: null,
    linkConflict: null,
    linkChosen: false,
    check: "idle",
    matchedProjectId: null,
    matchedIds: "",
    found: [],
    noReportId: null,
    typedId: null,
    sampleId: fromFile ?? fileStem,
    sampleIdSource: fromFile ? "file" : "name",
    details: { ...EMPTY_DETAILS },
    linkedEdits: null,
    submitError: null,
  };
}

/** The IDs a file can be matched by, the one inside it first. */
export type SampleIdCandidates = {
  /** Null when the file has no usable ID, or shares it with another file. */
  fromFile: string | null;
  /** The file name, or the ID the user typed instead. */
  fromName: string;
};

export function sampleIdCandidates(
  sample: UploadedBatchSample,
  samples: BatchSample[],
): SampleIdCandidates {
  if (sample.typedId) return { fromFile: null, fromName: sample.typedId };
  const fromFile = usableHeaderId(sample.headerId);
  // The same ID in several files is a reference or tool name, not a sample.
  const isShared =
    !!fromFile &&
    samples.some(
      (s) =>
        s.kind === "upload" &&
        s.id !== sample.id &&
        usableHeaderId(s.headerId)?.toLowerCase() === fromFile.toLowerCase(),
    );
  return { fromFile: isShared ? null : fromFile, fromName: sample.fileStem };
}

/** Changes whenever the IDs a file should be matched by change. */
export function candidatesKey(candidates: SampleIdCandidates): string {
  return `${candidates.fromFile ?? ""}\n${candidates.fromName}`;
}

/** The new-sample ID to suggest while the user hasn't typed one. */
export function suggestedSampleId(candidates: SampleIdCandidates): {
  sampleId: string;
  sampleIdSource: SampleIdOrigin;
} {
  return candidates.fromFile
    ? { sampleId: candidates.fromFile, sampleIdSource: "file" }
    : { sampleId: candidates.fromName, sampleIdSource: "name" };
}

/**
 * The platform sample a file belongs to. The ID inside the file wins over the
 * file name; when they point to two different samples, nothing is guessed.
 */
export function resolveLink(
  candidates: SampleIdCandidates,
  find: (sampleId: string) => LabSampleOption | null,
): Pick<UploadedBatchSample, "labSample" | "linkedBy" | "linkConflict"> {
  const fromFile = candidates.fromFile ? find(candidates.fromFile) : null;
  const fromName = find(candidates.fromName);
  if (fromFile && fromName && fromFile.labTestId !== fromName.labTestId)
    return {
      labSample: null,
      linkedBy: null,
      linkConflict: { fromFile, fromName },
    };
  if (fromFile)
    return { labSample: fromFile, linkedBy: "file", linkConflict: null };
  if (fromName)
    return { labSample: fromName, linkedBy: "name", linkConflict: null };
  return { labSample: null, linkedBy: null, linkConflict: null };
}

/** The longest ID the server checks; nothing longer is a sample's ID. */
const MAX_SAMPLE_ID = 255;

/** The IDs to ask the server about for these files, without repeats. */
export function idsToCheck(candidates: SampleIdCandidates[]): string[] {
  const ids = candidates.flatMap((c) => [c.fromFile, c.fromName]);
  return Array.from(new Set(ids)).filter(
    (id): id is string => !!id && id.length <= MAX_SAMPLE_ID,
  );
}

/** What the server's answer means for one file. */
export function resolveCheck(
  candidates: SampleIdCandidates,
  matches: LabSampleMatch[],
): Pick<
  UploadedBatchSample,
  "labSample" | "linkedBy" | "linkConflict" | "found" | "noReportId"
> {
  const matchOf = (id: string | null) =>
    matches.find((m) => m.sampleId === id) ?? null;
  const own = [matchOf(candidates.fromFile), matchOf(candidates.fromName)];
  const link = resolveLink(candidates, (id) => {
    const sample = matchOf(id)?.sample;
    return sample ? mapSampleToLabOption(sample) : null;
  });
  return {
    ...link,
    found: link.linkConflict
      ? [link.linkConflict.fromFile, link.linkConflict.fromName]
      : link.labSample
        ? [link.labSample]
        : [],
    noReportId: own.find((m) => m && !m.sample)?.barcode ?? null,
  };
}

/** "PP488434.1" and "pp488434" are the same record. */
export function accessionKey(accession: string): string {
  return accession.trim().toUpperCase().split(".")[0];
}

/** IDs separated by new lines or commas, without repeats. */
export function parseAccessions(text: string): string[] {
  const byKey = new Map<string, string>();
  for (const part of text.split(/[\r\n,]+/)) {
    const id = part.trim();
    if (id && !byKey.has(accessionKey(id))) byKey.set(accessionKey(id), id);
  }
  return Array.from(byKey.values());
}

/** The sample ID a run is filed under. */
export function batchSampleLabel(sample: BatchSample): string {
  if (sample.kind === "ncbi") return sample.record.accession;
  return sample.labSample ? sample.labSample.id : sample.sampleId.trim();
}

/** Two cards with the same key are the same sample. */
function batchSampleKey(sample: BatchSample): string {
  if (sample.kind === "ncbi")
    return `ncbi:${accessionKey(sample.record.accession)}`;
  if (sample.labSample) return `lab:${sample.labSample.labTestId}`;
  const id = sample.sampleId.trim().toLowerCase();
  // Two blank IDs aren't duplicates; each already has its own "required" error.
  return id ? `new:${id}` : `blank:${sample.id}`;
}

/**
 * The sample as the server is asked whether it already ran, or null while that
 * can't be told yet: its file is still being checked, or its ID being typed.
 */
export function runSampleOf(sample: BatchSample): RunSample | null {
  if (sample.kind === "ncbi")
    return { sourceType: "ncbi", sampleId: sample.record.accession };
  if (sample.check !== "done" || sample.linkConflict) return null;
  if (sample.labSample)
    return {
      sourceType: "existing",
      sampleId: sample.labSample.id,
      labTestId: sample.labSample.labTestId,
    };
  const sampleId = sample.sampleId.trim();
  const isBeingTyped =
    sample.sampleIdSource === "typed" && sample.typedId !== sampleId;
  return sampleId && sampleId.length <= MAX_SAMPLE_ID && !isBeingTyped
    ? { sourceType: "new", sampleId }
    : null;
}

function existingRunMessage(run: ExistingRun): string {
  return run.status === "completed"
    ? `This sample was already analysed with this pipeline in this project (submitted ${formatSampleDate(run.submittedAt)}), so it can't be run again. Remove it to continue.`
    : "This sample is already queued or running with this pipeline in this project, so it can't be run again. Remove it to continue.";
}

/** Today in the user's own time zone, as YYYY-MM-DD. */
export function todayIsoDate(): string {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

function coordinateError(
  value: string,
  other: string,
  limit: number,
): string | undefined {
  const text = value.trim();
  if (!text) return other.trim() ? "Enter both, or neither." : undefined;
  const num = Number(text);
  if (!Number.isFinite(num) || Math.abs(num) > limit)
    return `Use a number from -${limit} to ${limit}.`;
  return undefined;
}

/** What still has to be fixed on this card before the batch can run. */
export function validateBatchSample(
  sample: BatchSample,
  samples: BatchSample[],
  fields: SampleDetailField[],
  existingRun: ExistingRun | null,
): BatchSampleErrors {
  const errors: BatchSampleErrors = {};

  const key = batchSampleKey(sample);
  if (samples.find((s) => batchSampleKey(s) === key)?.id !== sample.id)
    errors.duplicate = "This sample is already in the batch.";
  else if (existingRun) errors.duplicate = existingRunMessage(existingRun);

  if (sample.kind === "ncbi") return errors;
  if (sample.labSample) {
    // The platform's own values are shown as they are, gaps included; only
    // what the user changed is checked. A value can be overwritten but not
    // cleared, or the run would quietly fall back to the platform's.
    const linked = linkedDetails(sample);
    if (!linked?.edited) return errors;
    const original = platformDetails(sample.labSample);
    for (const field of fields) {
      if (original[field.name].trim() && !linked.details[field.name].trim())
        errors[field.name] = requiredMessage(field);
    }
    checkDetailValues(linked.details, fields, errors);
    return errors;
  }
  if (sample.check === "failed") {
    errors.link = "Couldn't check whether this sample is on the platform.";
    return errors;
  }
  if (sample.linkConflict) {
    errors.link = "Choose the platform sample this file belongs to.";
    return errors;
  }

  const { details } = sample;
  if (!sample.sampleId.trim()) errors.sampleId = "Enter a sample ID.";
  for (const field of fields) {
    if (field.required && !details[field.name].trim())
      errors[field.name] = requiredMessage(field);
  }
  checkDetailValues(details, fields, errors);
  return errors;
}

/** A date not in the future and real coordinates, for the fields the form shows. */
function checkDetailValues(
  details: NewSampleDetails,
  fields: SampleDetailField[],
  errors: BatchSampleErrors,
) {
  const shows = (name: keyof NewSampleDetails) =>
    fields.some((f) => f.name === name);
  if (
    shows("collectionDate") &&
    !errors.collectionDate &&
    details.collectionDate > todayIsoDate()
  )
    errors.collectionDate = "The date can't be in the future.";
  // A coordinate needs its partner only when the form asks for both.
  const asksBoth = shows("latitude") && shows("longitude");
  const latitudeError = coordinateError(
    details.latitude,
    asksBoth ? details.longitude : "",
    90,
  );
  if (shows("latitude") && !errors.latitude && latitudeError)
    errors.latitude = latitudeError;
  const longitudeError = coordinateError(
    details.longitude,
    asksBoth ? details.latitude : "",
    180,
  );
  if (shows("longitude") && !errors.longitude && longitudeError)
    errors.longitude = longitudeError;
}
