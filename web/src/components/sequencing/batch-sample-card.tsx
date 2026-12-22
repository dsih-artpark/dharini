"use client";

import {
  ChevronDown,
  Database,
  FileCheck2,
  Globe,
  Loader2,
  PencilLine,
  RotateCcw,
  Trash2,
  TriangleAlert,
} from "lucide-react";
import type { Region } from "@/src/types/global";
import type { FileUploadStatus } from "./submission-file-picker";
import {
  linkedDetails,
  todayIsoDate,
  type BatchSample,
  type BatchSampleErrors,
  type LabSampleOption,
  type NcbiBatchSample,
  type NewSampleDetails,
  type SampleDetailField,
  type UploadedBatchSample,
} from "./submission-samples";

/** The state and district lists, shared by every card in the batch. */
export type PlaceOptions = {
  states: Region[];
  statesFailed: boolean;
  onRetryStates: () => void;
  /** Districts by state id; missing while they load. */
  districts: Record<string, Region[]>;
  /** The state whose districts couldn't be loaded, if any. */
  failedStateId: string | null;
  onLoadDistricts: (stateId: string) => void;
};

type BatchSampleCardProps = {
  sample: BatchSample;
  index: number;
  fileKind: string;
  uploadStatus: FileUploadStatus;
  onRetryUpload: () => void;
  places: PlaceOptions;
  /** What the pipeline asks about a new sample; may be none. */
  detailFields: SampleDetailField[];
  errors: BatchSampleErrors;
  /** Other files this sample needs, e.g. Illumina's reverse reads (R2). */
  extraFiles?: React.ReactNode;
  /** True once a run was attempted with one of those still missing. */
  extraFilesMissing?: boolean;
  disabled: boolean;
  onLinkChange: (labSample: LabSampleOption | null) => void;
  onSampleIdChange: (sampleId: string) => void;
  /** The user has finished typing a sample ID, so it can be checked. */
  onSampleIdEntered: () => void;
  /** Ask the server again after a check that failed. */
  onRetryCheck: () => void;
  /** A new sample's details, or a platform sample's edited for this run. */
  onDetailsChange: (changes: Partial<NewSampleDetails>) => void;
  /** Back to the platform sample's own values. */
  onResetDetails: () => void;
  onRemove: () => void;
};

const FOCUS_RING =
  "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-40";
const NEW_SAMPLE = "";
/** Selected while the file's ID and name point to two different samples. */
const NOT_CHOSEN = "not-chosen";

function controlClass(hasError = false) {
  return `h-10 w-full min-w-0 rounded-lg border bg-white px-3 text-sm text-grey-90 outline-none focus-visible:border-blue-40 disabled:bg-grey-10 disabled:text-grey-70 ${
    hasError ? "border-red-30" : "border-grey-20"
  }`;
}

/** A native select with its arrow inside the same padding as the text. */
function Select({
  hasError,
  children,
  ...props
}: React.SelectHTMLAttributes<HTMLSelectElement> & { hasError?: boolean }) {
  return (
    <div className="relative min-w-0">
      <select
        {...props}
        className={`${controlClass(hasError)} appearance-none pr-9`}
      >
        {children}
      </select>
      <ChevronDown
        className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-grey-70"
        aria-hidden="true"
      />
    </div>
  );
}

function ErrorText({ id, children }: { id?: string; children: string }) {
  return (
    <p id={id} className="text-xs text-red-30">
      {children}
    </p>
  );
}

function Field({
  id,
  label,
  required,
  error,
  className = "",
  children,
}: {
  id: string;
  label: string;
  required?: boolean;
  error?: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div className={`flex min-w-0 flex-col gap-1 ${className}`}>
      <label htmlFor={id} className="text-sm text-grey-90">
        {label}
        {required && <span className="text-red-30"> *</span>}
      </label>
      {children}
      {error && <ErrorText id={`${id}-error`}>{error}</ErrorText>}
    </div>
  );
}

/** A value taken from the platform or NCBI: shown, never edited. */
function ReadOnlyField({
  id,
  label,
  value,
  missingText,
  className,
}: {
  id: string;
  label: string;
  value: string | null;
  missingText: string;
  className?: string;
}) {
  return (
    <Field id={id} label={label} className={className}>
      <input
        id={id}
        className={controlClass()}
        value={value || missingText}
        title={value || undefined}
        disabled
        readOnly
      />
    </Field>
  );
}

