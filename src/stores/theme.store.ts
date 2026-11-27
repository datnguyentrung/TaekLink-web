import { create } from 'zustand';
import { STORAGE_KEYS } from '@/constants/storage.constants';
import { localStorageService } from '@/services/storage/local-storage.service';
import type { ThemeMode } from '@/types/common.types';

type ThemeState = {
  theme: ThemeMode;
  setTheme: (theme: ThemeMode) => void;
  toggleTheme: () => void;
};

const initialTheme = localStorageService.get<ThemeMode>(STORAGE_KEYS.THEME_MODE, 'light');

export const useThemeStore = create<ThemeState>((set) => ({
  theme: initialTheme,
  setTheme: (theme) => {
    localStorageService.set(STORAGE_KEYS.THEME_MODE, theme);
    if (typeof document !== 'undefined') {
      document.documentElement.setAttribute('data-theme', theme);
    }
    set({ theme });
  },
  toggleTheme: () =>
    set((state) => {
      const next: ThemeMode = state.theme === 'dark' ? 'light' : 'dark';
      localStorageService.set(STORAGE_KEYS.THEME_MODE, next);
      if (typeof document !== 'undefined') {
        document.documentElement.setAttribute('data-theme', next);
      }
      return { theme: next };
    }),
}));
