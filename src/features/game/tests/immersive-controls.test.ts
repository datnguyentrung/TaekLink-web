import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PlayerHUD } from '../ui/PlayerHUD';

const immersive = vi.hoisted(() => ({
  capabilities: { strategy: 'SCROLL_ASSISTED', supportsFullscreen: true },
  isFullscreen: false,
  toggleFullscreen: vi.fn(),
}));
vi.mock('../immersive/useGameImmersive', () => ({ useGameImmersive: () => immersive }));
afterEach(() => { immersive.capabilities.strategy = 'SCROLL_ASSISTED'; });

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
