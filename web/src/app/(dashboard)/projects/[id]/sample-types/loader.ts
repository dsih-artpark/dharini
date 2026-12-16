import { AxiosError } from "axios";
import apiClient from "@/src/libs/apiClient";
import type { ApiResponse } from "@/src/types/global";
import type { SampleType, SampleTypeStatus } from "@/src/types/sample";

export interface ProjectSampleTypeInput {
  name: string;
  surveillanceType: string;
  emojiIcon?: string;
  abbreviation?: string;
  diseaseShortNames?: string[];
  status?: SampleTypeStatus;
}

// `canManage` says whether the caller may add or edit this project's sample
// types (project admin, workspace admin of the project's workspace, or super
// admin), so the page can hide the edit controls without a second call.
export type ProjectSampleTypesResponse = ApiResponse<SampleType[]> & {
  canManage?: boolean;
};

const toError = (error: unknown, fallback: string): Error => {
  if (error instanceof AxiosError && error.response?.data?.message) {
    return new Error(error.response.data.message);
  }
  return new Error(fallback);
};

export const getProjectSampleTypesApi = async (
  projectId: string,
  params: { includeInactive?: boolean } = {},
): Promise<ProjectSampleTypesResponse> => {
  try {
    const response = await apiClient.get(
      `/projects/${projectId}/sample-types`,
      { params: params.includeInactive ? { includeInactive: true } : {} },
    );
    return response.data;
  } catch (error: unknown) {
    throw toError(error, "Failed to fetch sample types.");
  }
};

export const createProjectSampleTypeApi = async (
  projectId: string,
  data: ProjectSampleTypeInput,
): Promise<ApiResponse<SampleType>> => {
  try {
    const response = await apiClient.post(
      `/projects/${projectId}/sample-types`,
      data,
    );
    return response.data;
  } catch (error: unknown) {
    throw toError(error, "Failed to create sample type.");
  }
};

export const updateProjectSampleTypeApi = async (
  projectId: string,
  sampleTypeId: string,
  data: Partial<ProjectSampleTypeInput>,
): Promise<ApiResponse<SampleType>> => {
  try {
    const response = await apiClient.patch(
      `/projects/${projectId}/sample-types/${sampleTypeId}`,
      data,
    );
    return response.data;
  } catch (error: unknown) {
    throw toError(error, "Failed to update sample type.");
  }
};

// Names other projects in the same workspace already use, offered while
// typing so the same sample type is spelled the same way everywhere (the
// comparison pages match sample types across projects by name).
export const getSampleTypeNameSuggestionsApi = async (
  projectId: string,
): Promise<ApiResponse<string[]>> => {
  try {
    const response = await apiClient.get(
      `/projects/${projectId}/sample-types/name-suggestions`,
    );
    return response.data;
  } catch (error: unknown) {
    throw toError(error, "Failed to fetch sample type name suggestions.");
  }
};

// A ready-made sample type the project can import. `added` means the project
// already has one with this name.
export interface SampleTypeImportOption {
  name: string;
  emojiIcon: string;
  diseaseShortNames: string[];
  surveillanceType: string;
  added: boolean;
}

export const getSampleTypeImportOptionsApi = async (
  projectId: string,
): Promise<ApiResponse<SampleTypeImportOption[]>> => {
  try {
    const response = await apiClient.get(
      `/projects/${projectId}/sample-types/import-options`,
    );
    return response.data;
  } catch (error: unknown) {
    throw toError(error, "Failed to fetch sample types to import.");
  }
};

export const importSampleTypesApi = async (
  projectId: string,
  names: string[],
): Promise<ApiResponse<SampleType[]>> => {
  try {
    const response = await apiClient.post(
      `/projects/${projectId}/sample-types/import`,
      { names },
    );
    return response.data;
  } catch (error: unknown) {
    throw toError(error, "Failed to import sample types.");
  }
};
