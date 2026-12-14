# TaekLink Game — Immersive Mobile Web Experience (Non-PWA)

## 1. Audit Summary (Root Causes Before Implementation)

1. `index.html` lacked `viewport-fit=cover`, preventing `env(safe-area-inset-*)` from reclaiming notch/home-indicator areas on iOS Safari and notched Android devices.
2. `src/styles/reset.scss` locked `html, body, #root { height: 100%; }`, and `GameLayout.tsx` used `height: 100dvh; overflow: hidden;` inside a `100%`-tall root, preventing document-level scroll chaining so mobile Safari/Chrome could not auto-collapse the address bar on swipe.
3. `GameLayout.tsx` had no centralized `visualViewport` listener (`--game-vh`, `--game-keyboard-offset`) and no `Fullscreen API` controller with `{ navigationUI: "hide" }`.

## 2. Options Comparison

| Criteria | A: Native Auto-collapse | B: Scroll-assisted Sticky | C: Fullscreen API | D: Edge Gesture | **E: Hybrid (Selected)** |
| --- | --- | --- | --- | --- | --- |
| iOS Safari | Partial (needs >100vh doc) | Works with `sticky` shell | Unsupported on iPhone | Native OS/Browser | **Scroll-assisted + `visualViewport`** |
| Android Chrome | Works | Works | Best (`navigationUI: "hide"`) | Native OS/Browser | **Fullscreen on 1st tap + Scroll fallback** |
| In-App WebView | N/A | N/A | Often blocked | Native | **Safe Viewport + `env()`** |
| Gameplay impact | Low | Zero layout shift if `sticky` | Zero | Zero | **Zero (swipe cue hidden during `BATTLE`; scroll-assist preserved)** |

## 3. Architecture

- `src/features/game/immersive/capabilities.ts`: Feature detection (`requestFullscreen`, `fullscreenEnabled`, `visualViewport`, `pointer: coarse`, iOS WebKit, In-App WebView).
- `src/features/game/immersive/ViewportObserver.ts`: rAF-batched `visualViewport` + `resize` + `orientationchange` observer setting `--game-vh`, `--game-vw`, `--game-keyboard-offset`.
- `src/features/game/immersive/FullscreenController.ts`: One-shot first-gesture fullscreen activation on `document.documentElement` (`navigationUI: "hide"`), respecting manual user exit (`userExitedFullscreen`), plus `toggleFullscreen()`.
- `src/features/game/immersive/useGameImmersive.ts`: Root context provider (`GameImmersiveProvider`) managing `tk-game-immersive` body/html classes, `<meta name="theme-color" content="#020617">`, and full cleanup on unmount when leaving `/game`.
- `src/features/game/app/GameLayout.tsx`: Sticky `.game-shell` sized to `var(--game-vh, 100dvh)` inside `.tk-game-root--scroll-assist` (and `.tk-game-root--battle` during combat, preserving `window.scrollY` so the iOS Safari URL bar stays collapsed).

## 4. Real-Device Verification Checklist (iPhone & Android)

1. **iPhone Safari (P0)**: Open `/game` directly via URL -> swipe gently up on Lobby -> verify Safari URL bar collapses while `.game-shell` expands to `--game-vh` without shifting HUD/Dock. Swipe down from top edge or tap bottom bar -> verify Safari bar restores cleanly.
2. **Android Chrome (P0)**: Open `/game` -> first tap enters Fullscreen (`navigationUI: "hide"`). Swipe down from top edge to exit -> verify game does NOT force fullscreen back on; verify manual toggle in Settings (`U43_SETTINGS`) works.
3. **Scrollable Screens (`U05_MISSIONS`, `U18_CARDS`, `U35_SHOP`)**: Scroll lists smoothly without double scrollbars; open `CardInspectorSheet` and verify pinned footer CTA stays above home indicator.
4. **Leave `/game`**: Navigate back to `/chat` or `/login` -> verify `tk-game-immersive`, `--game-vh`, and `#020617` `theme-color` are cleanly removed.
