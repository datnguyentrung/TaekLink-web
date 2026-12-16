# TaekLink Game — Test Report

| Suite | Command | Result | Details |
|---|---|---|---|
| Catalog & Manifest AJV | `node scripts/game/validate-catalogs.mjs` | **PASS** | 0 errors (53 actors, 20 atlases, 538 clips, 30 SFX cues, 312 questions, 70 monotonic equipment levels) |
| Java Backend (`*Game*`) | `.\mvnw.cmd test -Dtest="*Game*"` (JDK 25) | **PASS** | **7/7** tests passed (`GameCombatEngineTest`: 4/4, `GameEconomyServiceTest`: 3/3) |
| Vitest Unit & Property | `npm run test:unit` | **PASS** | **29/29** tests passed (22 support + 7 game-engine incl. `fast-check` & 180-day sim) |
| TypeScript & Vite Build | `npm run build` | **PASS** | `tsc -b && vite build` exited 0 (`GameApp` chunk: 171.20 kB gzip) |
| ESLint (Game Module) | `npx eslint src/features/game` | **PASS** | 0 errors, 0 warnings |
| Playwright E2E | `npx playwright test --config=playwright.game.config.ts` | **PASS** | **3/3** passed (`360x620`, `320x500`, `430x800` viewports; note: unauthenticated `/game` redirects to `/login` via `AuthGuard`) |
