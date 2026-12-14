# TaekLink Game — V6.2 Balance & Test Report

**Date:** 2026-12-14  
**Engine Version:** `encounterVersion: 62`, `progressionCurveVersion: 62`  
**Automated Verification:** `npm run test:unit` (12 files, 118 tests PASS) · `npx playwright test --config playwright.game.config.ts` (4/4 PASS)

---

## 1. Golden Fixtures Verification (`G62-01` – `G62-14`)

All 14 arithmetic and state-machine golden fixtures defined in GDD Appendix `I17-A` were executed against the deterministic TypeScript combat engine (`src/features/game/tests/v62-golden-fixtures.test.ts`):

| Fixture ID | Scenario | Expected Result | Observed Result | Status |
|---|---|---|---|---|
| `G62-01` | S01 CH 180 ATK + C01 vs DEF 15 (no RNG) | `187` damage | `187` damage | **PASS** |
| `G62-02` | `LAB-SHIELD` H02 C04 vs 150 ATK | `127` shield, `77` absorbed, HP `850` | `127` shield, `77` absorbed, HP `850` | **PASS** |
| `G62-03` | `LAB-HEAL` CH 430/650 + C05 Lv1 | `130` healed → HP `560` | `130` healed → HP `560` | **PASS** |
| `G62-04` | `LAB-BUFF` H03 C09→CH + CH C01 vs DEF 50 | `172` damage + H03 basic | `172` damage + H03 basic | **PASS** |
| `G62-05` | S10 INT `311` threshold | Cancel pending, queue REC | `INTERRUPTED` emitted, `pending=null` | **PASS** |
| `G62-06/07` | S20 `SHELL(0.10)` `240` + C24 `BREAK` + evade | Shell breaks before evade, `exposure` active | `SHELL_BROKEN`, `exposureUntilRound >= 2` | **PASS** |
| `G62-08` | B10 D3 HP `3500` heal budget | `420` (12% cap) | `healBudgetMax === 420` | **PASS** |
| `G62-09` | B03 D3 killed before rebirth release | Instant `WIN`, no revive | `outcome === 'WIN'`, no enemy heal | **PASS** |
| `G62-10` | S30 Heat `80 → 100` | Arms next turn, releases, resets `0` | Verified across 3 turns | **PASS** |
| `G62-11` | Phase crossing while armed | Phase latches, pending releases, then clears | `phaseIndex === 1`, `pending === null` | **PASS** |
| `G62-12` | H02 Lv2 & C01 Lv2 vs DEF 50 | `886/67/32` (`25.92` ATK); `155` dmg | Exact match (`886/67/32`, `2592`, `155`) | **PASS** |
| `G62-13` | CO Draw (`DEFEND_SINGLE`) | Injects `C04`, keeps `>=1 T`, no dupes | `C04` injected, 3 unique cards | **PASS** |
| `G62-14` | B02 D3 `FREEZE` on-hit | Applies `STUN_NEXT`, skips next action | `STUN_CONSUMED` emitted on round 2 | **PASS** |

---

## 2. Deterministic 300-Seed Simulation (`I17-D/E`)

Executed in `src/features/game/tests/v62-simulation.test.ts` with `DeterministicPrng` (`300` independent seeds per cell, Wilson 95% confidence intervals).

### 2.1 Campaign Milestones (300 seeds/cell)

| Stage | Policy | Radar / Build | Win Rate | Wilson 95% CI | Timeouts | Median Round | P90 Round |
|---|---|---|---|---|---|---|---|
| `S01` Mầm Gió | `INTENT` | Radar 20 · Starter 3-card · Lv1 | **100.0%** (300/300) | `98.7% – 100.0%` | 0 | 2 | 2 |
| `S05` Kỵ Sĩ Lá | `INTENT` | Radar 25 · 8-card · Hero Lv2 | **100.0%** (300/300) | `98.7% – 100.0%` | 0 | 5 | 6 |
| `S10` Phong Long | `INTENT` | Radar 30 · 10-card · Hero Lv3 / Card Lv2 | **100.0%** (300/300) | `98.7% – 100.0%` | 0 | 6 | 6 |
| `S10` Phong Long | `ATTACK` | Radar 30 · 10-card · Hero Lv3 / Card Lv2 | **100.0%** (300/300) | `98.7% – 100.0%` | 0 | 6 | 6 |
| `S20` Thạch Vương | `INTENT` | Radar 45 · 12-card · Hero Lv6 / Card Lv2 | **100.0%** (300/300) | `98.7% – 100.0%` | 0 | 9 | 10 |
| `S30` Hỏa Long | `INTENT` | Radar 60 · 12-card · Hero Lv10 / Card Lv3 | **99.0%** (297/300) | `97.1% – 99.7%` | 0 | 12 | 13 |

