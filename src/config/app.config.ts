import { envConfig } from './env.config';

export const appConfig = {
  name: envConfig.appName,
  shortName: 'TaekLink',
  assistantName: 'TBot',
  assistantSubtitle: 'Trợ lý AI Lễ tân & Tri thức Võ đường',
  version: '1.0.0',
  defaultLocale: 'vi-VN',
} as const;
