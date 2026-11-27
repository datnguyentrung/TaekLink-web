export const loggerService = {
  info(message: string, meta?: Record<string, unknown>) {
    if (import.meta.env.DEV) {
      console.info(`[TaekLink] ${message}`, meta ?? '');
    }
  },
  warn(message: string, meta?: Record<string, unknown>) {
    console.warn(`[TaekLink] ${message}`, meta ?? '');
  },
  error(message: string, error?: unknown) {
    console.error(`[TaekLink] ${message}`, error ?? '');
  },
};