### 2.2 Monthly Bosses `B01–B12` (`D1`, 300 seeds/boss, Radar 40, Hero Lv6, Card Lv2)

| Boss | Win Rate | Wilson 95% CI | Timeouts (Stall) | Median Round | P90 Round |
|---|---|---|---|---|---|
| `B01` Hắc Long | **100.0%** (300/300) | `98.7% – 100.0%` | 0 | 7 | 8 |
| `B02` Băng Long | **100.0%** (300/300) | `98.7% – 100.0%` | 0 | 7 | 7 |
| `B03` Hỏa Phượng | **100.0%** (300/300) | `98.7% – 100.0%` | 0 | 7 | 7 |
| `B04` Thần Hộ Vệ | **100.0%** (300/300) | `98.7% – 100.0%` | 0 | 7 | 7 |
| `B05` Lôi Hổ | **100.0%** (300/300) | `98.7% – 100.0%` | 0 | 6 | 7 |
| `B06` Vân Ưng | **100.0%** (300/300) | `98.7% – 100.0%` | 0 | 7 | 8 |
| `B07` Nguyệt Hồ | **100.0%** (300/300) | `98.7% – 100.0%` | 0 | 7 | 7 |
| `B08` Thạch Quy | **100.0%** (300/300) | `98.7% – 100.0%` | 0 | 8 | 8 |
| `B09` Kim Sư | **100.0%** (300/300) | `98.7% – 100.0%` | 0 | 7 | 7 |
| `B10` Mộc Linh | **100.0%** (300/300) | `98.7% – 100.0%` | 0 | 7 | 7 |
| `B11` Tinh Long | **100.0%** (300/300) | `98.7% – 100.0%` | 0 | 7 | 7 |
| `B12` Thiên Phượng | **100.0%** (300/300) | `98.7% – 100.0%` | 0 | 7 | 8 |

**Key Simulation Findings:**
- **Zero Stall Loops:** `0` timeouts across all `5,400` simulated battles (`18` cells × `300` seeds), confirming that V6.2 `SHELL` (`<=10–12%`) and `HEAL` (`<=12%` budget + 4-round CD) caps eliminate the V6.0 tank/heal stall bug.
- **Round Pacing:** `S01` finishes in median `2` rounds; `S05` in `5`; `S10` in `6`; `S20` in `9`; `S30` in `12`; `B01–B12 D1` in `6–8` rounds—all within GDD `I06` & `I11-A` target bands.

---

## 3. Playwright E2E & Mobile Zero-Horizontal-Scroll Results

Executed via `npx playwright test --config playwright.game.config.ts` against Vite dev server (`http://127.0.0.1:4180`):
- `320×500` FTUE `F62.01–13` happy path (Welcome → Gift → Formation → 3-card Deck → Battle Prep → S01 Battle) + zero horizontal overflow: **PASS**
- `375×812` FTUE `F62.01–13` happy path + zero horizontal overflow: **PASS**
- `430×800` FTUE `F62.01–13` happy path + zero horizontal overflow: **PASS**
- `375×812` Legacy V6.0 save migration (preserves 12-card deck, opens Hub, opens `Hành trình tân thủ & Phòng tập` sheet) + zero horizontal overflow: **PASS**

---

## 4. Items Requiring Human Playtest (`T62-26`)

Automated simulation and headless Chromium E2E verify deterministic math, state transitions, and responsive layout, **not** human comprehension or physical device ergonomics. The following require live pilot playtesting (`12–20` novice students with parent/coach consent):
1. Measuring real-world median/P90 time-to-first-hit (`<=90s`) and core FTUE completion (`90–150s`).
2. Confirming `>=80%` of novices complete formation + 3-card deck + S01 without adult intervention.
3. Confirming `>=75%` correctly apply Shield/Heal in `LAB-*` or S02/S03 without direct prompts.
4. Verifying Android Chrome / iOS Safari URL-bar collapse, safe-area insets, and 200% font scaling on physical devices.