/** YYYY-MM-DD → DD/MM/YYYY; anything else means there is no full date. */
function displayDate(date?: string | null): string | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date ?? "");
  return match ? `${match[3]}/${match[2]}/${match[1]}` : null;
}

function MetadataBox({
  note,
  icon,
  children,
}: {
  note: React.ReactNode;
  icon?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <fieldset className="min-w-0 rounded-xl border border-grey-20 px-3.5 pb-3.5">
      <legend className="px-1.5 text-sm font-semibold text-grey-90">
        Collection metadata
      </legend>
      <p
        className={`flex items-center gap-1.5 text-xs ${icon ? "text-blue-40" : "text-grey-70"}`}
      >
        {icon}
        {note}
      </p>
      <div className="mt-2 grid grid-cols-2 gap-x-3 gap-y-2.5">{children}</div>
    </fieldset>
  );
}

function Badge({ children }: { children: string }) {
  return (
    <span className="shrink-0 rounded-md bg-primary-50 px-2 py-0.5 text-xs font-semibold text-blue-40">
      {children}
    </span>
  );
}

function PlatformDetails({
  id,
  labSample,
}: {
  id: string;
  labSample: LabSampleOption;
}) {
  const missingText = "Not recorded";
  return (
    <MetadataBox
      note="From the platform sample"
      icon={<Database className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />}
    >
      <ReadOnlyField
        id={`${id}-state`}
        label="State"
        value={labSample.stateName}
        missingText={missingText}
      />
      <ReadOnlyField
        id={`${id}-district`}
        label="District"
        value={labSample.districtName}
        missingText={missingText}
      />
      <ReadOnlyField
        id={`${id}-date`}
        label="Collection date"
        value={displayDate(labSample.collectionDate)}
        missingText={missingText}
        className="col-span-2 sm:col-span-1"
      />
      <div className="col-span-2 grid grid-cols-2 gap-3 sm:col-span-1">
        <ReadOnlyField
          id={`${id}-latitude`}
          label="Latitude"
          value={labSample.latitude?.toFixed(4) ?? null}
          missingText="—"
        />
        <ReadOnlyField
          id={`${id}-longitude`}
          label="Longitude"
          value={labSample.longitude?.toFixed(4) ?? null}
          missingText="—"
        />
      </div>
    </MetadataBox>
  );
}

function NcbiDetails({ sample }: { sample: NcbiBatchSample }) {
  const { geoLocName, collectionDate } = sample.record;
  const missingText = "Not available";
  // Population analysis places NCBI runs by Indian state or district only.
  const hasIndianPlace = /^india\s*:\s*\S/i.test(geoLocName ?? "");
  return (
    <MetadataBox
      note="From NCBI"
      icon={<Globe className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />}
    >
      <ReadOnlyField
        id={`${sample.id}-location`}
        label="Location"
        value={geoLocName ?? null}
        missingText={missingText}
        className="col-span-2"
      />
      <ReadOnlyField
        id={`${sample.id}-date`}
        label="Collection date"
        value={displayDate(collectionDate)}
        missingText={missingText}
        className="col-span-2 sm:col-span-1"
      />
      {!hasIndianPlace && (
        <p className="col-span-2 text-xs text-grey-70">
          You can still run this sample. Without a state or district in India,
          it can&apos;t be used in Population analysis.
        </p>
      )}
    </MetadataBox>
  );
}

/** Place and date as the pipeline asks for them: a new sample's, or a
 *  platform sample's prefilled and editable for this run. */
