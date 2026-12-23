export const ROUTES = {
  ROOT: '/',
  GAME: '/game',
  LOGIN: '/login',
  AUTH_CALLBACK: '/auth/callback',
  CONTEXT_SELECT: '/context/select',
  TENANT_ROOT: '/:tenantPath',
  TENANT_CHAT_SESSION: '/:tenantPath/c/:sessionId',
  TENANT_KNOWLEDGE_CATALOG: '/:tenantPath/knowledge',
  TENANT_KNOWLEDGE_FORM: '/:tenantPath/knowledge/forms/:formType',
  TENANT_KNOWLEDGE_WORKBENCH: '/:tenantPath/knowledge/workbench',
  TENANT_SETTINGS: '/:tenantPath/settings',
  TKD: '/tkd',
  TKD_ROOM: (roomCode: string) => `/tkd/${roomCode}`,
  TKD_PRACTICE: '/tkd/practice',
  TKD_PRACTICE_ROOM: (roomCode: string) => `/tkd/practice/${roomCode}`,
  PRACTICE: '/practice',
  PRACTICE_ROOM: (roomCode: string) => `/practice/${roomCode}`,
  SUPPORT: '/support',
  SUPPORT_SPRITE_SHEET_STUDIO: '/support/sprite-sheet-studio',
  SUPPORT_MOTION_LAB: '/support/motion-lab',
  SUPPORT_POOMSAE: '/support/poomsae',
  NOT_FOUND: '*',
} as const;

export const tenantRoutes = {
  root: (tenantPath: string) => `/${tenantPath}`,
  chatSession: (tenantPath: string, sessionId: string) => `/${tenantPath}/c/${sessionId}`,
  knowledgeCatalog: (tenantPath: string) => `/${tenantPath}/knowledge`,
  knowledgeForm: (tenantPath: string, formType: string) =>
    `/${tenantPath}/knowledge/forms/${formType}`,
  knowledgeWorkbench: (tenantPath: string) => `/${tenantPath}/knowledge/workbench`,
  settings: (tenantPath: string) => `/${tenantPath}/settings`,
} as const;
