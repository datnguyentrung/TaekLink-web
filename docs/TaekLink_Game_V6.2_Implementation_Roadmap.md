# TaekLink Game — V6.2 Implementation Roadmap

**Date:** 2026-12-14  
**Scope:** Full E2E upgrade from V6.0 to V6.2 Production (`D:\TKD_Van_Quan\TaekLink-web`)

---

## Dependency-Ordered Phases

### Phase A — Foundation: Curves, Deck Rules, Catalogs & Compiler (No UI Dependencies)
1. `src/features/game/progression/curve.v62.ts`: Companion `g(L)` rational growth & Card `[1.00, 1.08, 1.12, 1.16, 1.20]` factors.
2. `src/features/game/progression/deck-rules.v62.ts`: Progressive deck bounds (`3 → 4 → 5–6 → 6–8 → 8–10 → 10–12`), legacy grandfathering, suggested deck builder, and `FIRST_CLEAR_GRANTS_V62`.
3. `src/features/game/catalog/data/encounters.v62.json` & `eventBosses.v62.json`: Full 30-stage & 12-boss × D1/D2/D3 V6.2 encounter definitions.
4. Sync `campaign.json`, `monthly-bosses.json`, `shop.json` (`STARTER_C03`), `companions.json`, `cards.json`, and `card-effects.ts`.
5. `src/features/game/catalog/compiler.v62.ts`: Build-time/test-time catalog validator & hash generator.

### Phase B — Combat Engine, EncounterDirector & HandDirector
1. Extend `src/features/game/contracts/game.types.ts` with V6.2 battle snapshot, intent, and event types.
2. Implement `src/features/game/combat/HandDirector.ts` (C07 base draw + I07 Counter Opportunity + reroll guard).
3. Implement `src/features/game/combat/EncounterDirector.ts` (I08 turn-start priority, phase latch, pending ARM/MARK/RELEASE, INT(x) interrupt, SHELL/EXPOSURE, COUNTER_STANCE, STUN_NEXT, HEAT/RAGE, REBIRTH, HEAL cap).
4. Upgrade `src/features/game/combat/local-combat-engine.ts` + add `createLabBattleSnapshot` for all 6 `LAB-*` Training Lab fixtures.

### Phase C — GuideDirector, FTUE F62, Journey J01–06, Store & V6.0→V6.2 Migration
1. Create `src/features/game/guide/ftue.v62.json` & `src/features/game/guide/GuideDirector.ts` (`F62.01–13`, `J01–06`, `S01–30` / `B01–12` mastery & hints).
2. Upgrade `src/features/game/state/useGameStore.ts`:
   - V6.2 fresh bootstrap (`500G/0J/100ST/2 shards`, `H01/H02/CH`, `C01/C04/C05`, empty deck draft).
   - V6.0 → V6.2 migration (`schemaVersion: 62`, active battle persistence, zero duplicate grants).
   - `AUTO_CREDIT` daily milestones, `STARTER_C03` purchase, progressive `saveDeck` & `saveFormation`, `LAB` mode, `DEMO_DONE` isolation.

### Phase D — UI/UX Integration, GuideOverlay, Boss HUD & Mobile Responsive CSS
1. `src/features/game/components/GuideOverlay.tsx`: Non-blocking TBot `GuideBubble` + `SpotlightOverlay` with safe exits.
2. `OnboardingHubScreens.tsx`: `F62.01–02` welcome/gift, compact Hub `Hành trình tân thủ` (`J01–06`), `Phòng tập` (`LAB-*`), batched `UnlockNotice`.
3. `CommanderTeamScreens.tsx` & `CardsEquipScreens.tsx`: Tap-to-place formation, progressive deck counter/quota, V6.2 upgrade previews & dummy comparison, free Demo triggers.
4. `BattleScreens.tsx`, `CombatTimelineEngine.ts`, `PixiBattleArena.ts`, `VfxPool.ts`: Boss HP phase segments, separate Shield bar, Exposure badge, Heat/Rage gauge, Vietnamese Intent Telegraph, soft contextual hint bubble, post-S01 quick-setup (`F62.11–12`), context-accurate loss recovery.
5. `CampaignEconomyAdminScreens.tsx` & `MissionsQuizScreens.tsx`: Starter Shop `C03`, V6.2 Monthly Bosses, AUTO_CREDIT daily progress.
6. `styles/game.scss`: Zero horizontal scroll across `320×500`, `375×812`, `430×800`.

### Phase E — Verification, Simulation & Documentation
1. Golden fixtures `G62-01..14` + compiler + migration + FTUE unit tests (`v62-golden-fixtures.test.ts`).
2. 300-seed deterministic simulation (`v62-simulation.test.ts`) + economy regression.
3. Playwright E2E (`tests/e2e/game.spec.ts`) covering all 10 user journeys + zero horizontal scroll across 3 mobile viewports.
4. Typecheck, production build, ESLint, and final deliverables (`Requirement_Traceability.md`, `Balance_And_Test_Report.md`, `Implementation_Report.md`).