function SampleDetailsForm({
  id,
  details,
  fields,
  places,
  errors,
  disabled,
  note,
  icon,
  onChange,
}: {
  id: string;
  details: NewSampleDetails;
  fields: SampleDetailField[];
  places: PlaceOptions;
  errors: BatchSampleErrors;
  disabled: boolean;
  note: React.ReactNode;
  icon?: React.ReactNode;
  onChange: (changes: Partial<NewSampleDetails>) => void;
}) {
  const districts = places.districts[details.stateId];
  const districtsFailed =
    !!details.stateId && places.failedStateId === details.stateId;

  const aria = (field: keyof NewSampleDetails, fieldId: string) => ({
    "aria-invalid": !!errors[field],
    "aria-describedby": errors[field] ? `${fieldId}-error` : undefined,
  });
  const fieldOf = (name: keyof NewSampleDetails) =>
    fields.find((f) => f.name === name);
  // The pipeline's own label and required flag for a field.
  const labelled = (field: SampleDetailField) => ({
    label: field.label,
    required: field.required,
  });
  const stateField = fieldOf("stateId");
  const districtField = fieldOf("districtId");
  const dateField = fieldOf("collectionDate");
  const coordinates = fields.filter(
    (f) => f.name === "latitude" || f.name === "longitude",
  );

  const retryLink = (onClick: () => void) => (
    <button
      type="button"
      className={`self-start rounded text-xs font-semibold text-blue-40 underline underline-offset-2 ${FOCUS_RING}`}
      onClick={onClick}
    >
      Couldn&apos;t load the list. Try again
    </button>
  );

  return (
    <MetadataBox note={note} icon={icon}>
      {stateField && (
        <Field
          id={`${id}-state`}
          {...labelled(stateField)}
          error={errors.stateId}
        >
          <Select
            id={`${id}-state`}
            hasError={!!errors.stateId}
            value={details.stateId}
            disabled={disabled || places.states.length === 0}
            onChange={(e) => {
              // A district belongs to one state, so it goes with the old one.
              onChange({ stateId: e.target.value, districtId: "" });
              places.onLoadDistricts(e.target.value);
            }}
            {...aria("stateId", `${id}-state`)}
          >
            <option value="">Select a state…</option>
            {places.states.map((state) => (
              <option key={state.id} value={state.id}>
                {state.name}
              </option>
            ))}
          </Select>
          {places.statesFailed && retryLink(places.onRetryStates)}
        </Field>
      )}

      {districtField && (
        <Field
          id={`${id}-district`}
          {...labelled(districtField)}
          error={errors.districtId}
        >
          <Select
            id={`${id}-district`}
            hasError={!!errors.districtId}
            value={details.districtId}
            disabled={disabled || !districts}
            onChange={(e) => onChange({ districtId: e.target.value })}
            {...aria("districtId", `${id}-district`)}
          >
            <option value="">
              {!details.stateId
                ? "Select a state first"
                : districts || districtsFailed
                  ? "Select a district…"
                  : "Loading districts…"}
            </option>
            {districts?.map((district) => (
              <option key={district.id} value={district.id}>
                {district.name}
              </option>
            ))}
          </Select>
          {districtsFailed &&
            retryLink(() => places.onLoadDistricts(details.stateId))}
        </Field>
      )}

      {dateField && (
        <Field
          id={`${id}-date`}
          {...labelled(dateField)}
          error={errors.collectionDate}
          className="col-span-2 sm:col-span-1"
        >
          <input
            id={`${id}-date`}
            type="date"
            max={todayIsoDate()}
            className={controlClass(!!errors.collectionDate)}
            value={details.collectionDate}
            disabled={disabled}
            onChange={(e) => onChange({ collectionDate: e.target.value })}
            {...aria("collectionDate", `${id}-date`)}
          />
        </Field>
      )}

      {coordinates.length > 0 && (
        <div className="col-span-2 grid grid-cols-2 gap-3 sm:col-span-1">
          {coordinates.map((coordinate) => {
            const field = coordinate.name;
            return (
              <Field
                key={field}
                id={`${id}-${field}`}
                {...labelled(coordinate)}
                error={errors[field]}
              >
                <input
                  id={`${id}-${field}`}
                  type="text"
                  inputMode="decimal"
                  className={controlClass(!!errors[field])}
                  value={details[field]}
                  disabled={disabled}
                  onChange={(e) => onChange({ [field]: e.target.value })}
                  {...aria(field, `${id}-${field}`)}
                />
              </Field>
            );
          })}
        </div>
      )}
    </MetadataBox>
  );
}

/**
 * A platform sample's place and date, prefilled and editable. Edits are saved
 * with this run only; the platform sample itself is not changed.
 */
