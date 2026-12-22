"use client";

import { ChevronDown, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useAtomValue } from "jotai";
import { toast } from "react-toastify";
import {
  getSequencingPipelinesApi,
  getSequencingProjectsApi,
} from "@/src/app/(dashboard)/sequencing/loader";
import CustomModal from "@/src/components/ui/custom-modal";
import { currentWorkspaceAtom } from "@/src/store/currentWorkspaceAtom";
import type {
  SequencingPipeline,
  SequencingProject,
  SubmittedSequenceJob,
} from "@/src/app/(dashboard)/sequencing/sequencing-processing-types";
import {
  buildDefaultParamValues,
  type ParamValues,
} from "./pipeline-params-form";
import BatchSubmissionForm from "./batch-submission-form";
import SubmissionPipelinePicker from "./submission-pipeline-picker";
import { getMaxBatchSize } from "./submission-relevance-map";

type UploadSequenceModalProps = {
  isOpen: boolean;
  onClose: () => void;
  onSubmissionCreated: (submission: SubmittedSequenceJob) => void;
};

// The pipeline comes first because it decides the rest: which files, how
// many samples at once, and whether NCBI is offered.
type UploadStep = "pipeline" | "batch";

/**
 * Traps Tab navigation inside the modal and closes it on Escape, since
 * CustomModal (shared with several other dashboard modals — not ours to
 * edit) does neither on its own. Only engages while `isOpen`, and reads the
 * latest `onEscape` via a ref rather than depending on it directly, so a
 * re-render never re-runs this effect and steals focus back to the first
 * field mid-keystroke.
 */
function useModalAccessibility(
  isOpen: boolean,
  containerRef: React.RefObject<HTMLDivElement>,
  onEscape: () => void,
) {
  const onEscapeRef = useRef(onEscape);
  onEscapeRef.current = onEscape;

  useEffect(() => {
    if (!isOpen) return;
    const container = containerRef.current;
    if (!container) return;

    const focusableSelector =
      'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';
    const getFocusable = () =>
      Array.from(
        container.querySelectorAll<HTMLElement>(focusableSelector),
      ).filter((el) => el.offsetParent !== null);

    const previouslyFocused = document.activeElement as HTMLElement | null;
    (getFocusable()[0] ?? container).focus();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onEscapeRef.current();
        return;
      }
      if (event.key !== "Tab") return;
      const focusables = getFocusable();
      if (focusables.length === 0) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener("keydown", handleKeyDown, true);
    return () => {
      document.removeEventListener("keydown", handleKeyDown, true);
      previouslyFocused?.focus?.();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, containerRef]);
}

