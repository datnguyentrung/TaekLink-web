# TaekLink Game — Requirement Traceability Matrix (GDD V6.0)

| GDD Section | Requirement | Implementation Target |
|---|---|---|
| Ch.01–02 | 6 Daily Mission groups, 100pt bar, 20/40/60/100 milestones, 450 G/day cap | `missions.json`, `GameMissionAssessmentService.java`, `MissionsScreen.tsx` |
| Ch.02 | 24 Movement templates V01–V24, P0/P1/P2/PAUSE profiles | `missions.json`, `AiCameraScreen.tsx` (flag OFF) |
| Ch.03 / App.A / C06 | 100 concepts × 3 + 12 app = 312 questions, server-only answers | `questions.json`, `QuizScreen.tsx`, `GameMissionAssessmentService.java` |
| Ch.04 / C04 | 6-axis Commander radar (null="Chưa đánh giá", game baseline 20), Source A/B | `CommanderScreen.tsx`, `GameFormulaMath.java` |
| Ch.05 / C05 | G/J/ST/NL/XP, ST cap 100 (+1/360s), max 2 potions/day, immutable ledger, Attendance J cap 2/wk, Account Level `100 + 25*(L-1)` (cap 50, 34,300 XP, cosmetic titles, no stats) | `docs/TaekLink_Game_GDD_v6_Production.docx`, `account-level.ts`, `GameAccountProgression.java`, `GameProfileEconomyService.java`, `V71__taeklink_game_foundation.sql`, `PlayerHUD`, `CommanderScreen.tsx`, `BattleResultScreen.tsx` |
| Ch.06 | 9 Companions H01–H09, 2 front / 2 back, H02 Guard Link 30%, C11 Taunt | `companions.json`, `GameCombatEngine.java`, `FormationScreen.tsx` |
| Ch.07 | 24 Equipment E01–E24, 6 sets, 7 rarities, 70 monotonic levels, RateBP formula | `equipment.json`, `GameFormulaMath.java`, `EquipmentScreen.tsx` |
| Ch.08 / C07 | 36 Cards C01–C36, Deck 12 unique (≥3 T, ≥2 P/H), 3 presets, NL=3, Reroll, Anti-repeat | `cards.json`, `GameCombatEngine.java`, `DeckBuilderScreen.tsx` |
| Ch.09 | Server-authoritative Combat Engine, HMAC-SHA256 RNG, centi-stat fixed-point, simultaneous KO→WIN | `GameCombatEngine.java`, `HmacDeterministicRng.java` |
| Ch.10 | 30 Campaign stages S01–S30, 3 chapters, Standard/Friendly, stars, C13/C19/C25 boss drops | `campaign.json`, `CampaignMapScreen.tsx`, `BattleScreen.tsx` |
| Ch.11 | 12 Monthly Bosses B01–B12, D1/D2/D3, 3 attempts/day, unique period/diff rewards | `monthly-bosses.json`, `MonthlyBossScreen.tsx` |
| Ch.12–13 | Shop S01–S12, 28 Achievements, Tower 10 floors, Weekly W1–W4, Opt-in Leaderboard, P2 OFF | `shop.json`, `achievements.json`, `endgame.json`, `ShopScreen.tsx`, `TowerScreen.tsx` |
| Ch.14 | 48 UI screens U01–U48, portrait-first `100dvh`, 320×500–430×800 | `src/features/game/screens/`, `GameLayout.tsx` |
| Ch.15 / App.D–E | PixiJS 8, 26 actions A01–A26, Animation FSM, Timeline, 3-layer Parallax, Pooled VFX, Audio | `src/features/game/{assets,animation,timeline,rendering,vfx,audio}/` |
| Ch.16–18 | REST + WS `/game/battle`, writer lease, seq/version, Parent 20m/30m policy, Admin console | `GameBattleWebSocketHandler.java`, `ParentDashboardScreen.tsx`, `AdminConsoleScreen.tsx` |
| Ch.19 / C18 / D24 | Unit, Property (`fast-check`), E2E (Playwright), Security & Release Gates | `src/features/game/tests/`, `tests/e2e/game.spec.ts`, `GameCombatEngineTest.java` |
