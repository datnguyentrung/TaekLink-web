# 03 — Kiến trúc Tutorial Engine đề xuất

Đây là thiết kế để triển khai sau. Tên type/event/adapter bên dưới là **contract đề xuất**, không phải API đã tồn tại. Engine phục vụ nhiều tutorial qua dữ liệu và có thể kiểm thử qua một interface nhỏ.

## Seam và hai phương án

| Phương án | Lợi ích | Chi phí | Quyết định |
|---|---|---|---|
| Nâng cấp GuideOverlay, mỗi màn tự if/else và đo target | Ít file mới | State/guard/recovery tiếp tục phân tán | Loại vì không giải quyết lỗi gốc |
| GuideDirector mở rộng thành engine thuần + UI adapter | Rule/state tập trung, measurement và domain tách biệt | Cần mapping action/result và migration | Chọn |

Theo skill `codebase-design`, **seam** ở interface engine; chiều sâu nằm ở việc che scheduling, target lifecycle, guard và recovery sau ít lời gọi. Không dựng 15 module chỉ để chuyển tiếp một hàm. EventBus chỉ là kênh typed in-process cho adapter hiện tại, chưa cần broker. Hai adapter có căn cứ: local Zustand đang chạy và server receipt được GDD yêu cầu cho parity; adapter server chưa được triển khai/chứng minh.

```text
guide/
  engine.ts                reducer + điều kiện + policy
  definitions/             F62, Journey, Lessons: declarative data
  target-registry.ts       mount/visibility/bounds/layer
  domain-adapter.ts        interface đọc state, chạy action, xác minh kết quả
  local-domain-adapter.ts  bridge vào store hiện tại
  recovery.ts              reconcile từ snapshot/checkpoint
  replay-session.ts        sandbox namespace + restore
  ui/
    TutorialProvider.tsx   lifecycle + services
    TutorialOverlay.tsx    mask/guard/focus scope
    TutorialDialogue.tsx   anchored placement + TBot
    TutorialHand.tsx       gesture renderer
    RewardCeremony.tsx    receipt presentation
```

## Phân quyền sở hữu

Gameplay/store quyết định owned items, đội/deck hợp lệ, ST, giá, combat và receipts. Engine quyết định bước nào cần học, target nào mở và lúc nào được chuyển. React screen chỉ đăng ký target, phát trạng thái UI (picker opened, draft changed) và gọi action adapter. Presentation chỉ phản ánh kết quả; không tự cộng quà hoặc chỉnh hand.

Interface tối thiểu đề xuất:

```ts
interface TutorialEngine {
  start(session: SessionContext): void;
  dispatch(event: TutorialEvent): TransitionResult;
  getSnapshot(): TutorialSnapshot;
  subscribe(listener: () => void): () => void;
  dispose(): void;
}

type TutorialEvent =
  | { type: 'UI_READY'; screen: string; layerId: string }
  | { type: 'TARGET_CHANGED'; targetId: string; generation: number }
  | { type: 'ACTION_REQUESTED'; action: string; payload: unknown; actionId: string }
  | { type: 'ACTION_RESULT'; actionId: string; accepted: boolean; eventRef?: string; revision: number }
  | { type: 'STATE_UPDATED'; revision: number }
  | { type: 'PAUSE' | 'SKIP' | 'RETRY' | 'EXIT_REPLAY' };
```

Mỗi event phải mang session/version/scope phù hợp khi nối backend. Unknown payload phải parse/validate trước khi vào domain. Interface trên được rút gọn để đọc, không thay envelope REST/WS đã định nghĩa trong GDD.

## Mô hình dữ liệu step

```ts
type StepMode = 'FORCED_ACTION' | 'GUIDED_CHOICE' | 'CONTEXTUAL_HINT'
  | 'DIALOGUE' | 'DEMONSTRATION' | 'REWARD' | 'UNLOCK' | 'SCRIPTED_COMBAT';

interface TutorialStep {
  id: string;
  tutorialVersion: string;
  mode: StepMode;
  screen: string;
  phases: PhaseDefinition[]; // subphase không làm đổi 13 core ID của GDD
  allowedTargets: string[];
  allowedActions: string[];
  dialogue: { textKey: string; mood: string; placement: ('top'|'bottom'|'left'|'right')[] };
  hand: { gesture: 'tap'|'double-tap'|'hold'|'drag'|'swipe'|'point'; source: string; destination?: string };
  spotlight: { shape: 'rounded-rect'|'circle'|'path'; padding: number };
  startWhen: PredicateKey;
  completeWhen: PredicateKey;
  gameplayEvents: string[];
  onEnter: EffectKey[];
  onComplete: EffectKey[];
  recovery: { waitBudgetMs: number; retries: number; fallback: 'retry-or-pause' };
  skip: 'confirm-preset'|'free'|'pause-only';
  replay: 'sandbox'|'read-only-demo';
  next: string | ConditionalBranch;
}
```

