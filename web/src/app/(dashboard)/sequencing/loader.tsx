import { AxiosError } from "axios";
import apiClient from "@/src/libs/apiClient";
import type { ApiResponse } from "@/src/types/global";
import type { LabSampleMatch } from "@/src/types/sample";
import type {
  ArtifactUrlResponse,
  ExistingRun,
  JobProgress,
  PresignedUploadResponse,
  QueueStatus,
  RunSample,
  SequencingArtifact,
  SequencingJob,
  SequencingPipeline,
  SequencingProject,
  SequencingSubmission,
  SequencingVariant,
  SubmitSequencingJobPayload,
  SubmitSequencingJobResponse,
} from "./sequencing-processing-types";
import type {
  PopulationAnalysisResult,
  PopulationRun,
} from "@/src/components/sequencing/population-analysis/types";
import type { NcbiRecord } from "@/src/components/sequencing/submission-samples";

/** Which of these IDs are samples of the project; the others are left out. */
export const matchLabSamplesApi = async (
  projectId: string,
  sampleIds: string[],
): Promise<LabSampleMatch[]> => {
  const response = await apiClient.post("/sequencing/lab-samples/match", {
    projectId,
    sampleIds,
  });
  return response.data.data;
};

/** For each sample, in order: the run that stops it from running again, or null. */
export const getExistingRunsApi = async (
  projectId: string,
  pipelineId: string,
  samples: RunSample[],
): Promise<(ExistingRun | null)[]> => {
  const response = await apiClient.post("/sequencing/runs/existing", {
    projectId,
    pipelineId,
    samples,
  });
  return response.data.data;
};

/** The projects whose runs the user is allowed to see, by name. */
export const getSequencingProjectsApi = async (
  workspaceId?: string,
): Promise<SequencingProject[]> => {
  const response = await apiClient.get("/sequencing/projects", {
    params: { workspaceId },
  });
  return response.data.data;
};

export const getSequencingJobsApi = async (filters?: {
  submissionId?: string;
  status?: string;
  workspaceId?: string;
}): Promise<ApiResponse<SequencingJob[]>> => {
  try {
    const response = await apiClient.get("/sequencing/jobs", {
      params: filters || {},
    });
    return response.data;
  } catch (error: unknown) {
    if (error instanceof AxiosError && error.response?.data?.message) {
      throw new Error(error.response.data.message);
    }
    throw new Error("Failed to fetch sequencing jobs.");
  }
};

export const getSequencingSubmissionsApi = async (filters?: {
  status?: string;
  sourceType?: string;
  projectId?: string;
  workspaceId?: string;
}): Promise<ApiResponse<SequencingSubmission[]>> => {
  try {
    const response = await apiClient.get("/sequencing", {
      params: filters || {},
    });
    return response.data;
  } catch (error: unknown) {
    if (error instanceof AxiosError && error.response?.data?.message) {
      throw new Error(error.response.data.message);
    }
    throw new Error("Failed to fetch sequencing submissions.");
  }
};

// Presign a direct-to-S3 PUT. The returned key is what gets submitted to
// /sequencing/jobs/submit — the file itself never touches our backend.
export const presignSequencingUploadApi = async (
  filename: string,
  contentLength: number,
): Promise<ApiResponse<PresignedUploadResponse>> => {
  try {
    const response = await apiClient.post("/sequencing/uploads/presign", {
      filename,
      contentLength,
    });
    return response.data;
  } catch (error: unknown) {
    if (error instanceof AxiosError && error.response?.data?.message) {
      throw new Error(error.response.data.message);
    }
    throw new Error(`Failed to get an upload URL for ${filename}.`);
  }
};

export const getSequencingPipelinesApi = async (): Promise<
  ApiResponse<SequencingPipeline[]>
> => {
  try {
    const response = await apiClient.get("/sequencing/pipelines");
    return response.data;
  } catch (error: unknown) {
    if (error instanceof AxiosError && error.response?.data?.message) {
      throw new Error(error.response.data.message);
    }
    throw new Error("Failed to fetch sequencing pipelines.");
  }
};

// Submit a job by reference — JSON body carrying the S3 key(s) collected from
// presigned uploads, not multipart file data.
export const submitSequencingJobApi = async (
  payload: SubmitSequencingJobPayload,
): Promise<ApiResponse<SubmitSequencingJobResponse>> => {
  try {
    const response = await apiClient.post("/sequencing/jobs/submit", payload);
    return response.data;
  } catch (error: unknown) {
    if (error instanceof AxiosError && error.response?.data?.message) {
      throw new Error(error.response.data.message);
    }
    throw new Error("Failed to submit sequencing job.");
  }
};

