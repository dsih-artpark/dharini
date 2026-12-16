import { AxiosError } from "axios";
import apiClient from "@/src/libs/apiClient";
import type { ApiResponse } from "@/src/types/global";
import {
  ProjectComparisonData,
  SiteComparisonData,
  SampleTypeComparisonData,
} from "@/src/types/statistics";
import { withSampleTypeName } from "@/src/utils/sample-type-params";

export const getProjectComparisonApi = async (params: {
  workspaceId?: string;
  projectId?: string[];
  diseaseId?: string | string[];
  sampleTypeId?: string | string[];
  stateId?: string | string[];
  districtId?: string | string[];
  startDate?: string;
  endDate?: string;
}): Promise<ApiResponse<ProjectComparisonData>> => {
  try {
    const response = await apiClient.get(`/statistics/project-comparison`, {
      params: withSampleTypeName(params),
    });
    return response.data;
  } catch (error: unknown) {
    if (error instanceof AxiosError && error.response?.data?.message) {
      throw new Error(error.response.data.message);
    }
    throw new Error("Failed to fetch project comparison statistics.");
  }
};

export const getSiteComparisonApi = async (params: {
  projectId?: string;
  site1Id: string;
  site2Id: string;
  sampleTypeId?: string | string[];
  startDate?: string;
  endDate?: string;
}): Promise<ApiResponse<SiteComparisonData>> => {
  try {
    const response = await apiClient.get(`/statistics/site-comparison`, {
      params: withSampleTypeName(params),
    });
    return response.data;
  } catch (error: unknown) {
    if (error instanceof AxiosError && error.response?.data?.message) {
      throw new Error(error.response.data.message);
    }
    throw new Error("Failed to fetch site comparison statistics.");
  }
};

export const getSampleTypeComparisonApi = async (params: {
  workspaceId?: string;
  projectId?: string;
  // Name keys from /statistics/project-sample-types, not sample type ids.
  sampleType1Name: string;
  sampleType2Name: string;
  siteId?: string | string[];
  stateId?: string | string[];
  startDate?: string;
  endDate?: string;
}): Promise<ApiResponse<SampleTypeComparisonData>> => {
  try {
    const response = await apiClient.get(`/statistics/sample-type-comparison`, {
      params,
    });
    return response.data;
  } catch (error: unknown) {
    if (error instanceof AxiosError && error.response?.data?.message) {
      throw new Error(error.response.data.message);
    }
    throw new Error("Failed to fetch sample type comparison statistics.");
  }
};
