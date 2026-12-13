# TaekLink Game — Release Readiness & Gates

## Security Audit (`npm audit`)
- `npm audit --omit=dev`: **0 vulnerabilities**
- `npm audit` (incl. devDependencies): **5 vulnerabilities** (1 critical, 3 moderate, 1 low). `npm audit fix --force` was NOT run.

## Release Gates (G1–G8 & G-ART01–G-ART07)
| Gate | Status | Notes |
|---|---|---|
| G1 Catalog | **PASS** | `validate-catalogs.mjs` passed with 0 errors; all 10 catalogs & 8 manifests verified |
| G2 Combat | **PASS (Unit/PBT)** | Java `GameCombatEngineTest` (4/4) & Vitest `fast-check` (200+50 runs) PASS; 1,000-seed full-matrix soak `NOT_RUN` |
| G3 Economy | **PASS (Unit/Sim)** | Java `GameEconomyServiceTest` (3/3) & 180-day sim PASS; concurrent DB load test `NOT_RUN` |
| G4 CV (AI Camera) | **NOT_RUN (Flag OFF)** | `aiCameraEnabled` defaults to `false`; requires ≥200 real consent sessions + 2 coach ground truth |
| G5 UX/Asset | **PARTIAL (E2E PASS)** | Chromium E2E 3/3 PASS (`320x500`, `360x620`, `430x800`); real iOS Safari / Android Chrome device testing `NOT_RUN` |
| G6 Realtime | **NOT_RUN (Load)** | `/game/battle` WS handler & client implemented; 30/100/300 concurrent WS load test `NOT_RUN` |
| G7 Safety/Privacy | **NEEDS_REVIEW** | Zero raw video storage, parent 20m/30m policy & RLS implemented; legal/data-protection sign-off pending |
| G8 Pilot | **NOT_RUN** | Requires 4-week baseline + 4-week voluntary pilot |
| G-ART01..07 | **NEEDS_REVIEW** | 20 lossless WebP atlases & 30 CC0 SFX cues built; `A07_dodge` / `A12_roundhouse_kick` & 144 alpha frames flagged for coach/human review |