`PredicateKey`/`EffectKey` là registry có type, không evaluate JavaScript từ JSON. Validate unique ID, valid target/action references, next reachable, có exit, không circular chain vô hạn trước khi release. Debug panel đọc snapshot/event trace; chỉ bật khi dev và có quyền, không render step ID trong production.

## State machine và transition hợp lệ

```mermaid
stateDiagram-v2
 [*] --> RECONCILING
 RECONCILING --> WAITING_SCREEN
 WAITING_SCREEN --> WAITING_TARGET
 WAITING_TARGET --> PRESENTING: target hợp lệ
 PRESENTING --> AWAITING_INPUT: UI ổn định
 AWAITING_INPUT --> AWAITING_RESULT: action được phép
 AWAITING_RESULT --> VALIDATING: domain trả kết quả
 VALIDATING --> COMPLETED: event + predicate đúng
 VALIDATING --> AWAITING_INPUT: từ chối, giữ draft
 COMPLETED --> RECONCILING: checkpoint + bước kế
 WAITING_TARGET --> RECOVERING: vượt ngân sách chờ
 RECOVERING --> WAITING_SCREEN: retry
 RECOVERING --> PAUSED: không thể phục hồi
 AWAITING_INPUT --> PAUSED: defer/back/policy
 AWAITING_RESULT --> PAUSED: disconnect, giữ actionId
 PAUSED --> RECONCILING: resume
 COMPLETED --> DONE: core kết thúc
```

`UI click` chỉ là requested; adapter có thể accepted, succeeded hoặc failed. Step completed cần revision/eventRef đúng session và predicate ở state mới. Chống double click bằng actionId đang pending; không gửi END_TURN lần hai khi chưa rõ kết quả. Không advance theo thời gian animation. Với local mode, adapter phát result từ kết quả reducer/store, không giả rằng đã có ACK server.

F62.03: `CHOOSE_SLOT → WAIT_PICKER → CHOOSE_H02 → VERIFY_DRAFT`. Nếu người chơi đã có đúng H02 slot0 thì reconcile bỏ các pha UI đã thỏa. F62.06 chọn ba thẻ thứ tự bất kỳ, không dựng ba bước bắt buộc theo thứ tự. F62.10 bỏ khóa PLAN sau lần resolve đầu; tiếp tục soft hint nếu chưa terminal.

## Target Registry và đo geometry

Target ID là semantic ổn định, ví dụ `formation.slot.0`, `formation.pick.H02`, `deck.card.C01`, `battle.actor.CH`. Core GDD vẫn lưu `anchorKey` cũ để migration, registry map chúng vào ID mới. Registration trả disposer, lưu element reference và generation; không lấy nth-child hay label để tìm target.

Mỗi target trả element/virtualRect, screen/layer, visibility và semantic action. Theo dõi ResizeObserver, IntersectionObserver, unmount, ancestor scroll, VisualViewport resize/scroll và sự kiện layout ready. Gom thay đổi vào một requestAnimationFrame; khi có animation ngắn đang di chuyển target có thể tạm đo theo frame rồi dừng.