function LinkedDetailsForm({
  sample,
  fields,
  places,
  errors,
  disabled,
  onChange,
  onReset,
}: {
  sample: UploadedBatchSample;
  fields: SampleDetailField[];
  places: PlaceOptions;
  errors: BatchSampleErrors;
  disabled: boolean;
  onChange: (changes: Partial<NewSampleDetails>) => void;
  onReset: () => void;
}) {
  const linked = linkedDetails(sample);
  if (!linked) return null;
  const iconClass = "h-3.5 w-3.5 shrink-0";
  return (
    <SampleDetailsForm
      id={sample.id}
      details={linked.details}
      // The platform's gaps may stay empty, so nothing is marked required.
      fields={fields.map((field) => ({ ...field, required: false }))}
      places={places}
      errors={errors}
      disabled={disabled}
      icon={
        linked.edited ? (
          <PencilLine className={iconClass} aria-hidden="true" />
        ) : (
          <Database className={iconClass} aria-hidden="true" />
        )
      }
      note={
        linked.edited ? (
          <>
            Edited for this run only
            <span aria-hidden="true">·</span>
            <button
              type="button"
              aria-label="Reset to the platform sample's values"
              className={`rounded font-semibold underline underline-offset-2 disabled:opacity-40 ${FOCUS_RING}`}
              onClick={onReset}
              disabled={disabled}
            >
              Reset
            </button>
          </>
        ) : (
          "From the platform sample"
        )
      }
      onChange={onChange}
    />
  );
}

/** The left side of an uploaded file's card: which sample the file is for. */
function SampleLink({
  sample,
  errors,
  disabled,
  onLinkChange,
  onSampleIdChange,
  onSampleIdEntered,
  onRetryCheck,
}: Pick<
  BatchSampleCardProps,
  | "errors"
  | "disabled"
  | "onLinkChange"
  | "onSampleIdChange"
  | "onSampleIdEntered"
  | "onRetryCheck"
> & { sample: UploadedBatchSample }) {
  const { id, check, found, labSample, linkConflict, noReportId } = sample;

  let linkNote = labSample ? `Linked to ${labSample.id}` : null;
  if (labSample && sample.linkedBy === "file")
    linkNote += " · ID read from the file";
  else if (labSample && sample.linkedBy === "name")
    linkNote += sample.typedId
      ? " · matched by the ID you typed"
      : " · matched by the file name";

  let idNote: string | null = null;
  if (sample.sampleIdSource === "file") idNote = "Read from the file.";
  else if (sample.sampleIdSource === "name") idNote = "From the file name.";
  if (check === "done" && found.length === 0 && !noReportId)
    idNote = `${idNote ? `${idNote} ` : ""}Not in this project. To link an existing sample, type its ID here.`;

  return (
    <div className="flex min-w-0 flex-col gap-3">
      {check === "checking" && (
        <p
          role="status"
          className="flex items-center gap-1.5 text-sm text-grey-70"
        >
          <Loader2
            className="h-4 w-4 shrink-0 animate-spin motion-reduce:animate-none"
            aria-hidden="true"
          />
          Checking this project&apos;s samples…
        </p>
      )}
      {check === "failed" && (
        <p role="alert" className="text-sm text-red-30">
          Couldn&apos;t check whether this sample is on the platform.{" "}
          <button
            type="button"
            className={`rounded font-semibold text-blue-40 underline underline-offset-2 ${FOCUS_RING}`}
            onClick={onRetryCheck}
            disabled={disabled}
          >
            Try again
          </button>
        </p>
      )}
      {found.length > 0 && (
        <Field
          id={`${id}-link`}
          label="Platform sample"
          required={!!linkConflict}
          error={errors.link}
        >
          {linkConflict && (
            <p id={`${id}-link-why`} className="text-sm text-grey-70">
              The ID in the file is {linkConflict.fromFile.id}, but the file
              name is {linkConflict.fromName.id}. Both are platform samples.
            </p>
          )}
          <Select
            id={`${id}-link`}
            hasError={!!errors.link}
            value={
              labSample?.labTestId ?? (linkConflict ? NOT_CHOSEN : NEW_SAMPLE)
            }
            disabled={disabled}
            aria-invalid={!!errors.link}
            aria-describedby={
              [
                linkConflict ? `${id}-link-why` : "",
                errors.link ? `${id}-link-error` : "",
              ]
                .filter(Boolean)
                .join(" ") || undefined
            }
            onChange={(e) =>
              onLinkChange(
                found.find((s) => s.labTestId === e.target.value) ?? null,
              )
            }
          >
            {linkConflict && (
              <option value={NOT_CHOSEN} disabled>
                Choose the platform sample…
              </option>
            )}
            <option value={NEW_SAMPLE}>Not on the platform (new sample)</option>
            {found.map((option) => (
              <option key={option.labTestId} value={option.labTestId}>
                {option.id} · {option.siteName}
              </option>
            ))}
          </Select>
        </Field>
      )}

      {labSample ? (
        <p className="break-words text-sm text-blue-40">{linkNote}</p>
      ) : (
        !linkConflict && (
          <Field
            id={`${id}-sample-id`}
            label="Sample ID"
            required
            error={errors.sampleId}
          >
            <input
              id={`${id}-sample-id`}
              className={controlClass(!!errors.sampleId)}
              value={sample.sampleId}
              disabled={disabled || check === "checking"}
              aria-invalid={!!errors.sampleId}
              aria-describedby={
                [
                  idNote ? `${id}-sample-id-note` : "",
                  errors.sampleId ? `${id}-sample-id-error` : "",
                ]
                  .filter(Boolean)
                  .join(" ") || undefined
              }
              onChange={(e) => onSampleIdChange(e.target.value)}
              onBlur={onSampleIdEntered}
              onKeyDown={(e) => {
                if (e.key === "Enter") onSampleIdEntered();
              }}
            />
            {idNote && !errors.sampleId && (
              <p id={`${id}-sample-id-note`} className="text-xs text-grey-70">
                {idNote}
              </p>
            )}
          </Field>
        )
      )}

      {noReportId && (
        <p
          role="status"
          className="flex items-start gap-1.5 rounded-lg bg-yellow-10 px-3 py-2 text-sm text-grey-90"
        >
          <TriangleAlert
            className="mt-0.5 h-4 w-4 shrink-0 text-yellow-30"
            aria-hidden="true"
          />
          <span className="min-w-0 break-words">
            {labSample
              ? `${noReportId} is also in this project's lab, but has no test report. Check that this file belongs to ${labSample.id}.`
              : `${noReportId} is in this project's lab, but has no test report. If you run it now, it's saved as a new sample.`}
          </span>
        </p>
      )}

      {sample.sequenceCount !== null && sample.sequenceCount > 1 && (
        <p className="text-sm text-grey-70">
          {sample.sequenceCount.toLocaleString("en-IN")} sequences in this file,
          analysed together as one sample.
        </p>
      )}
    </div>
  );
}

