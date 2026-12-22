"use client";

import { FileUp, Loader2 } from "lucide-react";
import type { SequencingPipeline } from "@/src/app/(dashboard)/sequencing/sequencing-processing-types";
import { getMaxBatchSize } from "./submission-relevance-map";
import { sequenceFileKind } from "./submission-samples";

type SubmissionPipelinePickerProps = {
  pipelines: SequencingPipeline[];
  selectedPipelineId: string;
  onSelect: (pipelineId: string) => void;
  isLoading?: boolean;
  disabled?: boolean;
};

/** "FASTQ · Illumina" from "Illumina — LSDV"; a name that already says its file type stays as it is. */
function cardTitle(pipeline: SequencingPipeline, fileKind: string): string {
  const shortName = (pipeline.displayName || pipeline.id).split(" — ")[0];
  if (fileKind === "sequence") return shortName;
  return shortName.toUpperCase().includes(fileKind)
    ? shortName
    : `${fileKind} · ${shortName}`;
}

/** What the user has to bring, from the pipeline's own inputs. */
function cardHint(pipeline: SequencingPipeline, fileKind: string): string {
  const maxBatchSize = getMaxBatchSize(pipeline);
  if (maxBatchSize > 1)
    return `Upload 1–${maxBatchSize} ${fileKind} files or fetch sequences from NCBI.`;
  // Files that are needed whatever the settings are, e.g. Illumina's R2 reads.
  const extraFiles = pipeline.extraInputs.filter(
    (input) => input.required && Object.keys(input.when ?? {}).length === 0,
  ).length;
  return extraFiles > 0
    ? `Upload ${extraFiles + 1} files for one sample.`
    : `Upload one ${fileKind} file for one sample.`;
}

/**
 * Step 1 of the submission: one card per pipeline the backend lists. The
 * choice decides every screen after it, so picking a card moves straight on.
 */
export default function SubmissionPipelinePicker({
  pipelines,
  selectedPipelineId,
  onSelect,
  isLoading,
  disabled,
}: SubmissionPipelinePickerProps) {
  if (isLoading) {
    // About as tall as the cards, so the window doesn't jump when they arrive.
    return (
      <div
        role="status"
        className="flex min-h-48 flex-col items-center justify-center gap-3 text-sm text-grey-70"
      >
        <Loader2
          className="h-8 w-8 animate-spin text-blue-40 motion-reduce:animate-none"
          aria-hidden="true"
        />
        Loading pipelines…
      </div>
    );
  }
  if (pipelines.length === 0) {
    return (
      <p className="text-grey-70 text-sm">
        No processing pipelines are available right now.
      </p>
    );
  }

  // Pipelines that take several samples first, otherwise in the API's order.
  const ordered = [...pipelines].sort(
    (a, b) => Number(getMaxBatchSize(b) > 1) - Number(getMaxBatchSize(a) > 1),
  );

  return (
    <div
      role="group"
      aria-label="Processing pipeline"
      className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3"
    >
      {ordered.map((pipeline) => {
        const isSelected = pipeline.id === selectedPipelineId;
        const fileKind = sequenceFileKind(pipeline.acceptedExtensions);
        return (
          <button
            key={pipeline.id}
            type="button"
            aria-pressed={isSelected}
            disabled={disabled}
            onClick={() => onSelect(pipeline.id)}
            className={`flex flex-col items-start rounded-2xl border bg-white p-5 text-left transition-colors duration-200 motion-reduce:transition-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-40 disabled:cursor-not-allowed disabled:opacity-60 ${
              isSelected
                ? "border-blue-40"
                : "border-grey-20 hover:border-blue-40"
            }`}
          >
            <FileUp className="h-6 w-6 text-blue-40" aria-hidden="true" />
            <span className="mt-3 text-base font-semibold text-grey-90">
              {cardTitle(pipeline, fileKind)}
            </span>
            <span className="mt-1 text-xs text-grey-70">
              {pipeline.displayName || pipeline.id} v{pipeline.version}
            </span>
            <span className="mt-3 text-sm text-grey-70">
              {cardHint(pipeline, fileKind)}
            </span>
          </button>
        );
      })}
    </div>
  );
}
