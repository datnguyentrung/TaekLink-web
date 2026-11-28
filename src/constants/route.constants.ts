export const ROUTES = {
  CHAT: '/',
  CHAT_SESSION: '/c/:sessionId',
  LOGIN: '/login',
  AUTH_CALLBACK: '/auth/callback',
  CONTEXT_SELECT: '/context/select',
  KNOWLEDGE_CATALOG: '/knowledge',
  KNOWLEDGE_FORM: '/knowledge/forms/:formType',
  KNOWLEDGE_WORKBENCH: '/knowledge/workbench',
  SETTINGS: '/settings',
  NOT_FOUND: '*',
} as const;
