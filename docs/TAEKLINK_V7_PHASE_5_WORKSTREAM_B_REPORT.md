# TaekLink V7 Phase 5 — Workstream B Verification & Delivery Report

**Branch:** `feat/v7-phase5-workstream-b`  
**Contract Version:** `V7_MISSION_CONTRACT_VERSION = '5.2.0'` ([v7-mission.contracts.ts](file:///d:/TKD_Van_Quan/TaekLink-web/src/features/game/v7/contracts/v7-mission.contracts.ts))  
**Date:** 2026-12-16  
**Scope:** Motion Core extraction, Production Camera Runtime, Challenge Mode Engine, Virtual Target & Overlay Alignment, Student UX, VFX/SFX, Mock Backend Harness, and Verification.

---

## 1. Kiến trúc Motion Core

`src/features/motion-core/` được tách thành module dùng chung theo nguyên tắc seam/adapter (`MotionEngine`, `PoseDetector`, `LiveMotionSession`), không chứa UI hay economy logic:

- [types.ts](file:///d:/TKD_Van_Quan/TaekLink-web/src/features/motion-core/types.ts): Định nghĩa `Exercise`, `View`, `Side`, `Status`, `Point`, `Frame`, `Config`, `Mark`, `Rep`, `Sample`, `PoseSource`, `PoseDetector`, `MediaPipePoseOptions`, `LiveMotionStatus`, `LiveMotionUpdate`, `MotionSessionOptions`, `MotionSessionHandle`, đồng thời re-export các schema từ [v7-mission.contracts.ts](file:///d:/TKD_Van_Quan/TaekLink-web/src/features/game/v7/contracts/v7-mission.contracts.ts) (`MotionId`, `MotionPhase`, `MotionEngineConfig`, `MotionEngineSample`, `MotionEngineHandle`, `MotionOutcome`, `MotionEvent`, `MotionEventsSummary`).
- [engine.ts](file:///d:/TKD_Van_Quan/TaekLink-web/src/features/motion-core/engine.ts): Export `ranges`, `defaults(exercise, view)`, `angle(a, b, c, r)`, `createEngine(config)` (giữ nguyên chuẩn hóa theo chiều dài thân người `torso`, EMA smoothing theo thời gian, 4 state machine `raise` / `run` / `flick` / `swing`, occlusion, ankle-swap guard, quality gates, re-arm, anti-double-count) và các mapper V7 (`EXERCISE_TO_MOTION_ID`, `MOTION_ID_TO_EXERCISE`, `mapExerciseToMotionId`, `mapMotionIdToExercise`, `mapStatusToOutcome`, `computeQualityScore`, `mapRepToMotionEvent`, `summarizeMotionEvents`, `createV7MotionEngine`).
- [profile.ts](file:///d:/TKD_Van_Quan/TaekLink-web/src/features/motion-core/profile.ts): Export `keys`, `key`, `valid`, `profile`.
- [pose.ts](file:///d:/TKD_Van_Quan/TaekLink-web/src/features/motion-core/pose.ts): Export `createMediaPipePoseAdapter({ modelAssetPath, wasmRoot, numPoses?, delegate? })` (tham số hóa đường dẫn asset, không hardcode `/__motion/pose.task`) và `createOfflineScanAdapter(frames)` cho replay/test.
- [session.ts](file:///d:/TKD_Van_Quan/TaekLink-web/src/features/motion-core/session.ts): Export `startMotionSession({ video, config, pose, facingMode?, calibrationMs?, onUpdate, signal?, getRotation? })` quản lý camera trước, calibration `3000ms` ready-gate, countdown, tracking-loss, và cleanup.
- [punch.ts](file:///d:/TKD_Van_Quan/TaekLink-web/src/features/motion-core/punch.ts): Engine R&D có feature flag cho `PUNCH_TARGET` (`createPunchTargetEngine`, `PUNCH_TARGET_RD_STATUS = 'EXPERIMENTAL_R_AND_D'`, `PUNCH_TARGET_ALGORITHM_VERSION = '0.1.0-rd'`).
- [index.ts](file:///d:/TKD_Van_Quan/TaekLink-web/src/features/motion-core/index.ts): Barrel export thống nhất cho `/game` và `/support/motion-lab`.

---

## 2. Mức độ tái sử dụng Motion Lab

- **Tái sử dụng 100% thuật toán cốt lõi, ZERO trùng lặp thuật toán:**
  - [src/features/motion-assessment/engine.ts](file:///d:/TKD_Van_Quan/TaekLink-web/src/features/motion-assessment/engine.ts) hiện chỉ còn 1 dòng re-export trực tiếp từ `../motion-core/engine` (`angle, createEngine, defaults, ranges`).
  - Các file `types.ts`, `profile.ts`, `pose.ts`, `session.ts` trong `src/features/motion-assessment/` đã được refactor thành thin adapter/re-export tiêu thụ `src/features/motion-core/`.
  - `/support/motion-lab` vẫn giữ nguyên hành vi DEV-only thông qua `openPose()` truyền `/__motion/pose.task`, trong khi `/game` dùng [production-pose-assets.ts](file:///d:/TKD_Van_Quan/TaekLink-web/src/features/game/v7/motion/production-pose-assets.ts) trỏ tới static asset `/game/v7/motion/v1/`.

---

## 3. Kết quả regression trước/sau refactor

- **Trước refactor (`src/features/motion-assessment`, theo báo cáo baseline của `motion-core` #10):** 3 file test, **21/21 tests PASS**.
- **Sau refactor (`src/features/motion-assessment`, verifier chạy trực tiếp sau chỉnh sửa cuối):** 3 file test (`engine.test.ts` 14, `metrics.test.ts` 4, `pose.test.ts` 3), **21/21 tests PASS**.
- **Bộ test mới của `src/features/motion-core` (verifier chạy trực tiếp với scratch Vitest config):** 3 file test (`engine.test.ts` 6, `pose.test.ts` 2, `session.test.ts` 1), **9/9 tests PASS**.
- **Tổng hợp Motion Core + Motion Assessment:** 6 file, **30/30 tests PASS** — không có regression.

---

## 4. Challenge Mode Compatibility Matrix

Định nghĩa tại [compatibility-matrix.ts](file:///d:/TKD_Van_Quan/TaekLink-web/src/features/game/v7/motion/compatibility-matrix.ts) (`COMPATIBILITY_MATRIX`, `getCompatibleModes`, `isModeCompatibleWithMotion`, `assertCompatibleChallengeConfig`) và [motion-presets.ts](file:///d:/TKD_Van_Quan/TaekLink-web/src/features/game/v7/motion/motion-presets.ts):

| MotionId | Thứ tự ưu tiên | Engine Exercise | Các ChallengeModeId hợp lệ | Trạng thái |
|---|---|---|---|---|
| `HIGH_KNEE_RUN` | 1 | `run` (`5.0.1`) | `REP`, `TIME`, `SURVIVAL`, `SPEED_UP`, `COMBO`, `RHYTHM`, `PRECISION` | Hoạt động (Production-ready engine) |
| `HIGH_KNEE_RAISE` | 2 | `raise` (`5.0.1`) | `REP`, `TIME`, `SURVIVAL`, `SPEED_UP`, `COMBO`, `RANDOM_REFLEX`, `PRECISION` | Hoạt động (Production-ready engine) |
| `HIGH_LEG_SWING` | 3 | `swing` (`5.0.2`) | `REP`, `PRECISION`, `RANDOM_REFLEX`, `COMBO` | Hoạt động (Production-ready engine) |
| `LEG_FLICK` | 4 | `flick` (`5.0.1`) | `REP`, `PRECISION`, `RANDOM_REFLEX`, `COMBO` | Hoạt động (Production-ready engine) |
| `PUNCH_TARGET` | 5 (R&D) | `punch` (`0.1.0-rd`) | `REP`, `TIME`, `SURVIVAL`, `SPEED_UP`, `COMBO`, `RHYTHM`, `RANDOM_REFLEX`, `PRECISION` | Feature-flagged (`punchTargetEnabled`) |

---

## 5. Danh sách mini-game hoạt động

[challenge-engine.ts](file:///d:/TKD_Van_Quan/TaekLink-web/src/features/game/v7/motion/challenge-engine.ts) (`createChallengeEngine(config, options?)`) triển khai đầy đủ **8 chế độ Challenge Mode** (motion-agnostic, đọc ngưỡng từ `ChallengeConfig`, không hardcode economy):

1. **`REP`**: Đếm đủ `targetCount` lần hợp lệ trong giới hạn `maxDurationSec`.
2. **`TIME`**: Ghi tối đa số lần hợp lệ trong thời gian `maxDurationSec`.
3. **`RANDOM_REFLEX`**: Phát tín hiệu trái/phải ngẫu nhiên theo `cueWindowMs`; false-start hoặc timeout tính `MISS`; sai bên/ngoài vùng = 0 điểm (không tính miss ngay khi cửa sổ cue còn mở); đo `latencyMs` đơn điệu từ tín hiệu đến chạm.
4. **`PRECISION`**: Yêu cầu đạt `targetZone` cấu hình; hỗ trợ thanh mục tiêu ngang gối và vòng mục tiêu ảo.
5. **`SURVIVAL`**: Kết thúc thất bại khi đạt `missLimit ?? 3` lần `MISS`.
6. **`SPEED_UP`**: Thu hẹp dần `cueWindowMs` theo tiến trình.
7. **`COMBO`**: Theo dõi chuỗi liên tiếp đạt `comboTarget`, reset combo khi `MISS`.
8. **`RHYTHM`**: Đồng bộ nhịp theo `cadenceBpm`.

Các bất biến B8 đã được khóa và kiểm thử: tối đa 1 hit mỗi cue/rep, chặn trùng `eventIndex`, chặn timestamp không tăng, chặn `HELD_PEAK` (giữ nguyên tư thế không đếm thêm), và `UNSCORABLE` (mất tracking) không bao giờ tính là `MISS`.

---

## 6. Trạng thái `PUNCH_TARGET`

- **Trạng thái hiện tại:** `EXPERIMENTAL_R_AND_D` (`algorithmVersion: '0.1.0-rd'`, feature-flagged qua `punchTargetEnabled` trong `COMPATIBILITY_MATRIX` và `enabled` trong `createPunchTargetEngine`).
- **Đã triển khai:**
  - [virtual-target.ts](file:///d:/TKD_Van_Quan/TaekLink-web/src/features/game/v7/motion/virtual-target.ts): `createVirtualTargetEngine` hỗ trợ vùng mục tiêu chuẩn hóa theo thân người (`computeTorsoBox`, `torsoRelativeToFrame`), cấu hình vị trí/bán kính/chi (`LEFT_HAND`, `RIGHT_HAND`, `LEFT_FOOT`, `RIGHT_FOOT`), TTL, inter-cue delay, speed-up, combo, miss limit.
  - [punch.ts](file:///d:/TKD_Van_Quan/TaekLink-web/src/features/motion-core/punch.ts): Yêu cầu quỹ đạo đấm (vận tốc & độ vươn cổ tay từ vai), đúng bên trái/phải, chạm vùng mục tiêu, bắt buộc thu tay re-arm trước lần đấm tiếp theo, từ chối giữ tay đứng yên trong vùng mục tiêu, và **không** giả lập đo lực đấm (chỉ ghi nhận độ trễ động học).
- **Chưa đủ điều kiện mở mặc định cho production:** Cần Motion Lab benchmark/annotation trên video thực tế góc chính diện để chốt ngưỡng vận tốc và kích thước vùng mục tiêu trước khi bật feature flag.

---

## 7. Các màn hình đã triển khai

Tất cả các màn hình học sinh nằm trong `src/features/game/v7/motion/` và được điều phối qua [MotionSessionLauncher.tsx](file:///d:/TKD_Van_Quan/TaekLink-web/src/features/game/v7/motion/MotionSessionLauncher.tsx) (implement đúng `MotionSessionLauncherProps`):

1. [MissionIntroView.tsx](file:///d:/TKD_Van_Quan/TaekLink-web/src/features/game/v7/motion/MissionIntroView.tsx): Tên nhiệm vụ, minh họa/huy hiệu, luật ngắn gọn, mục tiêu, thời lượng, phần thưởng dự kiến, lượt còn lại, thông báo quyền riêng tư camera trước, nút Bắt đầu / Quay lại / Fallback Quiz.
2. [MissionPrepView.tsx](file:///d:/TKD_Van_Quan/TaekLink-web/src/features/game/v7/motion/MissionPrepView.tsx): Khung camera lớn tỷ lệ dọc, hướng dẫn căn khung toàn thân, phản hồi rõ/mờ, nhắc tiến/lùi/xoay chính diện, thanh tiến trình Ready (3s), đếm ngược 3-2-1.
3. [MissionPlayHud.tsx](file:///d:/TKD_Van_Quan/TaekLink-web/src/features/game/v7/motion/MissionPlayHud.tsx): HUD tập trung camera với số rep hợp lệ/mục tiêu, thời gian còn lại, thanh tiến độ, combo, số mạng/miss, chỉ báo L/R, trạng thái chất lượng tracking, popup hiệu ứng, nút tắt âm và giảm chuyển động.
4. [MissionResultView.tsx](file:///d:/TKD_Van_Quan/TaekLink-web/src/features/game/v7/motion/MissionResultView.tsx): Kết quả Đạt / Chưa đạt / Không chấm được điểm, số rep, thời gian, chất lượng, max combo, trạng thái chờ backend xác nhận (không tự cộng Coins/EXP/Stat ở client), phần thưởng & tăng chỉ số do backend trả về, lượt còn lại, nút Thử lại khi hợp lệ.
5. [MotionOverlayCanvas.tsx](file:///d:/TKD_Van_Quan/TaekLink-web/src/features/game/v7/motion/MotionOverlayCanvas.tsx): Tách biệt tọa độ giải phẫu, tọa độ hiển thị gương, và phép chiếu `object-cover` crop/resize (`computeVideoViewportTransform`, `projectLandmarkToDisplay`) để overlay dải ngang gối và vòng mục tiêu TTL không lệch khỏi video.
6. [AiCameraModule.tsx](file:///d:/TKD_Van_Quan/TaekLink-web/src/features/game/camera/AiCameraModule.tsx): Production camera runtime thay thế stub cũ, bọc `startMotionSession` + `createMediaPipePoseAdapter` + cleanup `MediaStreamTrack` và `PoseDetector.close()` khi unmount, cancel, hoặc `visibilitychange` (tab ẩn).

---

## 8. Asset đã tái sử dụng

- **Audio & Reduced Motion:** [motion-vfx-sfx.ts](file:///d:/TKD_Van_Quan/TaekLink-web/src/features/game/v7/motion/motion-vfx-sfx.ts) tái sử dụng `gameAudio` từ [GameAudioDirector.ts](file:///d:/TKD_Van_Quan/TaekLink-web/src/features/game/audio/GameAudioDirector.ts) (Howler + Kenney CC0 cues: `UI_CONFIRM`, `CARD_ASSIGN`, `ROUND_START`, `HIT_LIGHT`, `CRITICAL`, `BUFF`, `MISS`, `WIN`, `LOSS`) kèm WebAudio fallback và `prefersReducedMotion` từ [lifecycle.ts](file:///d:/TKD_Van_Quan/TaekLink-web/src/features/game/v7/runtime/lifecycle.ts).
- **MediaPipe Model & WASM Production Assets:** Sao chép và phục vụ tĩnh dưới `public/game/v7/motion/v1/` (`pose.task` và `wasm/vision_wasm_internal.{js,wasm}`, `wasm/vision_wasm_module_internal.{js,wasm}`), giải quyết qua [production-pose-assets.ts](file:///d:/TKD_Van_Quan/TaekLink-web/src/features/game/v7/motion/production-pose-assets.ts) (tôn trọng `BASE_URL`, chặn đường dẫn DEV-only `/__motion/` hoặc `/node_modules/`).
- **Mock Backend Harness (Dev/Test only):** [mock-mission-backend.ts](file:///d:/TKD_Van_Quan/TaekLink-web/src/features/game/v7/motion/mock-mission-backend.ts) mô phỏng pass, fail, unscorable, retry, cancel, `NETWORK_DROP`, `TIMEOUT`, và duplicate-finish guard.

---

## 9. Kết quả kiểm thử

| Hạng mục kiểm thử | Lệnh / Phạm vi | Trạng thái | Chi tiết thực tế quan sát được |
|---|---|---|---|
| TypeScript (`tsc --noEmit`) | `npx tsc --noEmit` | **PASS** | Exit code 0 sau tất cả chỉnh sửa cuối. |
| Production Build (`tsc -b && vite build`) | `npm run build` | **PASS** | Exit code 0; `vite v8.4.0` build 4171 modules trong 10.30s (`dist/assets/GameApp-DnXkCXuu.js` 837.38 kB, `local-motion-lab · writeBundle` 6.7s). |
| Targeted Motion Assessment + V7 Motion Unit Tests | `npx vitest run src/features/motion-assessment src/features/game/v7/motion` | **PASS** | **8/8 files, 59/59 tests PASS** (`motion-assessment`: 21 tests; `challenge-engine.test.ts`: 11; `punch-target.test.ts`: 5; `overlay-alignment.test.ts`: 6; `camera-cleanup.test.ts`: 5; `mock-backend-integration.test.ts`: 11). |
| Motion Core Unit Tests | `npx vitest run --config .../vitest.motion-core.mjs` | **PASS** | **3/3 files, 9/9 tests PASS** (`engine.test.ts`: 6, `pose.test.ts`: 2, `session.test.ts`: 1). *Lưu ý:* `vitest.config.ts` gốc chưa có glob `src/features/motion-core/**/*.test.ts` nên `npm run test:unit` mặc định chưa tự quét 3 file này. |
| Full `npm run test:unit` | `npm run test:unit` | **FAIL (Pre-existing unrelated timeout)** | **30/31 files PASS (270/272 tests PASS)**. 2 test thất bại đều thuộc file có sẵn `src/features/game/tests/v62-simulation.test.ts` (vượt ngưỡng timeout mặc định 5000ms khi chạy song song 31 worker: 7520ms và 12604ms). Toàn bộ 30 file còn lại (bao gồm toàn bộ Motion & V7 tests) đều PASS. |
| Kiểm tra tĩnh `overflow-x-auto` / `overflow-x-scroll` | Quét toàn bộ `src/features/game/**/*.{ts,tsx,scss,css}` | **PASS** | 0 kết quả vi phạm (`EXIT_CODE=0`). |
| Kiểm tra live browser responsive (`320x500`, `375x812`, `390x844`, `430x800`) | Kiểm tra `scrollWidth <= clientWidth + 1px` trên `/game` | **NOT TESTED** | `MotionSessionLauncher` chưa được mount vào route `/game` trong `MissionsQuizScreens.tsx` (thuộc quyền sở hữu của Workstream A), nên chưa thể kiểm tra UI thực tế trên trình duyệt ở các viewport trên. |
| Kiểm tra camera thật trên iOS Safari / Android Chrome | `getUserMedia` + MediaPipe WASM thực địa | **NOT TESTED** | Môi trường CLI headless không có thiết bị camera vật lý và iOS Safari thực tế. |

---

## 10. Performance, Giới hạn kỹ thuật, Blocker & Hướng dẫn tích hợp Workstream A

### Performance & Lưu ý kỹ thuật
- `npm run build` tạo chunk `GameApp` (~837.38 kB minified / 220.83 kB gzip) và `index` (~1,814.98 kB minified) — vẫn nằm trong cảnh báo >500 kB của Vite/Rolldown, có thể tối ưu thêm bằng dynamic import ở giai đoạn tích hợp.
- `vitest.config.ts` hiện chỉ include `motion-assessment`, `support`, và `game`; cần bổ sung `'src/features/motion-core/**/*.test.ts'` (thuộc config chung) để `npm run test:unit` tự động chạy 9 test của `motion-core`.

### Giới hạn kỹ thuật & Blocker
1. **Chưa tích hợp route `/game` (Workstream A ownership):** `MissionsQuizScreens.tsx` và `useGameStore.ts` thuộc Workstream A nên `MotionSessionLauncher` chưa được gắn vào luồng UI `/game` chính thức.
2. **Bảo mật client-side (`#126B`):** MotionEngine chấm điểm trên client và gửi `FinishMissionAttemptRequest`; không chống được client bị chỉnh sửa ở mức tuyệt đối nếu thiếu replay/liveness hardening từ backend.
3. **`PUNCH_TARGET` chưa benchmark video thật:** Vẫn khóa sau feature flag `punchTargetEnabled`.
4. **Governance git status note:** Trong working tree hiện tại có sẵn các thay đổi của Workstream A/phase trước trên `MissionsQuizScreens.tsx`, `useGameStore.ts`, và `v7-mission.contracts.ts` (untracked); toàn bộ các worker Workstream B chỉ chỉnh sửa file thuộc phạm vi sở hữu của Workstream B.

### Hướng dẫn tích hợp với Workstream A
1. Trong `src/features/game/screens/MissionsQuizScreens.tsx` (do Workstream A sở hữu), import `MotionSessionLauncher` từ `src/features/game/v7/motion/MotionSessionLauncher`.
2. Truyền đúng seam `MotionSessionLauncherProps` từ [v7-mission.contracts.ts](file:///d:/TKD_Van_Quan/TaekLink-web/src/features/game/v7/contracts/v7-mission.contracts.ts):
   - `attempt`, `challengeConfig`, `flags` (từ `/api/v1/game/v7/missions/daily` & `attempts/start`)
   - `onHeartbeat`, `onComplete`, `onRetry`, `onCancel`, `onFallbackQuiz`
   - Optional extended props: `confirmedResult`, `remainingQuota`, `maxQuota`, `rewardPreview` để hiển thị kết quả đã được backend xác nhận trên `MissionResultView`.
3. Khi `flags.aiCameraEnabled === false` hoặc thiết bị không có camera, `MotionSessionLauncher` hỗ trợ chuyển sang `onFallbackQuiz`.
4. Sau khi Workstream A gắn `MotionSessionLauncher` vào route `/game`, chạy Playwright responsive check tại **320×500, 375×812, 390×844, 430×800** để xác nhận `scrollWidth <= clientWidth + 1px` trên mọi container.