export const getJobProgressApi = async (
  jobId: string,
): Promise<ApiResponse<JobProgress>> => {
  try {
    const response = await apiClient.get(`/sequencing/jobs/${jobId}/progress`);
    return response.data;
  } catch (error: unknown) {
    if (error instanceof AxiosError && error.response?.data?.message) {
      throw new Error(error.response.data.message);
    }
    throw new Error("Failed to fetch job progress.");
  }
};

export const getSequencingQueueApi = async (): Promise<
  ApiResponse<QueueStatus>
> => {
  try {
    const response = await apiClient.get("/sequencing/queue");
    return response.data;
  } catch (error: unknown) {
    if (error instanceof AxiosError && error.response?.data?.message) {
      throw new Error(error.response.data.message);
    }
    throw new Error("Failed to fetch queue status.");
  }
};

export const getJobVariantsApi = async (
  jobId: string,
): Promise<ApiResponse<SequencingVariant[]>> => {
  try {
    const response = await apiClient.get(`/sequencing/jobs/${jobId}/variants`);
    return response.data;
  } catch (error: unknown) {
    if (error instanceof AxiosError && error.response?.data?.message) {
      throw new Error(error.response.data.message);
    }
    throw new Error("Failed to fetch variants.");
  }
};

export const getJobArtifactsApi = async (
  jobId: string,
): Promise<ApiResponse<SequencingArtifact[]>> => {
  try {
    const response = await apiClient.get(`/sequencing/jobs/${jobId}/artifacts`);
    return response.data;
  } catch (error: unknown) {
    if (error instanceof AxiosError && error.response?.data?.message) {
      throw new Error(error.response.data.message);
    }
    throw new Error("Failed to fetch job artifacts.");
  }
};

// Mints a fresh presigned S3 GET for exactly one artifact — nothing is
// fetched until the caller actually wants to open or download it, since a
// URL minted up front expires (~1hr) before most artifacts are ever opened.
// inline=true renders in the browser (used for the visualization iframe /
// "open in new tab"); omitted, the link downloads.
export const getArtifactUrlApi = async (
  jobId: string,
  filename: string,
  inline?: boolean,
): Promise<ApiResponse<ArtifactUrlResponse>> => {
  try {
    const response = await apiClient.get(
      `/sequencing/jobs/${jobId}/artifacts/${encodeURIComponent(filename)}/url`,
      { params: inline ? { inline: true } : {} },
    );
    return response.data;
  } catch (error: unknown) {
    if (error instanceof AxiosError && error.response?.data?.message) {
      throw new Error(error.response.data.message);
    }
    throw new Error(`Failed to get a link for ${filename}.`);
  }
};

// Only valid for a failed or cancelled run — the backend 400s with a
// human-readable message otherwise, surfaced as-is by the caller.
export const retrySequencingJobApi = async (
  jobId: string,
): Promise<ApiResponse<SubmitSequencingJobResponse>> => {
  try {
    const response = await apiClient.post(`/sequencing/jobs/${jobId}/retry`);
    return response.data;
  } catch (error: unknown) {
    if (error instanceof AxiosError && error.response?.data?.message) {
      throw new Error(error.response.data.message);
    }
    throw new Error("Failed to retry this run.");
  }
};

export const getNcbiPreviewApi = async (
  accession: string,
): Promise<ApiResponse<NcbiRecord>> => {
  try {
    const response = await apiClient.get("/sequencing/ncbi/preview", {
      params: { accession },
    });
    return response.data;
  } catch (error: unknown) {
    if (error instanceof AxiosError && error.response?.data?.message) {
      throw new Error(error.response.data.message);
    }
    throw new Error("Failed to fetch NCBI preview.");
  }
};

// Population analysis: the finished runs that can be compared (one per
// sample, newest first), each with its place, collection date and, when it
// can't be picked, the reason.
export const getPopulationRunsApi = async (filters?: {
  workspaceId?: string;
}): Promise<ApiResponse<PopulationRun[]>> => {
  try {
    const response = await apiClient.get(
      "/sequencing/population-analysis/runs",
      { params: filters || {} },
    );
    return response.data;
  } catch (error: unknown) {
    if (error instanceof AxiosError && error.response?.data?.message) {
      throw new Error(error.response.data.message);
    }
    throw new Error("Failed to load VCFs for population analysis.");
  }
};

// Compares the selected runs. POST only because the id list can be long;
// nothing is saved.
export const runPopulationAnalysisApi = async (payload: {
  jobIds: string[];
  workspaceId?: string;
}): Promise<ApiResponse<PopulationAnalysisResult>> => {
  try {
    const response = await apiClient.post(
      "/sequencing/population-analysis/run",
      payload,
    );
    return response.data;
  } catch (error: unknown) {
    if (error instanceof AxiosError && error.response?.data?.message) {
      throw new Error(error.response.data.message);
    }
    throw new Error("Failed to run the population analysis.");
  }
};
