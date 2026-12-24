import { javaHttpClient } from '@/services/http/http.client';
import type {
  AccountDeletionRequestDetail,
  AccountDeletionRequestSummary,
  ListDeletionRequestsParams,
  PageResponse,
  ResolveDeletionExceptionPayload,
} from '../types/account-deletion.types';
import { normalizePageResponse } from '../utils/account-deletion.utils';

const BASE_PATH = '/api/v1/users/deletion-requests';

function unwrapData<T>(payload: T | { data: T }): T {
  if (payload && typeof payload === 'object' && 'data' in payload && payload.data !== undefined) {
    return (payload as { data: T }).data;
  }
  return payload as T;
}

export const accountDeletionApi = {
  async list(
    params: ListDeletionRequestsParams = {},
  ): Promise<PageResponse<AccountDeletionRequestSummary>> {
    const query: Record<string, string | number | boolean> = {
      scope: params.scope ?? 'TENANT',
      page: params.page ?? 0,
      size: params.size ?? 20,
    };
    if (params.status) {
      query.status = params.status;
    }
    if (typeof params.overdueOnly === 'boolean') {
      query.overdueOnly = params.overdueOnly;
    }

    const response = await javaHttpClient.get(BASE_PATH, { params: query });
    return normalizePageResponse<AccountDeletionRequestSummary>(
      response.data,
      params.page ?? 0,
      params.size ?? 20,
    );
  },

  async getDetail(requestId: string): Promise<AccountDeletionRequestDetail> {
    const response = await javaHttpClient.get<
      AccountDeletionRequestDetail | { data: AccountDeletionRequestDetail }
    >(`${BASE_PATH}/${encodeURIComponent(requestId)}`);
    return unwrapData(response.data);
  },

  async resolveException(
    requestId: string,
    payload: ResolveDeletionExceptionPayload,
  ): Promise<AccountDeletionRequestDetail> {
    const response = await javaHttpClient.post<
      AccountDeletionRequestDetail | { data: AccountDeletionRequestDetail }
    >(`${BASE_PATH}/${encodeURIComponent(requestId)}/resolve-exception`, payload);
    return unwrapData(response.data);
  },
};