`getBoundingClientRect()` và overlay host phải cùng hệ tọa độ CSS px. Lấy `targetRect - hostRect` khi overlay nằm trong host; không tự cộng scrollY hoặc nhân devicePixelRatio. Khi dùng visualViewport offset/keyboard, đo host và visible bounds rồi chuyển đổi một lần. [VisualViewport](https://developer.mozilla.org/en-US/docs/Web/API/VisualViewport).

Floating UI là lựa chọn khả thi cho flip/shift/size/arrow và autoUpdate, nhưng chưa có dependency trong package hiện tại. Quyết định thêm thư viện phải dựa prototype và bundle đo được; có thể dùng solver nội bộ nếu chỉ cần hình chữ nhật. Phải cleanup listeners khi overlay đóng. [autoUpdate](https://floating-ui.com/docs/autoupdate).

Target trong Pixi cần DOM proxy thật có aria-label và cùng callback domain, hoặc virtual target từ layout actor đã có; không đặt spotlight theo tọa độ hardcode của canvas. Virtual bounds chỉ hướng dẫn hình ảnh, còn action phải có đường accessible tương đương.

## Guard đồng thời ở UI và domain adapter

1. Snapshot engine công bố allowlist theo mode/subphase/revision.
2. DOM capture guard chặn click/pointer/keyboard ngoài allowlist; không dispatch click giả sang target khác.
3. Focus manager chỉ cho tab trong allowed target + controls thoát; inert các nhánh khác, không inert ancestor chứa target.
4. Scroll được mở cho đúng picker/scroller cần dùng; body khóa theo lease/refcount của overlay manager, lưu và khôi phục scroll trước đó. Không chặn thao tác Chrome/native fullscreen.
5. Action adapter kiểm `canExecute(action,payload,state,step)` trước domain mutation; script/navigation shortcut không bypass tutorial trong app. Đây không phải cơ chế phân quyền bảo mật thay cho server.
6. Route change ngoài kịch bản → pause/reconcile; back có confirm an toàn. Không tự ép history loop.

Portal chung của guide gắn vào active overlay root. Picker hero mở thành layer mới thì registry chuyển active layer trước khi spotlight card. Z-index không giải quyết được target nằm dưới một modal inert; cần phối hợp modal manager.

## Checkpoint, migration và replay

Lưu `tutorialVersion`, coreStepId, subphase có thể phục hồi, status, revision, fulfilledEventRefs, draftRefs, battleRef, rewardPresentationAcks và session mode. **Không lưu rect DOM**. Định danh persistence theo người chơi/tenant cho server adapter; hiện `tk_game_state_v2` là key local chung trên origin, cần kế hoạch migration riêng, không hứa đã có save per account.

Migration V6.0/V6.1/V6.2 theo receipts/snapshot: đã có đội/deck đúng không bắt tháo; battle terminal khôi phục result chứ không auto tạo trận mới; maxClear≥1 và deck hợp lệ không replay thưởng S01. Tách data schema version khỏi tutorial-content version. Unknown version → giữ tài sản, mở Help/soft hints hoặc pause, không xóa nick.

Replay session snapshot state gốc trước khi tạo sandbox. Reward/action trong sandbox có namespace riêng, không ghi real ledger. Bản lưu gốc phải durable trước khi vào replay; storage failure → báo chưa thể bắt đầu replay, không ghi đè save thật. Refresh đọc lại replay + backup; complete/skip/defer/exit khôi phục bản gốc và dọn session. Reset từ đầu là thao tác khác có xác nhận riêng.

## Recovery matrix

| Tình huống | Cách xử lý |
|---|---|
| Target chưa mount / picker đang mở | WAITING_TARGET theo lifecycle, không hiện hole; giới hạn chờ chỉ để phát hiện lỗi |
| Target ẩn/unmounted sau khi hiện | Gỡ rect cùng frame, khóa pending action, re-register generation mới |
| Target ngoài viewport | Scroll đúng container trước khi khóa; remeasure sau scroll/transition ready |
| API rejected/stale | Giữ draft, bỏ pending, đọc quote/state mới, cho retry hoặc Để sau |
| Mất mạng sau submit | Query receipt bằng cùng actionId; không giao dịch mới |
| Target không thể phục hồi | UI retry/pause/skip rõ, giữ save; không spotlight trống |
| Action đã hoàn thành trước | Predicate reconcile từ receipt, không yêu cầu làm lại |
| Reload giữa battle/result | Snapshot/battleRef/receipt xác định phase, không thưởng lại |
| Parent limit/camera consent | Parent policy ưu tiên, dừng guide an toàn; không tự bật camera |

Ngân sách đề xuất để thử: loader sau ~500ms chờ target, recovery controls sau 3s, tối đa một retry tự động có lý do. Đây không phải timeout điều phối main flow và phải chỉnh theo playtest/telemetry.

## Performance và lifecycle

Một observer scheduler cho overlay active, không interval per target. Chỉ preload asset cần cho bước kế; decoded texture toàn game theo skill ≤64 MiB, phải đo trên thiết bị. Overlay DOM không cần đưa toàn bộ TBot expressions vào Pixi atlas chiến đấu. Các listener, RAF, scroll lease, focus/inert mutations và audio cue subscription phải có dispose, bao gồm React StrictMode mount/unmount.
