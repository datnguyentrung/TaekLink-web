import { useEffect } from 'react';
import { useSpriteStudioStore } from '../state/useSpriteStudioStore';

function isTextEditingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return (
    tag === 'INPUT' ||
    tag === 'TEXTAREA' ||
    tag === 'SELECT' ||
    target.isContentEditable
  );
}

export function useStudioShortcuts() {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (isTextEditingTarget(e.target)) return;
      const state = useSpriteStudioStore.getState();
      const mod = e.ctrlKey || e.metaKey;

      if (mod && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) {
          state.redo();
        } else {
          state.undo();
        }
        return;
      }

      if (mod && e.key.toLowerCase() === 'a') {
        if (state.frames.length > 0 && state.activeRightTab === 'FRAMES') {
          e.preventDefault();
          state.selectAllFrames();
        }
        return;
      }

      if (e.key === 'Escape') {
        if (state.selectedRegionId) {
          state.setSelectedRegionId(null);
        } else if (state.selectedFrameIds.length > 0) {
          state.clearFrameSelection();
        }
        return;
      }

      if (e.key === 'Delete' || e.key === 'Backspace') {
        if (state.sliceMode === 'MANUAL' && state.selectedRegionId) {
          e.preventDefault();
          state.deleteManualRegion(state.selectedRegionId);
        }
        return;
      }

      if (e.code === 'Space' && state.activeRightTab === 'ANIMATIONS') {
        e.preventDefault();
        state.setIsPlaying(!state.isPlaying);
        return;
      }

      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        if (state.frames.length === 0) return;
        const currIdx = state.frames.findIndex((f) => f.id === state.activeFrameId);
        const delta = e.key === 'ArrowRight' ? 1 : -1;
        const nextIdx =
          currIdx === -1
            ? 0
            : (currIdx + delta + state.frames.length) % state.frames.length;
        state.selectFrame(state.frames[nextIdx].id, 'SINGLE');
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);
}
