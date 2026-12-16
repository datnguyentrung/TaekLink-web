import axios from 'axios';
import { apiConfig } from '@/config/api.config';

export const javaAxiosInstance = axios.create({
  baseURL: apiConfig.javaBaseUrl,
  timeout: apiConfig.timeoutMs,
  headers: apiConfig.headers,
});

// Callers may include the version prefix already present in the configured base.
javaAxiosInstance.interceptors.request.use((request) => {
  if (/\/api\/v1\/?$/.test(request.baseURL ?? '') &&
      request.url?.startsWith('/api/v1/')) {
    request.url = request.url.slice('/api/v1'.length);
  }
  return request;
});
