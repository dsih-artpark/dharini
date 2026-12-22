"use client";

import { ArrowRight, ChevronRight, FileUp, Globe, Loader2 } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "react-toastify";
import {
  fetchRegions,
  fetchRegionsByRegionId,
} from "@/src/app/(dashboard)/project-onboarding/loader";
import {
  getExistingRunsApi,
  getNcbiPreviewApi,
  matchLabSamplesApi,
  submitSequencingJobApi,
} from "@/src/app/(dashboard)/sequencing/loader";
import type {
  ExistingRun,
  PipelineExtraInput,
  RunSample,
  SequencingPipeline,
  SubmitSequencingJobPayload,
  SubmittedSequenceJob,
} from "@/src/app/(dashboard)/sequencing/sequencing-processing-types";
import type { Region } from "@/src/types/global";
import BatchSampleCard, { type PlaceOptions } from "./batch-sample-card";
import { scanFastaFile, type FastaScan } from "./fasta-file-scan";
import { PAIR_PROBLEMS } from "./fastq-pair-check";
import PairedReadsPicker, { usePairVerdict } from "./paired-reads-picker";
import PipelineParamsForm, {
  buildSubmitParams,
  sectionForParamPaths,
  validateParamValues,
  type ParamValues,
  type SectionExtras,
} from "./pipeline-params-form";
import SubmissionFilePicker, {
  normalizeExtensions,
} from "./submission-file-picker";
import {
  isExtraInputInUse,
  isExtraInputRequired,
} from "./submission-relevance-map";
import {
  accessionKey,
  batchSampleLabel,
  candidatesKey,
  createUploadedSample,
  editedDetailsPayload,
  idsToCheck,
  linkedDetails,
  matchExtension,
  newSampleDetailsPayload,
  parseAccessions,
  resolveCheck,
  runSampleOf,
  sampleDetailFields,
  sampleFileStem,
  sampleIdCandidates,
  sequenceFileKind,
  suggestedSampleId,
  validateBatchSample,
  type BatchSample,
  type UploadedBatchSample,
} from "./submission-samples";
import {
  toFileUploadStatus,
  useBackgroundUploads,
} from "./use-background-uploads";

type BatchSubmissionFormProps = {
  pipeline: SequencingPipeline;
  maxSamples: number;
  /** The project picker, shared with the one-sample flow. */
  projectField: React.ReactNode;
  projectId: string;
  /** False while a project still has to be chosen. */
  hasProject: boolean;
  paramValues: ParamValues;
  onParamValuesChange: (values: ParamValues) => void;
  /** Owned by the modal, which must not close while runs are being started. */
  isSubmitting: boolean;
  onSubmittingChange: (isSubmitting: boolean) => void;
  onRunStarted: (submission: SubmittedSequenceJob) => void;
  onAllStarted: () => void;
  onChangePipeline: () => void;
  onCancel: () => void;
};

type SequenceSource = "upload" | "ncbi";

const FOCUS_RING =
  "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-40";
const SECONDARY_BUTTON = `h-11 px-5 rounded-lg border border-grey-20 bg-white text-grey-90 text-base font-semibold inline-flex items-center justify-center gap-2 hover:bg-grey-10 disabled:opacity-60 disabled:cursor-not-allowed ${FOCUS_RING}`;

const plural = (count: number, noun: string) =>
  `${count} ${noun}${count === 1 ? "" : "s"}`;

const errorMessage = (error: unknown, fallback: string) =>
  error instanceof Error && error.message ? error.message : fallback;

const byName = (a: Region, b: Region) => a.name.localeCompare(b.name);

/**
 * "Reverse reads (R2)" → "reverse reads (R2)" for use mid-sentence, but a
 * leading acronym ("ARTIC primer scheme") is left alone.
 */
function decapitalizeTitle(title: string): string {
  const second = title[1];
  const startsWithAcronym =
    second !== undefined &&
    second === second.toUpperCase() &&
    second !== second.toLowerCase();
  if (startsWithAcronym) return title;
  return title.charAt(0).toLowerCase() + title.slice(1);
}

/** Upload slots: the main file is keyed by the sample's id. */
const sampleExtraSlot = (sampleId: string, inputName: string) =>
  `${sampleId}:${inputName}`;
/** The R2 file, which can be added before there is a sample. */
const PAIR_SLOT = "pair:r2";
const sharedExtraSlot = (inputName: string) => `shared:${inputName}`;

/** States once, and each state's districts the first time it is picked. */
function usePlaceOptions(): PlaceOptions {
  const [states, setStates] = useState<Region[]>([]);
  const [statesFailed, setStatesFailed] = useState(false);
  const [districts, setDistricts] = useState<Record<string, Region[]>>({});
  const [failedStateId, setFailedStateId] = useState<string | null>(null);
  // States whose districts are loaded or on the way; a failed one can retry.
  const requestedRef = useRef(new Set<string>());

  const onRetryStates = useCallback(() => {
    setStatesFailed(false);
    fetchRegions({ type: "state" })
      .then((response) => setStates([...(response.data ?? [])].sort(byName)))
      .catch(() => setStatesFailed(true));
  }, []);

  useEffect(() => onRetryStates(), [onRetryStates]);

  const onLoadDistricts = useCallback((stateId: string) => {
    if (!stateId || requestedRef.current.has(stateId)) return;
    requestedRef.current.add(stateId);
    setFailedStateId(null);
    fetchRegionsByRegionId(stateId)
      .then((response) => {
        const subRegions = response.data?.subRegions ?? [];
        setDistricts((prev) => ({
          ...prev,
          [stateId]: subRegions
            .filter((region) => region.regionType === "district")
            .sort(byName),
        }));
      })
      .catch(() => {
        requestedRef.current.delete(stateId);
        setFailedStateId(stateId);
      });
  }, []);

  return {
    states,
    statesFailed,
    onRetryStates,
    districts,
    failedStateId,
    onLoadDistricts,
  };
}

