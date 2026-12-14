import { createElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { GameLayout } from '../app/GameLayout';
import { useGameStore } from '../state/useGameStore';
import { PlayerHUD } from '../ui/PlayerHUD';

const immersive = vi.hoisted(() => ({
  capabilities: { strategy: 'SCROLL_ASSISTED', supportsFullscreen: true },
  isFullscreen: false,
  scrollAssistActive: true,
  toggleFullscreen: vi.fn(),
}));
vi.mock('../immersive/useGameImmersive', () => ({
  useGameImmersive: () => immersive,
  GameImmersiveProvider: ({ children }: { children: ReactNode }) => children,
}));
// Static rendering must use the seeded client fixture, not Zustand's boot-time SSR snapshot.
vi.mock('../state/useGameStore', async importOriginal => {
  const actual = await importOriginal<typeof import('../state/useGameStore')>();
  const store = actual.useGameStore;
  return { ...actual, useGameStore: Object.assign((selector?: (state: ReturnType<typeof store.getState>) => unknown) => selector ? selector(store.getState()) : store.getState(), store) };
});
const initialScreen = useGameStore.getState().screen;

afterEach(() => {
  vi.restoreAllMocks();
  immersive.capabilities.strategy = 'SCROLL_ASSISTED';
  immersive.scrollAssistActive = true;
  useGameStore.setState({ screen: initialScreen });
});

describe('Android native browser toolbar controls', () => {
  it('omits both fullscreen buttons in scroll-assisted mode despite API support', () => {
    const markup = renderToStaticMarkup(createElement(PlayerHUD));
    expect(markup).not.toContain('aria-label="Toàn màn hình"');
    expect(markup).not.toContain('aria-label="Thoát toàn màn hình"');
    expect(markup).toContain('aria-label="Cài đặt"');
  });
  it('retains the explicitly requested fullscreen control on desktop', () => {
    immersive.capabilities.strategy = 'FULLSCREEN_WITH_SCROLL_FALLBACK';
    expect(renderToStaticMarkup(createElement(PlayerHUD))).toContain('aria-label="Toàn màn hình"');
  });
});

describe('Battle scroll-assist preservation', () => {
  it('keeps tk-game-root--scroll-assist alongside tk-game-root--battle when scrollAssistActive is true', () => {
    useGameStore.setState({ screen: 'U28_BATTLE' });
    immersive.scrollAssistActive = true;

    const markup = renderToStaticMarkup(createElement(GameLayout, null, createElement('div', null, 'battle')));
    expect(markup).toContain('tk-game-root--scroll-assist');
    expect(markup).toContain('tk-game-root--battle');
    expect(markup).not.toContain('rpg-edge-swipe-cue');
  });

  it('applies only tk-game-root--battle when scrollAssistActive is false', () => {
    useGameStore.setState({ screen: 'U28_BATTLE' });
    immersive.scrollAssistActive = false;

    const markup = renderToStaticMarkup(createElement(GameLayout, null, createElement('div', null, 'battle')));
    expect(markup).toContain('tk-game-root--battle');
    expect(markup).not.toContain('tk-game-root--scroll-assist');
  });
});
