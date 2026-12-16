# TaekLink Game — Implementation Progress

| Milestone | Status | Notes |
|---|---|---|
| M0: Phase 0 Audit & Docs | DONE | GDD V6.0 extracted (2,460 lines, 140 tables); `npm audit --omit=dev` = 0 vulns; `docs/game/*.md` created |
| M1: Catalogs & Asset Pipeline | DONE | 10 GDD JSON catalogs generated (incl. 312 questions); 53 actors, 20 lossless WebP atlases, 538 clips, 30 CC0 SFX cues; AJV validator passed (0 errors) |
| M2: Java Backend (DB, Engine, REST, WS) | DONE | `V71__taeklink_game_foundation.sql` (31 tables + RLS), deterministic Combat Engine, 18 JPA entities/repos, 4 services, `GameController`, `GameBattleWebSocketHandler` (`/game/battle`), 7/7 Java tests PASS |
| M3: Frontend PixiJS 8 Engine | DONE | `PixiBattleArena`, `ActorAnimationFSM`, `FramePlayer`, `PresentationClock`, `CombatTimelineEngine`, `VfxPool`, `GameAudioDirector` + `ProceduralBgm`, `game.api.ts`, `local-combat-engine.ts`, `useGameStore.ts` |
| M4: Full UI (U01–U48) & Skills | DONE | `GameLayout`, `GameApp`, U01–U48 screens, `AiCameraModule` (flag OFF), 12 `.agents/skills/*/SKILL.md`, `/game/*` route |
| M5: Tests & Release Readiness | DONE | Vitest 29/29 PASS, Java 7/7 PASS, `npm run build` PASS, `eslint src/features/game` PASS, Playwright E2E 3/3 PASS |
