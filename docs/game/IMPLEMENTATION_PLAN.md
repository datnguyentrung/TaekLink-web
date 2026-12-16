# TaekLink Game — Implementation Plan (GDD V6.0)

- **Branch**: `feat/gamification-card-battle`
- **Frontend Repo**: `d:\TKD_Van_Quan\TaekLink-web` (React 19, TypeScript 6, Vite 8, PixiJS 8, Howler.js, Tween.js)
- **Backend Repo**: `D:\TKD_Van_Quan\ai-receptionist-web-be-java` (Spring Boot 4.0.1, Java 21, PostgreSQL/Flyway)
- **Single Source of Truth**: `docs/TaekLink_Game_GDD_v6_Production.docx`

## Phases
- **Phase 0 — Project Audit**: GDD V6.0 extraction, repo & dependency audit, asset/audio/license inventory, `docs/game/` baseline.
- **Phase 1 — Foundation**: Machine-readable catalogs + AJV validation, PixiJS atlas & manifest pipeline, Flyway `V71__taeklink_game_foundation.sql`, Java domain/repository/catalog, `/game` route & `GameLayout`.
- **Phase 2 — Vertical Battle Slice**: Server-authoritative `GameCombatEngine` (HMAC RNG, centi-stat fixed-point, 36 cards, H02 Guard Link, C11 Taunt, C08 Counter, AI A–M & B1–B3, B01–B12), REST + WebSocket `/game/battle`, PixiJS 8 4v1 battle scene.
- **Phase 3 — Asset, Animation, Audio & VFX**: 11 player atlases, 42 NPC/Boss profiles, 26 canonical actions A01–A26, Animation FSM, Timeline Engine, 3-layer Parallax, Pooled VFX, Howler + Procedural Web Audio BGM.
- **Phase 4 — Core Systems**: Commander 6-axis radar & Source A/B evidence, Companion H01–H09, Card & Deck 12, Equipment 24/6 sets/7 rarities, Economy ledger & ST regen, Daily Missions & Quiz, Attendance integration, Parent Policy & 20m/30m lease.
- **Phase 5 — Full Content**: All 11 players, 30 stages, 12 monthly bosses, 36 cards, 24 equipment, 28 achievements, Tower 10 floors, Weekly W1–W4, Shop S01–S12.
- **Phase 6 — Full UI & AI Camera**: U01–U48 responsive portrait-first screens, MediaPipe AI Camera module (feature flag OFF by default), Parent & Admin consoles.
- **Phase 7 — E2E, Balancing & Optimization**: Vitest unit + `fast-check` property tests + 180-day economy sim, Java unit tests, Playwright E2E across 320×500 / 360×620 / 430×800.
- **Phase 8 — Release Preparation**: Production build, security audit, gate report (`PASS`/`FAIL`/`BLOCKED`/`NOT_RUN`/`NEEDS_REVIEW`), rollback instructions.
