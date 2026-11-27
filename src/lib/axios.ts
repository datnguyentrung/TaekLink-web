import axios from 'axios';
import { apiConfig } from '@/config/api.config';

export const javaAxiosInstance = axios.create({
  baseURL: apiConfig.javaBaseUrl,
  timeout: apiConfig.timeoutMs,
  headers: apiConfig.headers,
});
