export const i18n = {
  locale: 'vi-VN',
  t(key: string, fallback?: string): string {
    return fallback ?? key;
  },
};
