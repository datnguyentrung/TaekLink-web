import { envConfig } from './env.config';

export const apiConfig = {
  javaBaseUrl: envConfig.javaApiUrl,
  timeoutMs: envConfig.apiTimeoutMs,
  headers: {
    'Content-Type': 'application/json',
    Accept: 'application/json',
  },
} as const;