/** Messages about files or accessions that were not added. */
function ProblemList({ problems }: { problems: string[] }) {
  if (problems.length === 0) return null;
  return (
    <ul role="alert" className="mt-3 flex flex-col gap-1 text-sm text-red-30">
      {problems.map((problem) => (
        <li key={problem} className="break-words">
          {problem}
        </li>
      ))}
    </ul>
  );
}

/**
 * The submission screen for every pipeline. Pipelines that take several
 * samples at once (getMaxBatchSize) list uploaded files and NCBI records
 * together; the others take one uploaded file. Each sample becomes its own
 * run, through the same submit API.
 */
export default function BatchSubmissionForm({
  pipeline,
  maxSamples,
  projectField,
  projectId,
  hasProject,
  paramValues,
  onParamValuesChange,
  isSubmitting,
  onSubmittingChange,
  onRunStarted,
  onAllStarted,
  onChangePipeline,
  onCancel,
}: BatchSubmissionFormProps) {
  const [source, setSource] = useState<SequenceSource>("upload");
  const [samples, setSamples] = useState<BatchSample[]>([]);
  const [uploadProblems, setUploadProblems] = useState<string[]>([]);
  const [isDragging, setIsDragging] = useState(false);
  const [accessionText, setAccessionText] = useState("");
  const [ncbiProblems, setNcbiProblems] = useState<string[]>([]);
  /** "2 of 5" while records are being fetched. */
  const [fetchProgress, setFetchProgress] = useState<string | null>(null);
  const [runProgress, setRunProgress] = useState<string | null>(null);
  // Files are read before they are added, to find the sample ID inside.
  const [isReadingFiles, setIsReadingFiles] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  // Set once the user has tried to run: reveals what each card still needs.
  const [runAttempted, setRunAttempted] = useState(false);

  const {
    uploadSlots,
    startSlotUpload,
    holdSlot,
    removeSlot,
    swapSlots,
    resetUploads,
  } = useBackgroundUploads();
  const places = usePlaceOptions();

  const fileInputRef = useRef<HTMLInputElement>(null);
  const nextIdRef = useRef(1);
  const newSampleId = () => `batch-sample-${nextIdRef.current++}`;
  // The latest list, for loops that wait on the network between changes.
  const samplesRef = useRef(samples);
  samplesRef.current = samples;
  const isMountedRef = useRef(true);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      resetUploads();
    };
  }, [resetUploads]);

  const fileKind = sequenceFileKind(pipeline.acceptedExtensions);
  // What the pipeline asks about a new sample, and which answers it needs.
  const detailFields = sampleDetailFields(pipeline);
  const extensions = normalizeExtensions(pipeline.acceptedExtensions);
  const isSingle = maxSamples === 1;
  // NCBI sends FASTA, so it is offered only to pipelines that take FASTA.
  const allowsNcbi = fileKind === "FASTA";
  const isFetching = fetchProgress !== null;
  const isLocked = isSubmitting || isFetching || isReadingFiles;
  const isFull = samples.length >= maxSamples;

  const updateSample = (id: string, change: (s: BatchSample) => BatchSample) =>
    setSamples((prev) => prev.map((s) => (s.id === id ? change(s) : s)));

  const updateUpload = (id: string, changes: Partial<UploadedBatchSample>) =>
    updateSample(id, (s) =>
      s.kind === "upload" ? { ...s, ...changes, submitError: null } : s,
    );

  // A linked file's card opens on the platform sample's district, so that
  // state's districts are needed before the user picks anything.
  const { onLoadDistricts } = places;
  useEffect(() => {
    for (const sample of samples) {
      if (sample.kind !== "upload") continue;
      const stateId = linkedDetails(sample)?.details.stateId;
      if (stateId) onLoadDistricts(stateId);
    }
  }, [samples, onLoadDistricts]);

  const removeSample = (id: string) => {
    removeSlot(id);
    pipeline.extraInputs.forEach((input) =>
      removeSlot(sampleExtraSlot(id, input.name)),
    );
    setSamples((prev) => prev.filter((s) => s.id !== id));
  };

  // --- Extra files the pipeline asks for -----------------------------------
  // Only those in use with the current settings (see isExtraInputInUse). A
  // file tied to a setting, like the primer scheme, sits next to that setting
  // and serves every sample; any other, like Illumina's reverse reads (R2),
  // belongs to its sample and sits on its card.
  const inUseExtraInputs = pipeline.extraInputs.filter((input) =>
    isExtraInputInUse(input, paramValues),
  );
  const settingSectionOf = (input: PipelineExtraInput) => {
    const whenPaths = Object.keys(input.when ?? {});
    if (whenPaths.length === 0) return null;
    return sectionForParamPaths(
      pipeline.id,
      pipeline.paramsSchema,
      paramValues,
      whenPaths,
    );
  };
  const sharedExtras = inUseExtraInputs.flatMap((input) => {
    const section = settingSectionOf(input);
    return section
      ? [{ input, section, slotKey: sharedExtraSlot(input.name) }]
      : [];
  });
  const sampleExtras = inUseExtraInputs.filter(
    (input) => !settingSectionOf(input),
  );
  // A second FASTQ file that is always needed is the R2 of a pair. With one
  // sample at a time it gets its own box next to the R1 box; in a batch each
  // sample's R2 sits on its card.
  const r2Input =
    fileKind === "FASTQ"
      ? (sampleExtras.find(
          (input) =>
            input.required &&
            Object.keys(input.when ?? {}).length === 0 &&
            sequenceFileKind(input.extensions) === "FASTQ",
        ) ?? null)
      : null;
  const pairInput = isSingle ? r2Input : null;
  const cardExtras = sampleExtras.filter((input) => input !== pairInput);
  const extraSlotsOf = (sample: BatchSample) => [
    ...(sample.kind === "upload"
      ? sampleExtras.map((input) => ({
          input,
          slotKey:
            input === pairInput
              ? PAIR_SLOT
              : sampleExtraSlot(sample.id, input.name),
        }))
      : []),
    ...sharedExtras,
  ];
  const isExtraMissing = (input: PipelineExtraInput, slotKey: string) =>
    isExtraInputRequired(input, paramValues) &&
    uploadSlots[slotKey]?.status !== "done";

  const renderExtraPicker = (
    input: PipelineExtraInput,
    slotKey: string,
    idPrefix: string,
  ) => {
    const required = isExtraInputRequired(input, paramValues);
    const slot = uploadSlots[slotKey];
    return (
      <SubmissionFilePicker
        key={slotKey}
        id={`${idPrefix}-${input.name}`}
        label={input.title}
        description={input.description}
        required={required}
        acceptedExtensions={input.extensions}
        file={slot?.file ?? null}
        onSelect={(file) =>
          file ? startSlotUpload(slotKey, file) : removeSlot(slotKey)
        }
        uploadStatus={toFileUploadStatus(slot)}
        onRetry={slot ? () => startSlotUpload(slotKey, slot.file) : undefined}
        disabled={isSubmitting}
        promptText={`Choose ${decapitalizeTitle(input.title)}`}
        showMissingError={runAttempted && required && !slot}
      />
    );
  };

  const r1Sample =
    pairInput && samples[0]?.kind === "upload" ? samples[0] : null;
  const r2Slot = pairInput ? uploadSlots[PAIR_SLOT] : undefined;
  const pairVerdict = usePairVerdict(
    r1Sample?.file ?? null,
    r2Slot?.file ?? null,
  );
  const pairProblem =
    pairVerdict && pairVerdict !== "checking"
      ? PAIR_PROBLEMS[pairVerdict]
      : undefined;

  // The second file of a pair is uploaded only once the pair has been checked,
  // so a wrong one isn't sent for nothing. Swapped files are both right, and
  // swapping keeps their uploads. A held file goes ahead when its partner is
  // removed, as it is then the first file.
  const r1SampleId = r1Sample?.id;
  const uploadHeldFiles =
    !!pairInput &&
    pairVerdict !== "checking" &&
    (!pairProblem || pairVerdict === "swapped");
  useEffect(() => {
    if (!uploadHeldFiles) return;
    for (const slotId of [r1SampleId, PAIR_SLOT]) {
      const slot = slotId ? uploadSlots[slotId] : undefined;
      if (slotId && slot?.status === "held") startSlotUpload(slotId, slot.file);
    }
  }, [uploadHeldFiles, r1SampleId, uploadSlots, startSlotUpload]);

  const swapPair = () => {
    if (!r1Sample || !r2Slot) return;
    const file = r2Slot.file;
    const extension = matchExtension(file.name, pipeline.acceptedExtensions);
    if (!extension) return;
    swapSlots(r1Sample.id, PAIR_SLOT);
    updateUpload(r1Sample.id, {
      file,
      fileStem: sampleFileStem(file, extension, true),
    });
  };

  const sectionExtras: SectionExtras = {};
  for (const { input, section, slotKey } of sharedExtras) {
    const entry = (sectionExtras[section] ??= {
      content: null,
      hasError: false,
    });
    entry.content = (
      <div className="flex flex-col gap-4">
        {entry.content}
        {renderExtraPicker(input, slotKey, "batch-shared")}
      </div>
    );
    entry.hasError ||= runAttempted && isExtraMissing(input, slotKey);
  }
  const sharedExtraMissing = sharedExtras.find(({ input, slotKey }) =>
    isExtraMissing(input, slotKey),
  );

  // --- Linking files to platform samples -----------------------------------
  // The server is asked, for every file added, whether the ID inside it or its
  // file name is a sample of the chosen project; all new files go in one
  // request. Changing the project checks again; so does a change in the IDs a
  // file is matched by (an ID typed by the user, or another file with the same
  // ID added or removed), unless the user has already picked the link by hand.
  useEffect(() => {
    const changes = new Map<string, Partial<UploadedBatchSample>>();
    const toCheck = new Map<
      string,
      { candidates: ReturnType<typeof sampleIdCandidates>; key: string }
    >();

    for (const sample of samples) {
      if (sample.kind !== "upload") continue;
      const candidates = sampleIdCandidates(sample, samples);
      const key = candidatesKey(candidates);
      const change: Partial<UploadedBatchSample> = {};

      // The suggested new-sample ID follows the file until the user types one.
      if (sample.sampleIdSource !== "typed") {
        const suggestion = suggestedSampleId(candidates);
        if (
          sample.sampleId !== suggestion.sampleId ||
          sample.sampleIdSource !== suggestion.sampleIdSource
        )
          Object.assign(change, suggestion);
      }

      if (
        sample.matchedProjectId !== (projectId || null) ||
        (!sample.linkChosen && sample.matchedIds !== key)
      ) {
        Object.assign(change, {
          check: projectId ? "checking" : "idle",
          matchedProjectId: projectId || null,
          matchedIds: key,
          linkChosen: false,
          labSample: null,
          linkedBy: null,
          linkConflict: null,
          found: [],
          noReportId: null,
        } satisfies Partial<UploadedBatchSample>);
        if (projectId) toCheck.set(sample.id, { candidates, key });
      }

      if (Object.keys(change).length > 0) changes.set(sample.id, change);
    }

    if (changes.size > 0)
      setSamples((prev) =>
        prev.map((s) =>
          s.kind === "upload" && changes.has(s.id)
            ? { ...s, ...changes.get(s.id) }
            : s,
        ),
      );
    if (toCheck.size === 0) return;

    // An answer only counts while the file still waits for that very check.
    const finish = (
      result: (
        candidates: ReturnType<typeof sampleIdCandidates>,
      ) => Partial<UploadedBatchSample>,
    ) =>
      setSamples((prev) =>
        prev.map((s) => {
          const asked = toCheck.get(s.id);
          return s.kind === "upload" &&
            asked &&
            s.check === "checking" &&
            s.matchedProjectId === projectId &&
            s.matchedIds === asked.key
            ? { ...s, ...result(asked.candidates) }
            : s;
        }),
      );
    matchLabSamplesApi(
      projectId,
      idsToCheck(Array.from(toCheck.values(), (c) => c.candidates)),
    ).then(
      (matches) =>
        finish((candidates) => ({
          ...resolveCheck(candidates, matches),
          check: "done",
        })),
      () => finish(() => ({ check: "failed" })),
    );
  }, [samples, projectId]);

  // --- Samples that already ran ---------------------------------------------
  // A sample runs once per project and pipeline, unless its run failed or was
  // cancelled. The server is asked as soon as a card's sample is known. If it
  // can't be asked, nothing is shown: submitting refuses a repeat anyway.
  const [existingRuns, setExistingRuns] = useState<
    Record<string, ExistingRun | "checking" | null>
  >({});
  const runKeyOf = (sample: BatchSample) => {
    const runSample = projectId ? runSampleOf(sample) : null;
    return runSample && JSON.stringify([projectId, runSample]);
  };
  const existingRunOf = (sample: BatchSample) => {
    const key = runKeyOf(sample);
    return key === null ? null : existingRuns[key];
  };
  const blockingRunOf = (sample: BatchSample) => {
    const run = existingRunOf(sample);
    return run && run !== "checking" ? run : null;
  };
  const isCheckingRuns = samples.some((s) => {
    const run = existingRunOf(s);
    return run === undefined || run === "checking";
  });
  useEffect(() => {
    // While runs are being started, a card's own new run would be found.
    if (!projectId || isSubmitting) return;
    const toAsk = new Map<string, RunSample>();
    for (const sample of samples) {
      const runSample = runSampleOf(sample);
      if (!runSample) continue;
      const key = JSON.stringify([projectId, runSample]);
      if (existingRuns[key] === undefined) toAsk.set(key, runSample);
    }
    if (toAsk.size === 0) return;

    const keys = Array.from(toAsk.keys());
    const save = (runs: (ExistingRun | "checking" | null)[]) =>
      setExistingRuns((prev) => ({
        ...prev,
        ...Object.fromEntries(keys.map((key, i) => [key, runs[i] ?? null])),
      }));
    save(keys.map(() => "checking"));
    getExistingRunsApi(projectId, pipeline.id, Array.from(toAsk.values())).then(
      save,
      () => save([]),
    );
  }, [samples, projectId, pipeline.id, existingRuns, isSubmitting]);

  // --- Adding sequences ------------------------------------------------------
  const addFiles = async (files: File[]) => {
    if (isLocked || files.length === 0) return;
    // Dropped files get here even while the Browse button is off.
    if (!hasProject) {
      toast.error("Choose a project first.");
      return;
    }
    const problems: string[] = [];
    const picked: { file: File; extension: string }[] = [];
    const known = samplesRef.current.flatMap((s) =>
      s.kind === "upload" ? [s.file] : [],
    );

    for (const file of files) {
      const extension = matchExtension(file.name, pipeline.acceptedExtensions);
      const isRepeat = [...known, ...picked.map((p) => p.file)].some(
        (f) =>
          f.name === file.name &&
          f.size === file.size &&
          f.lastModified === file.lastModified,
      );
      if (!extension)
        problems.push(
          `${file.name} wasn't added. Only ${extensions.join(", ")} files are accepted.`,
        );
      else if (isRepeat) problems.push(`${file.name} is already in the batch.`);
      else picked.push({ file, extension });
    }

    // Read before adding, so a file that isn't FASTA is never uploaded.
    const unread: FastaScan = { ok: true, headerId: null, sequenceCount: null };
    let scans: FastaScan[] = picked.map(() => unread);
    if (fileKind === "FASTA" && picked.length > 0) {
      setUploadProblems([]);
      setIsReadingFiles(true);
      try {
        scans = await Promise.all(
          picked.map(({ file }) => scanFastaFile(file).catch(() => unread)),
        );
      } finally {
        if (isMountedRef.current) setIsReadingFiles(false);
      }
      if (!isMountedRef.current) return;
    }

    const room = maxSamples - samplesRef.current.length;
    const added: UploadedBatchSample[] = [];
    let overLimit = 0;
    picked.forEach(({ file, extension }, index) => {
      const scan = scans[index];
      if (!scan.ok) problems.push(`${file.name} wasn't added. ${scan.reason}`);
      else if (added.length >= room) overLimit += 1;
      else
        added.push(
          createUploadedSample(newSampleId(), file, extension, scan, !!r2Input),
        );
    });
    if (overLimit > 0)
      problems.push(
        isSingle
          ? `${plural(overLimit, "file")} not added. This pipeline takes one sample at a time.`
          : `${plural(overLimit, "file")} not added. A batch can have up to ${maxSamples} samples.`,
      );

    setUploadProblems(problems);
    if (added.length === 0) return;
    samplesRef.current = [...samplesRef.current, ...added];
    setSamples((prev) => [...prev, ...added]);
    added.forEach((sample) =>
      (r2Slot ? holdSlot : startSlotUpload)(sample.id, sample.file),
    );
  };

  // One at a time: NCBI limits how many requests it takes per second.
  const fetchAccessions = async () => {
    const ids = parseAccessions(accessionText);
    if (ids.length === 0) {
      setNcbiProblems(["Enter at least one accession ID."]);
      return;
    }
    const problems: string[] = [];
    const notAdded: string[] = [];
    let added = 0;
    setNcbiProblems([]);

    for (const [index, id] of ids.entries()) {
      const isInBatch = (accession: string) =>
        samplesRef.current.some(
          (s) =>
            s.kind === "ncbi" &&
            accessionKey(s.record.accession) === accessionKey(accession),
        );
      if (samplesRef.current.length >= maxSamples) {
        const left = ids.slice(index);
        notAdded.push(...left);
        problems.push(
          `${plural(left.length, "accession")} not added. A batch can have up to ${maxSamples} samples.`,
        );
        break;
      }
      // Accession IDs never contain spaces: "PP488434 NC_003027" is two IDs.
      if (/\s/.test(id)) {
        notAdded.push(id);
        problems.push(
          `"${id}" has a space in it. Put each ID on its own line or separate IDs with commas.`,
        );
        continue;
      }
      if (isInBatch(id)) {
        problems.push(`${id} is already in the batch.`);
        continue;
      }
      setFetchProgress(`${index + 1} of ${ids.length}`);
      try {
        const { data } = await getNcbiPreviewApi(id);
        if (!isMountedRef.current) return;
        if (!data) throw new Error("not found in NCBI.");
        const record = { ...data, accession: data.accession || id };
        if (isInBatch(record.accession)) {
          problems.push(`${id} is already in the batch.`);
          continue;
        }
        const sample: BatchSample = {
          kind: "ncbi",
          id: newSampleId(),
          record,
          submitError: null,
        };
        samplesRef.current = [...samplesRef.current, sample];
        setSamples((prev) => [...prev, sample]);
        added += 1;
      } catch (error) {
        if (!isMountedRef.current) return;
        notAdded.push(id);
        problems.push(
          `${id}: ${errorMessage(error, "couldn't be fetched from NCBI.")}`,
        );
      }
    }

    setFetchProgress(null);
    // The new cards can be below the visible part of the window.
    if (added > 0)
      toast.success(`${plural(added, "sequence")} added from NCBI`);
    setNcbiProblems(problems);
    // What is left in the box is exactly what still needs the user.
    setAccessionText(notAdded.join("\n"));
  };

  // --- Running the batch -----------------------------------------------------
  const paramErrors = validateParamValues(
    pipeline.paramsSchema,
    paramValues,
    0,
    "",
    pipeline.id,
  );
  const settingsOpen =
    showSettings ||
    (runAttempted && (paramErrors.length > 0 || !!sharedExtraMissing));
  const isChecking =
    pairVerdict === "checking" ||
    isCheckingRuns ||
    samples.some((s) => s.kind === "upload" && s.check === "checking");
  const isUploading = samples.some(
    (s) =>
      uploadSlots[s.id]?.status === "uploading" ||
      extraSlotsOf(s).some(
        ({ slotKey }) => uploadSlots[slotKey]?.status === "uploading",
      ),
  );

  const toPayload = (
    sample: BatchSample,
    params: Record<string, unknown>,
  ): SubmitSequencingJobPayload => {
    const extraInputKeys: Record<string, string> = {};
    for (const { input, slotKey } of extraSlotsOf(sample)) {
      const slot = uploadSlots[slotKey];
      if (slot?.status === "done" && slot.key)
        extraInputKeys[input.name] = slot.key;
    }
    const shared = {
      projectId: projectId || undefined,
      pipelineId: pipeline.id,
      params: Object.keys(params).length > 0 ? params : undefined,
      extraInputKeys:
        Object.keys(extraInputKeys).length > 0 ? extraInputKeys : undefined,
    };
    if (sample.kind === "ncbi")
      return {
        ...shared,
        sourceType: "ncbi",
        ncbiAccession: sample.record.accession,
        inputKey: null,
      };
    const file = {
      inputKey: uploadSlots[sample.id]?.key ?? null,
      inputFilename: sample.file.name,
    };
    return sample.labSample
      ? {
          ...shared,
          ...file,
          sourceType: "existing",
          labTestId: sample.labSample.labTestId,
          // Only what the user changed for this run; the rest stays the
          // platform sample's.
          ...editedDetailsPayload(sample, detailFields),
        }
      : {
          ...shared,
          ...file,
          sourceType: "new",
          manualSampleBarcode: sample.sampleId.trim(),
          ...newSampleDetailsPayload(sample.details, detailFields),
        };
  };

  const handleRun = async () => {
    if (isLocked || isUploading || isChecking || samples.length === 0) return;
    setRunAttempted(true);

    if (!hasProject) {
      toast.error("Choose a project first.");
      return;
    }
    const r2Missing = !!pairInput && isExtraMissing(pairInput, PAIR_SLOT);
    if (pairInput && (r2Missing || pairProblem)) {
      toast.error(
        pairProblem ??
          `Upload ${decapitalizeTitle(pairInput.title)} before starting the run.`,
      );
      document
        .getElementById("batch-paired-reads")
        ?.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }
    const blocked = samples.find(
      (s) =>
        Object.keys(
          validateBatchSample(s, samples, detailFields, blockingRunOf(s)),
        ).length > 0 ||
        (s.kind === "upload" && uploadSlots[s.id]?.status !== "done") ||
        extraSlotsOf(s).some(
          ({ input, slotKey }) =>
            !sharedExtras.some((e) => e.slotKey === slotKey) &&
            isExtraMissing(input, slotKey),
        ),
    );
    if (blocked) {
      toast.error(
        isSingle
          ? "The sample needs attention before the run can start."
          : "Some samples need attention before the run can start.",
      );
      document
        .getElementById(blocked.id)
        ?.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }
    if (sharedExtraMissing) {
      toast.error(
        `Upload ${decapitalizeTitle(sharedExtraMissing.input.title)} before starting the run.`,
      );
      return;
    }
    if (paramErrors.length > 0) {
      toast.error(paramErrors[0]);
      return;
    }

    onSubmittingChange(true);
    const params = buildSubmitParams(pipeline.paramsSchema, paramValues);
    const total = samples.length;
    let started = 0;
    // Strictly one after another: the backend numbers each run "highest + 1",
    // so two submitted together could be given the same SEQ id.
    for (const [index, sample] of samples.entries()) {
      setRunProgress(`${index + 1} of ${total}`);
      try {
        const payload = toPayload(sample, params);
        const response = await submitSequencingJobApi(payload);
        if (!response.success)
          throw new Error(response.message || "This run couldn't be started.");
        started += 1;
        onRunStarted({
          sampleId: batchSampleLabel(sample),
          sourceType: payload.sourceType,
          fileNames: sample.kind === "upload" ? [sample.file.name] : [],
          pipelineId: pipeline.id,
          pipelineLabel: pipeline.displayName || pipeline.id,
        });
        removeSample(sample.id);
      } catch (error) {
        const submitError = errorMessage(
          error,
          "This run couldn't be started.",
        );
        updateSample(sample.id, (s) => ({ ...s, submitError }));
      }
    }
    setRunProgress(null);
    onSubmittingChange(false);
    // What ran has changed, so whatever is still listed is asked about again.
    setExistingRuns({});

    if (started === total) {
      toast.success(
        isSingle ? "Run started" : `${plural(started, "run")} started`,
      );
      onAllStarted();
    } else {
      toast.error(
        isSingle
          ? "The run couldn't be started. The reason is shown on the sample."
          : `${started} of ${plural(total, "run")} started. The rest are still listed, with the reason on each.`,
      );
    }
  };

  let runLabel = "Run analysis";
  if (runProgress)
    runLabel = isSingle ? "Starting run…" : `Starting ${runProgress}…`;
  else if (isUploading) runLabel = "Uploading files…";
  else if (isChecking) runLabel = "Checking samples…";

  // Files needed whatever the settings are, e.g. Illumina's R2 reads.
  const filesPerSample =
    1 +
    pipeline.extraInputs.filter(
      (input) => input.required && Object.keys(input.when ?? {}).length === 0,
    ).length;

  const sourceCards: {
    source: SequenceSource;
    label: string;
    description: string;
    Icon: typeof FileUp;
  }[] = [
    {
      source: "upload",
      label: `Upload ${fileKind}`,
      description: "For an existing platform sample or a new sample",
      Icon: FileUp,
    },
    {
      source: "ncbi",
      label: "Fetch from NCBI",
      description: "Enter multiple GenBank accession IDs",
      Icon: Globe,
    },
  ];

  return (
    <div className="flex flex-col gap-6">
      <p className="text-sm font-semibold uppercase tracking-wide text-blue-40">
        Step 2 · Add sequences &amp; sample details
      </p>
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-primary-100 bg-primary-50 px-5 py-4">
        <div className="min-w-0">
          <p className="text-base font-semibold text-grey-90">
            {pipeline.displayName || pipeline.id} v{pipeline.version}
          </p>
          <p className="text-sm text-grey-70">
            {isSingle
              ? `${filesPerSample === 1 ? `One ${fileKind} file` : `${filesPerSample} files`} · one sample · one VCF`
              : `1–${maxSamples} ${fileKind} files · one VCF per sample`}
          </p>
        </div>
        <button
          type="button"
          className={SECONDARY_BUTTON}
          onClick={onChangePipeline}
          disabled={isLocked}
        >
          Change pipeline
        </button>
      </div>

      <div>
        {projectField}
        {runAttempted && !hasProject && (
          <p className="mt-1.5 text-xs text-red-30">Choose a project.</p>
        )}
      </div>

      {allowsNcbi && (
        <div>
          <p
            id="batch-source-label"
            className="text-base font-semibold text-grey-90"
          >
            How would you like to add sequences?
          </p>
          <div
            role="group"
            aria-labelledby="batch-source-label"
            className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2"
          >
            {sourceCards.map(({ source: value, label, description, Icon }) => {
              const isActive = value === source;
              return (
                <button
                  key={value}
                  type="button"
                  aria-pressed={isActive}
                  disabled={isLocked}
                  className={`rounded-xl border p-4 text-left transition-colors duration-200 motion-reduce:transition-none disabled:cursor-not-allowed disabled:opacity-60 ${FOCUS_RING} ${
                    isActive
                      ? "border-blue-40 bg-primary-50"
                      : "border-grey-20 bg-white hover:border-blue-40"
                  }`}
                  onClick={() => setSource(value)}
                >
                  <Icon className="h-5 w-5 text-blue-40" aria-hidden="true" />
                  <span className="mt-2 block text-base font-semibold text-grey-90">
                    {label}
                  </span>
                  <span className="block text-sm text-grey-70">
                    {description}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {source === "upload" ? (
        <div>
          {/* One-sample pipelines: once the file is in, its card replaces the drop zone. */}
          {pairInput && (
            <PairedReadsPicker
              id="batch-paired-reads"
              verdict={pairVerdict}
              onSwap={swapPair}
              disabled={isSubmitting}
              r1Box={
                <SubmissionFilePicker
                  id="batch-paired-r1"
                  label="Forward reads (R1)"
                  required
                  acceptedExtensions={pipeline.acceptedExtensions}
                  file={r1Sample?.file ?? null}
                  onSelect={(file) => {
                    if (file) void addFiles([file]);
                    else if (r1Sample) removeSample(r1Sample.id);
                  }}
                  uploadStatus={toFileUploadStatus(
                    r1Sample ? uploadSlots[r1Sample.id] : undefined,
                  )}
                  onRetry={
                    r1Sample
                      ? () => startSlotUpload(r1Sample.id, r1Sample.file)
                      : undefined
                  }
                  disabled={isSubmitting || (!r1Sample && !hasProject)}
                  promptText={
                    hasProject ? "Drop R1 file here" : "Choose a project first"
                  }
                  browseText="Browse R1 file"
                />
              }
              r2Box={
                <SubmissionFilePicker
                  id="batch-paired-r2"
                  label={pairInput.title}
                  required
                  acceptedExtensions={pairInput.extensions}
                  file={r2Slot?.file ?? null}
                  onSelect={(file) =>
                    file
                      ? (r1Sample ? holdSlot : startSlotUpload)(PAIR_SLOT, file)
                      : removeSlot(PAIR_SLOT)
                  }
                  uploadStatus={toFileUploadStatus(r2Slot)}
                  onRetry={
                    r2Slot
                      ? () => startSlotUpload(PAIR_SLOT, r2Slot.file)
                      : undefined
                  }
                  disabled={isSubmitting || (!r2Slot && !hasProject)}
                  promptText={
                    hasProject ? "Drop R2 file here" : "Choose a project first"
                  }
                  browseText="Browse R2 file"
                  showMissingError={runAttempted && !r2Slot}
                />
              }
            />
          )}
          {!pairInput && !(isSingle && isFull) && (
            <div
              className={`flex flex-col items-center rounded-xl border-2 border-dashed px-4 py-7 text-center transition-colors duration-200 motion-reduce:transition-none ${
                isDragging
                  ? "border-blue-40 bg-primary-50"
                  : "border-grey-20 bg-grey-10"
              }`}
              onDragOver={(event) => {
                event.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={(event) => {
                // Moving onto a child of the zone isn't leaving it.
                if (!event.currentTarget.contains(event.relatedTarget as Node))
                  setIsDragging(false);
              }}
              onDrop={(event) => {
                event.preventDefault();
                setIsDragging(false);
                void addFiles(Array.from(event.dataTransfer.files));
              }}
            >
              <FileUp className="h-8 w-8 text-blue-40" aria-hidden="true" />
              <p className="mt-2 text-base text-grey-90">
                {!hasProject
                  ? "Choose a project first"
                  : isSingle
                    ? `Drop one ${fileKind} file here`
                    : `Drop 1–${maxSamples} ${fileKind} files here`}
              </p>
              <input
                ref={fileInputRef}
                type="file"
                multiple={!isSingle}
                aria-label={`${fileKind} ${isSingle ? "file" : "files"}`}
                accept={extensions.join(",") || undefined}
                className="hidden"
                onChange={(event) => {
                  const files = Array.from(event.target.files ?? []);
                  event.target.value = ""; // so the same file can be picked again after it's removed
                  void addFiles(files);
                }}
              />
              <button
                type="button"
                className={`${SECONDARY_BUTTON} mt-3`}
                onClick={() => fileInputRef.current?.click()}
                disabled={isLocked || isFull || !hasProject}
              >
                {isReadingFiles && (
                  <Loader2
                    className="h-4 w-4 animate-spin motion-reduce:animate-none"
                    aria-hidden="true"
                  />
                )}
                {isReadingFiles
                  ? "Reading files…"
                  : `Browse ${fileKind} ${isSingle ? "file" : "files"}`}
              </button>
              <p className="mt-3 text-sm text-grey-70" aria-live="polite">
                {!hasProject
                  ? "Its samples are used to tell whether a file is for an existing sample or a new one."
                  : isFull
                    ? `The batch is full (${maxSamples} samples).`
                    : `${extensions.join(" · ")} · ${
                        fileKind === "FASTA"
                          ? "the sample ID is read from each file and linked to the platform"
                          : "matching sample IDs are linked automatically"
                      }`}
              </p>
            </div>
          )}
          <ProblemList problems={uploadProblems} />
        </div>
      ) : (
        <div className="rounded-xl border border-grey-20 bg-grey-10 p-5">
          <label
            htmlFor="batch-accessions"
            className="text-base font-semibold text-grey-90"
          >
            GenBank accession IDs
          </label>
          <textarea
            id="batch-accessions"
            rows={4}
            className="mt-2 w-full rounded-lg border border-grey-20 bg-white px-3 py-2.5 text-base text-grey-90 outline-none focus-visible:border-blue-40 disabled:bg-grey-10"
            placeholder={"PP488434\nNC_003027.1"}
            value={accessionText}
            disabled={isLocked}
            onChange={(event) => setAccessionText(event.target.value)}
          />
          <p className="mt-1.5 text-sm text-grey-70">
            Paste IDs separated by new lines or commas. You can combine fetched
            sequences and uploaded files in the same batch (up to {maxSamples}{" "}
            samples). Only accession IDs are sent to NCBI.
          </p>
          <ProblemList problems={ncbiProblems} />
          <button
            type="button"
            className={`${SECONDARY_BUTTON} mt-4`}
            onClick={fetchAccessions}
            disabled={isLocked || isFull || !hasProject}
          >
            {isFetching ? (
              <Loader2
                className="h-4 w-4 animate-spin motion-reduce:animate-none"
                aria-hidden="true"
              />
            ) : (
              <Globe className="h-4 w-4" aria-hidden="true" />
            )}
            {isFetching
              ? `Fetching ${fetchProgress}…`
              : !hasProject
                ? "Choose a project first"
                : isFull
                  ? `The batch is full (${maxSamples} samples)`
                  : "Fetch FASTA from NCBI"}
          </button>
        </div>
      )}

      {samples.length > 0 && (
        <section aria-labelledby="batch-samples-heading">
          <div className="flex items-center justify-between">
            <h3
              id="batch-samples-heading"
              className="text-base font-semibold text-grey-90"
            >
              {isSingle ? "Sample" : "Samples"}
            </h3>
            {!isSingle && (
              <p
                className="text-sm font-semibold text-grey-70"
                aria-label={`${samples.length} of ${maxSamples} samples`}
              >
                {samples.length} / {maxSamples}
              </p>
            )}
          </div>
          <ol className="mt-3 flex flex-col gap-4">
            {samples.map((sample, index) => {
              const errors = validateBatchSample(
                sample,
                samples,
                detailFields,
                blockingRunOf(sample),
              );
              return (
                <BatchSampleCard
                  key={sample.id}
                  sample={sample}
                  index={index}
                  fileKind={fileKind}
                  uploadStatus={toFileUploadStatus(uploadSlots[sample.id])}
                  onRetryUpload={() => {
                    if (sample.kind === "upload")
                      startSlotUpload(sample.id, sample.file);
                  }}
                  places={places}
                  detailFields={detailFields}
                  extraFiles={
                    sample.kind === "upload" && cardExtras.length > 0
                      ? cardExtras.map((input) =>
                          renderExtraPicker(
                            input,
                            sampleExtraSlot(sample.id, input.name),
                            `${sample.id}-extra`,
                          ),
                        )
                      : null
                  }
                  extraFilesMissing={
                    runAttempted &&
                    sample.kind === "upload" &&
                    cardExtras.some((input) =>
                      isExtraMissing(
                        input,
                        sampleExtraSlot(sample.id, input.name),
                      ),
                    )
                  }
                  // A repeated sample and a link to choose are shown at once;
                  // the rest waits until the user has tried to run.
                  errors={
                    runAttempted
                      ? errors
                      : {
                          ...(errors.duplicate && {
                            duplicate: errors.duplicate,
                          }),
                          ...(errors.link && { link: errors.link }),
                        }
                  }
                  disabled={isSubmitting}
                  onLinkChange={(labSample) =>
                    updateUpload(sample.id, {
                      labSample,
                      linkChosen: true,
                      linkedBy: null,
                      linkConflict: null,
                    })
                  }
                  onSampleIdChange={(sampleId) =>
                    updateUpload(sample.id, {
                      sampleId,
                      sampleIdSource: "typed",
                    })
                  }
                  onSampleIdEntered={() =>
                    updateSample(sample.id, (s) => {
                      if (s.kind !== "upload" || s.sampleIdSource !== "typed")
                        return s;
                      const typedId = s.sampleId.trim();
                      return typedId && typedId !== s.typedId
                        ? { ...s, typedId, linkChosen: false }
                        : s;
                    })
                  }
                  onRetryCheck={() =>
                    updateUpload(sample.id, { matchedProjectId: null })
                  }
                  onDetailsChange={(changes) =>
                    updateSample(sample.id, (s) => {
                      if (s.kind !== "upload") return s;
                      const linked = linkedDetails(s);
                      // A platform sample's values are edited for this run
                      // only; the platform sample itself is not changed.
                      return linked && s.labSample
                        ? {
                            ...s,
                            linkedEdits: {
                              labTestId: s.labSample.labTestId,
                              details: { ...linked.details, ...changes },
                            },
                          }
                        : { ...s, details: { ...s.details, ...changes } };
                    })
                  }
                  onResetDetails={() =>
                    updateUpload(sample.id, { linkedEdits: null })
                  }
                  onRemove={() => removeSample(sample.id)}
                />
              );
            })}
          </ol>
        </section>
      )}

      {Object.keys(pipeline.paramsSchema?.properties ?? {}).length > 0 && (
        <div className="rounded-xl border border-grey-20 bg-white">
          <button
            type="button"
            aria-expanded={settingsOpen}
            aria-controls="batch-pipeline-settings"
            className={`flex w-full items-center gap-2 rounded-xl px-5 py-3.5 text-left ${FOCUS_RING}`}
            onClick={() => setShowSettings((open) => !open)}
          >
            <ChevronRight
              className={`h-4 w-4 shrink-0 text-grey-70 transition-transform duration-200 motion-reduce:transition-none ${
                settingsOpen ? "rotate-90" : ""
              }`}
              aria-hidden="true"
            />
            <span>
              <span className="block text-base font-semibold text-grey-90">
                Pipeline settings
              </span>
              <span className="block text-sm text-grey-70">
                {isSingle
                  ? "Optional"
                  : "Optional · the same settings apply to every sample"}
              </span>
            </span>
          </button>
          {settingsOpen && (
            <div
              id="batch-pipeline-settings"
              className="border-t border-grey-20 p-5"
            >
              <PipelineParamsForm
                pipelineId={pipeline.id}
                schema={pipeline.paramsSchema}
                values={paramValues}
                onChange={onParamValuesChange}
                disabled={isSubmitting}
                showAllErrors={runAttempted}
                sectionExtras={sectionExtras}
              />
            </div>
          )}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-grey-70">
          {isSingle
            ? `This sample uses the selected ${fileKind} pipeline and produces one VCF.`
            : "Each sample gets its own run result and VCF."}
        </p>
        <div className="flex gap-3">
          <button
            type="button"
            className={SECONDARY_BUTTON}
            onClick={onCancel}
            disabled={isSubmitting}
          >
            Cancel
          </button>
          <button
            type="button"
            className={`h-11 px-5 rounded-lg bg-blue-40 text-white text-base font-semibold inline-flex items-center gap-2 disabled:opacity-60 disabled:cursor-not-allowed ${FOCUS_RING}`}
            onClick={handleRun}
            disabled={
              isLocked || isUploading || isChecking || samples.length === 0
            }
            aria-busy={isSubmitting || isUploading || isChecking}
          >
            {(isSubmitting || isUploading || isChecking) && (
              <Loader2
                className="h-4 w-4 animate-spin motion-reduce:animate-none"
                aria-hidden="true"
              />
            )}
            {runLabel}
            {!isSubmitting && !isUploading && !isChecking && (
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