/** One sequence in the batch: its file, which sample it is, and where and when that was collected. */
export default function BatchSampleCard({
  sample,
  index,
  fileKind,
  uploadStatus,
  onRetryUpload,
  places,
  detailFields,
  errors,
  extraFiles,
  extraFilesMissing = false,
  disabled,
  onLinkChange,
  onSampleIdChange,
  onSampleIdEntered,
  onRetryCheck,
  onDetailsChange,
  onResetDetails,
  onRemove,
}: BatchSampleCardProps) {
  const title =
    sample.kind === "upload" ? sample.file.name : sample.record.accession;
  const uploadFailed =
    sample.kind === "upload" && uploadStatus.phase === "error";
  const problem = errors.duplicate || sample.submitError;
  const hasProblem =
    uploadFailed ||
    extraFilesMissing ||
    !!sample.submitError ||
    Object.keys(errors).length > 0;

  const kind =
    sample.kind === "ncbi"
      ? "NCBI record"
      : sample.labSample
        ? "Existing sample"
        : sample.linkConflict
          ? "Two matches"
          : sample.check === "checking"
            ? "Checking…"
            : sample.check === "failed"
              ? "Not checked"
              : "New sample";

  let status = "Fetched from NCBI";
  if (sample.kind === "upload") {
    if (uploadStatus.phase === "uploading")
      status = `Uploading… ${Math.round(uploadStatus.fraction * 100)}%`;
    else if (uploadStatus.phase === "error") status = uploadStatus.message;
    else if (uploadStatus.phase === "held") status = "Not uploaded";
    else status = `Uploaded ${fileKind}`;
  }

  return (
    <li
      id={sample.id}
      aria-label={`Sample ${index + 1}: ${title}`}
      className={`overflow-hidden rounded-xl border bg-white ${
        hasProblem ? "border-red-30" : "border-grey-20"
      }`}
    >
      <div className="flex items-center justify-between gap-4 border-b border-grey-20 px-4 py-3">
        <div className="flex min-w-0 items-start gap-2.5">
          <FileCheck2
            className="mt-0.5 h-5 w-5 shrink-0 text-blue-40"
            aria-hidden="true"
          />
          <div className="min-w-0">
            {/* The badge drops to its own line when the name needs the room. */}
            <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
              <p
                className="min-w-0 max-w-full truncate text-base text-grey-90"
                title={title}
              >
                <span className="text-grey-70">{index + 1}.</span> {title}
              </p>
              <Badge>{kind}</Badge>
            </div>
            <p
              className={`text-sm ${uploadFailed ? "text-red-30" : "text-grey-70"}`}
            >
              {status}
              {uploadFailed && (
                <button
                  type="button"
                  className={`ml-2 inline-flex items-center gap-1 rounded font-semibold text-blue-40 ${FOCUS_RING}`}
                  onClick={onRetryUpload}
                  disabled={disabled}
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  Retry
                </button>
              )}
            </p>
            {uploadStatus.phase === "uploading" && (
              <div className="mt-1.5 h-1 w-48 max-w-full overflow-hidden rounded-full bg-grey-20">
                <div
                  className="h-full rounded-full bg-blue-40 transition-all duration-200 motion-reduce:transition-none"
                  style={{
                    width: `${Math.round(uploadStatus.fraction * 100)}%`,
                  }}
                />
              </div>
            )}
          </div>
        </div>
        <button
          type="button"
          aria-label={`Remove ${title}`}
          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded text-grey-90 hover:bg-grey-10 disabled:opacity-40 ${FOCUS_RING}`}
          onClick={onRemove}
          disabled={disabled}
        >
          <Trash2 className="h-5 w-5" aria-hidden="true" />
        </button>
      </div>

      {problem && (
        <p
          role="alert"
          className="flex items-start gap-2 bg-red-10 px-4 py-2.5 text-sm text-red-30"
        >
          <TriangleAlert
            className="mt-0.5 h-4 w-4 shrink-0"
            aria-hidden="true"
          />
          {problem}
        </p>
      )}

      <div className="grid grid-cols-1 items-start gap-4 p-4 md:grid-cols-[minmax(0,3fr)_minmax(0,5fr)]">
        {sample.kind === "ncbi" ? (
          <>
            <div className="flex min-w-0 flex-col gap-1.5">
              <p className="break-words text-sm text-grey-90">
                {sample.record.title}
              </p>
              {sample.record.length > 0 && (
                <p className="text-sm text-grey-70">
                  {sample.record.length.toLocaleString("en-IN")} bases
                </p>
              )}
            </div>
            <NcbiDetails sample={sample} />
          </>
        ) : (
          <>
            <SampleLink
              sample={sample}
              errors={errors}
              disabled={disabled}
              onLinkChange={onLinkChange}
              onSampleIdChange={onSampleIdChange}
              onSampleIdEntered={onSampleIdEntered}
              onRetryCheck={onRetryCheck}
            />
            {sample.labSample ? (
              detailFields.length > 0 ? (
                <LinkedDetailsForm
                  sample={sample}
                  fields={detailFields}
                  places={places}
                  errors={errors}
                  disabled={disabled}
                  onChange={onDetailsChange}
                  onReset={onResetDetails}
                />
              ) : (
                <PlatformDetails id={sample.id} labSample={sample.labSample} />
              )
            ) : sample.linkConflict ? (
              <MetadataBox note="Shown once you choose the platform sample">
                {null}
              </MetadataBox>
            ) : detailFields.length > 0 ? (
              <SampleDetailsForm
                id={sample.id}
                details={sample.details}
                fields={detailFields}
                places={places}
                errors={errors}
                disabled={disabled}
                note={
                  detailFields.some((f) => f.required)
                    ? "Saved with the run"
                    : "Optional · saved with the run"
                }
                onChange={onDetailsChange}
              />
            ) : null}
          </>
        )}
      </div>

      {extraFiles && (
        <div className="flex flex-col gap-3 border-t border-grey-20 px-4 py-3">
          {extraFiles}
        </div>
      )}
    </li>
  );
}