export default function UploadSequenceModal({
  isOpen,
  onClose,
  onSubmissionCreated,
}: UploadSequenceModalProps) {
  const currentWorkspace = useAtomValue(currentWorkspaceAtom);

  // Which project this submission belongs to.
  //
  // This used to be `user.project.id` throughout — the legacy single
  // "primary membership" column. That column is null for a workspace admin,
  // which left them on "Select a project first" with no way to select one,
  // and for anyone in several projects it silently filed every run under
  // whichever project happened to be primary. The backend now rejects a
  // projectId the caller cannot reach, so this has to be a real choice.
  const [workspaceProjects, setWorkspaceProjects] = useState<
    SequencingProject[]
  >([]);
  const [selectedProjectId, setSelectedProjectId] = useState<string>("");
  const modalRef = useRef<HTMLDivElement>(null);

  const [uploadStep, setUploadStep] = useState<UploadStep>("pipeline");
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Pipeline selection + dynamic params.
  const [pipelines, setPipelines] = useState<SequencingPipeline[]>([]);
  const [isFetchingPipelines, setIsFetchingPipelines] = useState(false);
  const [selectedPipelineId, setSelectedPipelineId] = useState("");
  const [paramValues, setParamValues] = useState<ParamValues>({});

  const selectedPipeline = useMemo(
    () => pipelines.find((p) => p.id === selectedPipelineId),
    [pipelines, selectedPipelineId],
  );
  const maxBatchSize = getMaxBatchSize(selectedPipeline);

  // Projects of the workspace the switcher currently points at, limited by
  // the backend to those the caller can reach, so anything offered here
  // passes submitJob's project check.
  useEffect(() => {
    if (!isOpen || !currentWorkspace?.id) {
      setWorkspaceProjects([]);
      return;
    }
    let isCurrent = true;

    getSequencingProjectsApi(currentWorkspace.id)
      .then((projects) => {
        if (!isCurrent) return;
        setWorkspaceProjects(projects);
        // With several projects the user always chooses: a preselected one
        // is easy to miss, and files are matched with its samples. A project
        // that is the only option is picked for them.
        setSelectedProjectId((current) => {
          if (current && projects.some((p) => p.id === current)) return current;
          return projects.length === 1 ? projects[0].id : "";
        });
      })
      .catch(() => {
        if (!isCurrent) return;
        setWorkspaceProjects([]);
        setSelectedProjectId("");
      });

    return () => {
      isCurrent = false;
    };
  }, [isOpen, currentWorkspace?.id]);

  // Pipelines are backend-defined; adding one is meant to require no changes
  // here, so this list — and the params form below — drive everything.
  useEffect(() => {
    if (!isOpen) return;
    let isCurrent = true;

    const fetchPipelines = async () => {
      setIsFetchingPipelines(true);
      try {
        const response = await getSequencingPipelinesApi();
        if (!isCurrent) return;
        setPipelines(response.data || []);
      } catch (error) {
        if (!isCurrent) return;
        toast.error(
          error instanceof Error ? error.message : "Failed to load pipelines.",
        );
      } finally {
        if (isCurrent) setIsFetchingPipelines(false);
      }
    };

    fetchPipelines();
    return () => {
      isCurrent = false;
    };
  }, [isOpen]);

  const resetUploadFlow = () => {
    setUploadStep("pipeline");
    setSelectedPipelineId("");
    setParamValues({});
    // The next upload starts with no project chosen.
    setSelectedProjectId("");
  };

  const handleClose = () => {
    if (isSubmitting) return; // avoid tearing down state mid-submit
    resetUploadFlow();
    onClose();
  };

  useModalAccessibility(isOpen, modalRef, handleClose);

  // The pipeline card that was clicked is gone, so bring the keyboard focus
  // (and the scroll position) back to the top of the next screen.
  useEffect(() => {
    if (uploadStep !== "batch") return;
    modalRef.current?.focus();
    modalRef.current?.scrollTo({ top: 0 });
  }, [uploadStep]);

  // A run submitted with no project is visible only to whoever submitted it —
  // isAccessible's owner fallback is the only thing that admits it — so
  // colleagues would never see it. Require the choice up front rather than
  // letting someone discover that after the pipeline has already run.
  const hasProject = workspaceProjects.length === 0 || !!selectedProjectId;

  // Picking another pipeline starts its screen afresh (the screen is keyed by
  // the pipeline), since files and settings differ per pipeline; picking the
  // same one again goes back to the screen as it was left.
  const handlePipelinePick = (pipelineId: string) => {
    if (pipelineId !== selectedPipelineId) {
      setSelectedPipelineId(pipelineId);
      const pipeline = pipelines.find((p) => p.id === pipelineId);
      setParamValues(buildDefaultParamValues(pipeline?.paramsSchema));
    }
    setUploadStep("batch");
  };

  // The project owns the submission's tenancy, and it also decides which lab
  // samples the files are checked against.
  const projectField = (
    <div className="flex flex-col gap-1.5">
      <label
        htmlFor="sequencing-project"
        className="text-sm font-semibold text-grey-90"
      >
        Project
        {workspaceProjects.length > 0 && (
          <span className="text-red-30"> *</span>
        )}
      </label>
      {workspaceProjects.length === 0 ? (
        <p className="text-grey-70 text-sm">
          {currentWorkspace?.id
            ? "No projects in this workspace yet."
            : "Select a workspace to choose a project."}
        </p>
      ) : (
        <>
          <div className="relative">
            <select
              id="sequencing-project"
              className="h-11 w-full appearance-none rounded-lg border border-grey-20 bg-white pl-3 pr-9 text-base text-grey-90 outline-none focus-visible:border-blue-40"
              value={selectedProjectId}
              onChange={(e) => setSelectedProjectId(e.target.value)}
              disabled={isSubmitting}
            >
              <option value="">Select a project…</option>
              {workspaceProjects.map((project) => (
                <option key={project.id} value={project.id}>
                  {project.name}
                </option>
              ))}
            </select>
            <ChevronDown
              className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-grey-70"
              aria-hidden="true"
            />
          </div>
          <p className="text-grey-70 text-sm">
            Choose the right project before adding files: each file is checked
            against its samples. {maxBatchSize > 1 ? "These runs" : "This run"}{" "}
            will belong to it, in{" "}
            {currentWorkspace?.name ?? "the current workspace"}.
          </p>
        </>
      )}
    </div>
  );

  return (
    <CustomModal isOpen={isOpen}>
      <div
        ref={modalRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="upload-sequence-modal-title"
        tabIndex={-1}
        className="w-[896px] max-w-[calc(100vw-32px)] max-h-[90vh] overflow-y-auto bg-grey-0 rounded-2xl border border-grey-20 p-9 shadow-[0px_24px_48px_-12px_rgba(16,24,40,0.18)] outline-none"
      >
        {/* Modal header */}
        <div className="flex items-start justify-between gap-6">
          <div className="min-w-0">
            <h2
              id="upload-sequence-modal-title"
              className="text-grey-90 text-xl font-semibold leading-7"
            >
              New mutation analysis
            </h2>
            <p className="text-grey-70 text-sm leading-5">
              {uploadStep === "pipeline"
                ? "Choose a pipeline first, then add sequences and sample details."
                : maxBatchSize > 1
                  ? "Add sequences and sample details. Each sample gets its own run."
                  : "Add the sequence file and sample details."}
            </p>
          </div>
          <button
            type="button"
            aria-label="Close"
            className="w-8 h-8 flex items-center justify-center shrink-0 disabled:opacity-40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-40"
            onClick={handleClose}
            disabled={isSubmitting}
          >
            <X className="h-6 w-6 text-grey-70" />
          </button>
        </div>

        {/* Pipeline step — this list, and everything after it, comes straight
            from the backend so adding a pipeline never requires a change
            here. Picking a card moves on to the next step. */}
        {uploadStep === "pipeline" && (
          <div className="mt-6 flex flex-col gap-4">
            <p className="text-sm font-semibold uppercase tracking-wide text-blue-40">
              Step 1 · Choose pipeline
            </p>
            <SubmissionPipelinePicker
              pipelines={pipelines}
              selectedPipelineId={selectedPipelineId}
              onSelect={handlePipelinePick}
              isLoading={isFetchingPipelines}
              disabled={isSubmitting}
            />
            <div className="flex justify-end">
              <button
                type="button"
                className="h-11 px-5 rounded-lg border border-grey-20 bg-white text-grey-90 text-base font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-40"
                onClick={handleClose}
              >
                Cancel
              </button>
            </div>
          </div>
        )}

        {/* Samples step — one screen for every pipeline; pipelines that take
            several samples at once get a batch. Only hidden, not removed,
            behind "Change pipeline", so going back to the same pipeline keeps
            the samples already added. */}
        {selectedPipeline && (
          <div className={uploadStep === "batch" ? "mt-6" : "hidden"}>
            <BatchSubmissionForm
              key={selectedPipeline.id}
              pipeline={selectedPipeline}
              maxSamples={maxBatchSize}
              projectField={projectField}
              projectId={selectedProjectId}
              hasProject={hasProject}
              paramValues={paramValues}
              onParamValuesChange={setParamValues}
              isSubmitting={isSubmitting}
              onSubmittingChange={setIsSubmitting}
              onRunStarted={onSubmissionCreated}
              onAllStarted={() => {
                resetUploadFlow();
                onClose();
              }}
              onChangePipeline={() => setUploadStep("pipeline")}
              onCancel={handleClose}
            />
          </div>
        )}
      </div>
    </CustomModal>
  );
}
