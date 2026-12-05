import { create } from 'zustand';
import { STORAGE_KEYS } from '@/constants/storage.constants';
import { localStorageService } from '@/services/storage/local-storage.service';

type AppUiState = {
  isSidebarOpen: boolean;
  isSettingsModalOpen: boolean;
  isProfileModalOpen: boolean;
  isExploreModalOpen: boolean;
  backendMode: 'auto' | 'java-gateway' | 'python-direct';
  toggleSidebar: () => void;
  setSidebarOpen: (open: boolean) => void;
  setSettingsModalOpen: (open: boolean) => void;
  setProfileModalOpen: (open: boolean) => void;
  setExploreModalOpen: (open: boolean) => void;
  setBackendMode: (mode: 'auto' | 'java-gateway' | 'python-direct') => void;
};

export const useAppStore = create<AppUiState>((set) => ({
  isSidebarOpen: localStorageService.get<boolean>(STORAGE_KEYS.SIDEBAR_OPEN, true),
  isSettingsModalOpen: false,
  isProfileModalOpen: false,
  isExploreModalOpen: false,
  backendMode: 'auto',

  toggleSidebar: () =>
    set((state) => {
      const next = !state.isSidebarOpen;
      localStorageService.set(STORAGE_KEYS.SIDEBAR_OPEN, next);
      return { isSidebarOpen: next };
    }),

  setSidebarOpen: (open) => {
    localStorageService.set(STORAGE_KEYS.SIDEBAR_OPEN, open);
    set({ isSidebarOpen: open });
  },

  setSettingsModalOpen: (open) => set({ isSettingsModalOpen: open }),
  setProfileModalOpen: (open) => set({ isProfileModalOpen: open }),
  setExploreModalOpen: (open) => set({ isExploreModalOpen: open }),
  setBackendMode: (backendMode) => set({ backendMode }),
}));
