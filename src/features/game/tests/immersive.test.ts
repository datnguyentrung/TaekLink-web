import { describe, expect, it } from 'vitest';
import { detectBrowserCapabilitiesFromEnv } from '../immersive/capabilities';
import { classifyViewportMetrics } from '../immersive/ViewportObserver';

describe('Immersive Mobile Web Capabilities & Viewport Classification', () => {
  it('allows fullscreen on iPad when the browser exposes a working API', () => {
    const caps = detectBrowserCapabilitiesFromEnv({
      userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X) AppleWebKit/605.1.15 Version/18.0 Safari/605.1.15',
      platform: 'MacIntel', maxTouchPoints: 5, fullscreenEnabled: true,
      hasRequestFullscreen: true, hasVisualViewport: true, isCoarsePointer: true,
    });
    expect(caps.isIOSWebKit).toBe(true);
    expect(caps.supportsFullscreen).toBe(true);
    expect(caps.strategy).toBe('SCROLL_ASSISTED');
  });

  it('selects SCROLL_ASSISTED for iPhone Safari (no standard Fullscreen API)', () => {
    const caps = detectBrowserCapabilitiesFromEnv({
      userAgent:
        'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1',
      platform: 'iPhone',
      maxTouchPoints: 5,
      fullscreenEnabled: false,
      hasRequestFullscreen: false,
      hasVisualViewport: true,
      isCoarsePointer: true,
    });
    expect(caps.isIOSWebKit).toBe(true);
    expect(caps.supportsFullscreen).toBe(false);
    expect(caps.isInAppWebView).toBe(false);
    expect(caps.strategy).toBe('SCROLL_ASSISTED');
  });

  it('keeps native swipe-to-collapse on Android Chrome even when fullscreen is supported', () => {
    const caps = detectBrowserCapabilitiesFromEnv({
      userAgent:
        'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36',
      platform: 'Linux armv8l',
      maxTouchPoints: 5,
      fullscreenEnabled: true,
      hasRequestFullscreen: true,
      hasVisualViewport: true,
      isCoarsePointer: true,
    });
    expect(caps.isIOSWebKit).toBe(false);
    expect(caps.supportsFullscreen).toBe(true);
    expect(caps.strategy).toBe('SCROLL_ASSISTED');
  });

  it('selects SAFE_VIEWPORT_ONLY for In-App WebViews (Zalo / Facebook / Android wv)', () => {
    const zalo = detectBrowserCapabilitiesFromEnv({
      userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Zalo/24.0',
      platform: 'iPhone',
      maxTouchPoints: 5,
      fullscreenEnabled: false,
      hasRequestFullscreen: false,
      hasVisualViewport: true,
      isCoarsePointer: true,
    });
    expect(zalo.isInAppWebView).toBe(true);
    expect(zalo.strategy).toBe('SAFE_VIEWPORT_ONLY');
  });

  it('keeps Android swipe mode with a mouse attached and desktop fullscreen optional', () => {
    const environment = { platform: 'Linux', maxTouchPoints: 0, fullscreenEnabled: true, hasRequestFullscreen: true, hasVisualViewport: true, isCoarsePointer: false };
    expect(detectBrowserCapabilitiesFromEnv({ ...environment, userAgent: 'Mozilla/5.0 (Linux; Android 14) Chrome/126.0.0.0' }).strategy).toBe('SCROLL_ASSISTED');
    expect(detectBrowserCapabilitiesFromEnv({ ...environment, userAgent: 'Mozilla/5.0 (Windows NT 10.0) Chrome/126.0.0.0' }).strategy).toBe('FULLSCREEN_WITH_SCROLL_FALLBACK');
  });

  it('differentiates toolbar collapse/expand from virtual keyboard resize', () => {
    const initial = classifyViewportMetrics({
      innerWidth: 393,
      innerHeight: 710,
      visualWidth: 393,
      visualHeight: 710,
      minObservedHeight: 710,
      maxObservedHeight: 710,
      activeInputFocused: false,
    });
    expect(initial.toolbarState).toBe('EXPANDED');
    expect(initial.keyboardOpen).toBe(false);

    const collapsed = classifyViewportMetrics({
      innerWidth: 393,
      innerHeight: 783,
      visualWidth: 393,
      visualHeight: 783,
      minObservedHeight: 710,
      maxObservedHeight: 783,
      activeInputFocused: false,
    });
    expect(collapsed.toolbarState).toBe('COLLAPSED');
    expect(collapsed.keyboardOpen).toBe(false);

    const expanded = classifyViewportMetrics({
      innerWidth: 393,
      innerHeight: 710,
      visualWidth: 393,
      visualHeight: 710,
      minObservedHeight: 710,
      maxObservedHeight: 783,
      activeInputFocused: false,
    });
    expect(expanded.toolbarState).toBe('EXPANDED');
    expect(expanded.keyboardOpen).toBe(false);

    const keyboard = classifyViewportMetrics({
      innerWidth: 393,
      innerHeight: 783,
      visualWidth: 393,
      visualHeight: 460,
      minObservedHeight: 710,
      maxObservedHeight: 783,
      activeInputFocused: true,
    });
    expect(keyboard.keyboardOpen).toBe(true);
    expect(keyboard.keyboardOffset).toBe(323);
  });
});
