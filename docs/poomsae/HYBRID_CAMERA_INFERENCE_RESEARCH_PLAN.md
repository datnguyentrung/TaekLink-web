# Kế hoạch Nghiên cứu & Triển khai Nâng cấp Camera & Pose Estimation Pipeline (`/support/poomsae`)

> **Trạng thái tài liệu:** **Finalized Architecture & Implementation Plan — Kiến trúc Mục tiêu: PA1 + PA7** (Đã chốt toàn bộ quyết định kỹ thuật; chưa chỉnh sửa source code `src/**`, chưa thay đổi `package.json`, chưa đổi model Pose Estimation hay thuật toán Poomsae Scoring).  
> **Phạm vi:** `src/features/support/tools/poomsae/**` và adapter dùng chung tại `src/features/motion-core/pose*.ts`.  
> **Nguyên tắc bằng chứng:** Mọi nhận định về codebase đều gắn trực tiếp với file/dòng đã xác minh; metadata video test được trích xuất thực tế bằng `ffprobe` + MP4 box parser; mọi giả thuyết hiệu năng chưa chạy benchmark thực tế đều được gắn nhãn `[Giả thuyết — Cần Benchmark]`.

---

## 1. Executive Summary & Các Quyết định Đã Chốt

### 1.1. Tóm tắt Quyết định Kiến trúc Chính thức

| Hạng mục | Quyết định đã chốt | Tác động cốt lõi |
|---|---|---|
| **Kiến trúc Mục tiêu** | **PA1 + PA7** (Record-first Full Offline Analysis làm luồng chính + toàn bộ tối ưu nền tảng PA1) | **Trong lúc quay:** chỉ ghi hình & lưu đĩa, **KHÔNG vẽ live skeleton overlay**, không chạy live AI. **Sau khi dừng:** phân tích 100% frame đúng thứ tự & timestamp gốc. **Sau khi chấm:** phát lại toàn bộ video đồng bộ khung xương, góc khớp và kết quả phân tích từng frame. |
| **Giới hạn Catch-up Time** | **Không đặt giới hạn cứng thời gian chờ** | Áp dụng thứ tự ưu tiên 6 cấp bất biến (Toàn vẹn frame > Độ chính xác Pose > Nhất quán thời gian > Độ chính xác chấm điểm > Ổn định/Phục hồi > Tốc độ). Hiển thị Progress HUD trực quan (%, đã xử lý, còn lại, ETA). |
| **Xử lý Gap > 0.25s** | **Cấm âm thầm cắt bỏ đoạn / chỉ chấm đoạn dài nhất** | Phân biệt 5 nguyên nhân gốc; ưu tiên Frame Reconciliation + retry + reprocess đủ ngữ cảnh thời gian; chính sách cảnh báo/hạ độ tin cậy cho gap không thể khôi phục; đánh giá lại thực nghiệm ngưỡng `0.25s` cho động học Taekwondo. |
| **COOP/COEP & WASM Threads** | **KHÔNG bật toàn cục ở hiện tại** | Tránh làm vỡ cross-origin `<img>` (Avatar OAuth, Chat Generative UI). Tách thành kế hoạch benchmark riêng; chỉ cân nhắc triển khai an toàn dạng route-scoped `/support/poomsae` (xử lý SPA reload) hoặc xác minh CORP nếu chứng minh hiệu quả rõ rệt. |
| **Lộ trình Triển khai** | **5 Phase có cổng nghiệm thu & Feature Flags** | `Phase 0 (Benchmark & Baseline)` → `Phase 1 (PA1 Offload & Zero-copy)` → `Phase 2 (PA7 Record-first, Compression, OPFS/IDB)` → `Phase 3 (Reconciliation, Checkpoint/Recovery & Replay Sync)` → `Phase 4 (Temporal Processing có điều kiện & Resource Management + Benchmark COOP/COEP)`. |

### 1.2. Tại sao PA1 + PA7 là Lựa chọn Tối ưu cho TaekLink Poomsae
Audit mã nguồn hiện tại (`PoomsaeSession`) cho thấy chế độ Camera trực tiếp (`live`) có **6 điểm gãy nghiêm trọng** trên thiết bị tầm trung và mobile:
1. **Cắt ngang bài quyền khi đầy RAM (`backlog-cap`):** `FrameQueue` giữ `ImageBitmap` chưa nén trong `backlogBudgetBytes = 384 MiB` (≈ 0.92 MB/frame ở `640×360×4` → trần ≈ 436 frame ≈ 14.5 giây tồn đọng ở 30 FPS). Khi AI chậm hơn camera, `onSaturated` buộc gọi `finishLive()`.
2. **Hạ cấp model giữa bài (`full → lite`):** Khi backlog vượt 40% trần quá 3 giây (`session.ts:362-367`), hệ thống đổi sang `lite`, làm **reset tracking graph stateful của MediaPipe** và thay đổi phân bố sai số landmark giữa cùng một bài quyền.
3. **Chặn Main Thread gây `sourceDropped`:** `startWithTrackProcessor` chạy trên main thread; `maybeEstimate()` gọi đồng bộ `scorePoomsae()` mỗi 3 giây ngay trên main thread; `detectAsync()` gọi `createImageBitmap()` **lần thứ 2** (`motion-core/pose.ts:190`) để clone bitmap trước khi chuyển sang Worker.
4. **Lỗi lệch frame ở fallback `requestVideoFrameCallback`:** `frame-source-camera.ts:214-222` đưa `createImageBitmap(video)` vào promise chain `pending.then(...)` chạy sau callback, khiến timestamp `tMs` là của frame `N` nhưng pixel chụp từ `<video>` có thể đã sang frame `N+1`.
5. **Ghi hình `MediaRecorder` đang chạy song song nhưng bị bỏ phí:** `live-recorder.ts` ghi WebM VP9 (3 Mbps — rủi ro encode CPU nặng) vào mảng `chunks: Blob[]` trong **RAM**, không ghi xuống OPFS/IndexedDB và không dùng làm nguồn chân lý để phân tích/đối soát.
6. **Upload/Video decoder dùng `video.currentTime` seek từng frame (`frame-source-video.ts:156-183`):** Audit 3 video thật trong `public/video_test_task/poomsae/` cho thấy GOP dài ~149 frame (~5 giây) và có 2 B-frames; seek từng frame buộc giải mã lại từ IDR keyframe (`O(N × GOP)`), đồng thời `mp4-info.ts` chưa đọc bảng PTS cho VFR và không hỗ trợ WebM.

Kết hợp **PA7 (Record-first Full Offline Analysis)** với **PA1 (Main-thread Offload + Zero-copy Transferable + Scoring Worker + sửa rVFC)** giải quyết triệt để cả 6 điểm gãy: giải phóng 100% tài nguyên cho camera & encoder trong lúc ghi, hợp nhất Live và Upload về cùng một đường ống phân tích stateful `pose_full.task` nhất quán, và đảm bảo video replay khớp tuyệt đối với skeleton/góc khớp/kết quả chấm điểm.

---

## 2. Current Architecture Audit & Root Cause Analysis

### 2.1. Bản đồ Module Hiện tại (Đã xác minh trực tiếp từ mã nguồn)

| Tầng | File | Vai trò hiện tại | Điểm nghẽn / Phát hiện Audit |
|---|---|---|---|
| **UI / Page** | `src/features/support/tools/poomsae/pages/PoomsaePage.tsx` | Tab `upload`/`live`, modal kết quả, replay, history | Tách tốt khỏi logic phiên qua `useSession`, nhưng phụ thuộc God-object `PoomsaeSession`. |
| **Orchestrator** | `src/features/support/tools/poomsae/pipeline/session.ts` | Quản lý camera, video, recorder, queue, processor, live estimate, scoring (797 dòng) | Trộn quá nhiều trách nhiệm; `finishLive()` (`L717-748`) đặt `progress: null` khi live draining; tự hạ cấp `full → lite` (`L362-367`). |
| **HUD / Stage** | `src/features/support/tools/poomsae/ui/Stage.tsx` & `ui/SessionPanel.tsx` | Hiển thị camera stage, progress bar, trạng thái phiên | `Stage.tsx:68,239-243` chỉ hiện `busyOverlay` & progress bar cho `upload`; `SessionPanel.tsx:92-117` chỉ hiện 1 dòng text khi live `draining` (chưa có %, đã xử lý, còn lại, ETA). |
| **Replay & Overlay** | `src/features/support/tools/poomsae/ui/ReviewPanel.tsx`, `ReviewPlayer.tsx`, `overlay-data.ts`, `overlay-renderer.ts` | Phát lại video đã chấm kèm skeleton, cung góc khớp (`arc()`), stance & panel chi tiết | `ReviewPlayer.tsx:113-136` dùng `rAF` truyền `v.currentTime` vào renderer. `SkeletonTrack` (`session.ts:93-97,463-464`) lưu tọa độ không lật (unmirrored) khớp `<video>`. WebM thiếu duration xử lý bằng seek `1e7` (`ReviewPlayer.tsx:85-94`). `overlay-data.ts:37` tự cắt smoothing tại gap `> 0.25s`. |
| **Camera Source** | `src/features/support/tools/poomsae/pipeline/frame-source-camera.ts` | `MediaStreamTrackProcessor` (`maxBufferSize: 8`) hoặc fallback `rVFC` | Chạy trên main thread; `rVFC` (`L214-222`) có race condition chụp pixel lệch frame. Timestamp camera `(ts - firstTs)/1000` (`L166`) có thể lệch nhẹ so với thời điểm `MediaRecorder` khởi động ngay sau đó (`session.ts:673-680`). |
| **Video Source** | `src/features/support/tools/poomsae/pipeline/frame-source-video.ts` & `mp4-info.ts` | Đọc `moov/mdhd/stts` tính FPS trung bình; `feedVideo()` (`L156-183`) seek `video.currentTime = (i + 0.5) / fps` | Giả định CFR; `mp4-info.ts:94` hardcode `body: 8` (lỗi nếu `moov` 64-bit `size===1`); thiếu `stss`, `ctts`, `elst`, `stsd`, `tkhd`, `stsz`, `stco`; seek trên GOP 149 frames cực chậm; không đọc được WebM. |
| **Live Recorder** | `src/features/support/tools/poomsae/pipeline/live-recorder.ts` | `MediaRecorder` 3 Mbps (`vp9 → vp8 → webm → mp4`), `start(1000)` | Giữ toàn bộ `chunks: Blob[]` trong RAM; ưu tiên `vp9` đầu tiên (nguy cơ encode phần mềm nặng CPU). |
| **Queue & Integrity** | `src/features/support/tools/poomsae/pipeline/frame-queue.ts`, `ordered-processor.ts`, `integrity.ts` | `FrameQueue<ImageBitmap>` lossless, `OrderedProcessor` 1-in-flight retry=1, đối chiếu cơ bản | `QueueMetrics` (`frame-queue.ts:22-42`) đã có `accepted`, `processed`, `backlog`, `lastLatencyMs`, `meanLatencyMs` (rất tốt cho HUD); nhưng lưu raw `ImageBitmap` trong RAM nên trần thấp. |
| **Pose Engine** | `src/features/support/tools/poomsae/pipeline/pose-engine.ts`, `src/features/motion-core/pose.ts`, `pose.worker.ts` | `@mediapipe/tasks-vision ^1.4.0` `PoseLandmarker`, `runningMode: 'VIDEO'`, WebGL2 GPU / XNNPACK CPU | Stateful (`detectForVideo`, timestamp tăng nghiêm ngặt). **Double-copy:** `pose.ts:190` gọi `createImageBitmap(source)` lần 2 để transfer. Bản dev chạy main thread. |
| **Camera Motion** | `src/features/support/tools/poomsae/pipeline/camera-motion.ts` | `CameraTracker` (OffscreenCanvas 320×180 greyscale) khi `heelTurn > 0` | Chạy đồng bộ trên main thread trước `detect()` khi bật. |
| **Storage** | `src/features/support/tools/poomsae/storage/db.ts`, `recordings.ts` | IndexedDB (`taeklink-poomsae` v2), `StoredRecording` (`MAX_RECORDINGS = 5`) | Mở/đóng DB mỗi transaction; lưu cả Blob lớn sau khi kết thúc; chưa có OPFS hay checkpoint. |
| **Smoothing & Scoring** | `src/features/support/tools/poomsae/core/smoothing.ts`, `scoring.ts`, `analyze.ts` | `segmentTrack` (`minVis=0.5`, `maxGapS=0.25`, `minLenS=2`), `adaptiveSmooth` (zero-phase), `scorePoomsae` | **Chỉ chấm segment dài nhất (`scoring.ts:147`).** `liveOverAll` (`scoring.ts:109-123`) chỉ ghép overlay cho các đoạn không chấm, không đóng góp vào điểm/lỗi. |
| **Build / Headers** | `vite.config.ts`, `vercel.json`, `motion.vite.ts` | Vite 8.4 + React 19; `vercel.json` chỉ set `Cache-Control` cho `/assets/(.*)` | `crossOriginIsolated === false`; không có COOP/COEP toàn cục (an toàn cho cross-origin `<img>` ở Avatar/Chat). |

### 2.2. Sơ đồ Kiến trúc Hiện tại (Baseline PA0)

```mermaid
flowchart LR
  subgraph MainThread["Main Thread (UI + Capture + Orchestration + Scoring)"]
    CAM["getUserMedia 720p@30"] --> MSTP["TrackProcessor / rVFC (createImageBitmap #1)"]
    CAM --> MR["MediaRecorder 3Mbps (chunks in RAM only)"]
    MSTP --> FQ["FrameQueue ImageBitmap (max 384 MiB RAM)"]
    FQ --> OP["OrderedProcessor (1-in-flight)"]
    OP --> CLONE["createImageBitmap #2 (clone for Transferable)"]
    OP --> PREV["Live Preview Canvas"]
    OP --> EST["maybeEstimate every 3s (sync scorePoomsae)"]
    FQ -- "onSaturated" --> STOP["Force finishLive()"]
  end

  subgraph Worker["Single Dedicated Pose Worker (Prod only)"]
    CLONE -- "postMessage [bitmap]" --> MP["MediaPipe PoseLandmarker VIDEO (Stateful GPU/CPU)"]
    MP -- "landmarks + world" --> OP
  end

  OP -- "drain() done" --> SCORE["scorePoomsae (longest segment only)"]
  MR -- "stop() Blob" --> IDB["IndexedDB (replay only)"]
```

---

## 3. Kiến trúc Mục tiêu: PA1 + PA7 (Quyết định Chính thức)

### 3.1. Luồng Nghiệp vụ 3 Giai đoạn

1. **Giai đoạn 1 — Ghi hình Thuần túy (Record-Only Capture & Persist):**
   - Camera hiển thị trực tiếp qua `<video>` preview sạch (0 tải AI, **KHÔNG vẽ live skeleton overlay**, **KHÔNG chạy `maybeEstimate()`**).
   - Luồng camera được nén bằng bộ mã hóa ưu tiên phần cứng (`WebCodecs VideoEncoder` trong Capture Worker khi hỗ trợ, hoặc `MediaRecorder` H.264/VP8 HW fallback) và ghi tăng dần từng chunk xuống **Persistent Storage** (`OPFS FileSystemSyncAccessHandle` trong Storage Worker, fallback `IndexedDB` chunked store).
   - Ghi song song `FrameManifest` (metadata thời gian thực) và `CaptureIntegrity` telemetry.
2. **Giai đoạn 2 — Phân tích Toàn bộ Sau Ghi hình (Post-Recording Full Offline Analysis):**
   - Ngay khi người dùng bấm "Kết thúc", bản ghi đã lưu trên OPFS/IDB trở thành **Nguồn chân lý duy nhất (Single Source of Truth)**.
   - Pipeline giải mã tuần tự **100% frame** đúng thứ tự & timestamp gốc (`WebCodecs VideoDecoder` hoặc `EnhancedVideoDecoder` VFR-aware) → truyền **Zero-copy Transferable** (`VideoFrame` / `ImageBitmap`) sang **1 Pose Worker chạy tuần tự stateful** (`PoseLandmarker`, `runningMode: 'VIDEO'`, cố định `pose_full.task` xuyên suốt bài).
   - Lưu **Checkpoint** định kỳ mỗi 5 giây để có thể phục hồi nếu crash/reload; chạy **Frame Reconciliation** đối soát đủ 100% frame trước khi chuyển mảng `PoseSample[]` đã xác minh sang **Scoring Worker** (`scoring.worker.ts`).
   - Hiển thị **Progress HUD** chi tiết (tiến độ %, đã xử lý, còn lại, ETA) trong suốt quá trình phân tích.
3. **Giai đoạn 3 — Xem lại Đồng bộ Đầy đủ (Synchronized Full Replay):**
   - Sau khi chấm xong, lưu `StoredRecording` (`video`, `report`, `track`, `integrityReport`) và mở `ReviewPanel.tsx` + `ReviewPlayer.tsx`.
   - Vì toàn bộ `SkeletonTrack` và `PoomsaeReport` (`live: LiveFrame[]`) được phân tích **trực tiếp từ chính file video đã ghi**, **độ lệch timebase giữa camera stream và `MediaRecorder` bị triệt tiêu hoàn toàn**: mỗi `v.currentTime` khi replay đồng bộ chính xác với khung xương (`overlay-renderer.ts:36-46,89`), cung góc khớp gối/khuỷu tay (`arc()` tại `L171-172,263-264`), tư thế (`stance`), và bảng chỉ số phân tích từng frame (`d.live.frames` tại `L97,288-298`).

### 3.2. Danh mục Kỹ thuật ĐƯỢC CHỌN vs KHÔNG CHỌN / HOÃN

#### A. Kỹ thuật ĐƯỢC CHỌN (Core Stack cho PA1 + PA7)

| Kỹ thuật | Vai trò trong kiến trúc PA1 + PA7 | Ghi chú triển khai bắt buộc |
|---|---|---|
| **Record-first, Inference-asynchronous (PA7)** | Tách hoàn toàn ghi hình khỏi suy luận AI. | 0 tranh chấp CPU/GPU/RAM/thermal khi quay; hợp nhất Live và Upload về 1 đường ống phân tích. |
| **Video Compression thay cho RAM `ImageBitmap` backlog** | Thay hàng đợi 384 MiB ảnh thô (chỉ chứa 14.5s) bằng video nén 4–6 Mbps (bài 180s chỉ ≈ 90–135 MB trên đĩa, RAM < 60–120 MB). | Ưu tiên H.264/VP8 hardware-accelerated; đánh giá lại thứ tự `vp9` hiện tại của `live-recorder.ts:10` qua benchmark Phase 0. |
| **Persistent Storage (OPFS Worker + IndexedDB Fallback)** | Lưu chunk video + `FrameManifest` + `checkpoint.json` bền vững. | Primary: OPFS `FileSystemSyncAccessHandle` trong Dedicated Worker (Chrome 102+, FF 111+, Safari 16.4+). Fallback: IndexedDB giữ 1 kết nối mở suốt phiên. |
| **Frame Reconciliation** | Đối soát 1-1 giữa `Captured / Encoded / Persisted / Decoded / Inferred` theo `FrameManifest` 10 trạng thái. | Cổng bắt buộc trước khi công bố điểm chính thức. |
| **Zero-copy Transfer (`Transferable`)** | Chuyển quyền sở hữu `ImageBitmap` / `VideoFrame` sang Worker không clone pixel. | Loại bỏ lệnh `createImageBitmap(source)` lần 2 tại `src/features/motion-core/pose.ts:190`. |
| **Web Workers & Pipeline Parallelism** | Tách Capture/Encode, Storage (OPFS/IDB), Decode, Pose Inference, và Scoring (`scoring.worker.ts`) sang các Worker riêng biệt. | Tăng throughput tổng thể, triệt tiêu Main Thread Long Tasks mà không nhân bản model hay phá trạng thái stateful. |
| **Sequential Stateful Pose Tracking (`VIDEO` mode)** | 1 instance `PoseLandmarker` (`pose_full.task`, `runningMode: 'VIDEO'`) chạy tuần tự đúng thứ tự `ptsUs` tăng nghiêm ngặt. | Tận dụng ROI tracking nội bộ của MediaPipe, đảm bảo độ mượt và độ chính xác cao nhất. |
| **Backpressure Management (Phân tầng)** | Tầng Capture live: **không bao giờ dừng camera**, dùng disk spillover xuống OPFS/IDB. Tầng Offline Decoder: **bounded window** (ví dụ 4–8 frames in-flight) tạm dừng decoder khi Pose Worker đang bận. | Đảm bảo `overflowRejected === 0` và Peak RAM ổn định. |
| **Checkpoint & Retry/Recovery** | Lưu tiến độ phân tích (`lastProcessedSeq`, partial samples) mỗi 5s; tự khởi động lại Worker nếu crash; retry cục bộ frame lỗi. | Phục hồi an toàn khi lỗi GPU/Worker/refresh tab mà không mất video đã quay. |
| **Adaptive Worker Pool (Chỉ nghiên cứu cho các tầng ĐỘC LẬP)** | Nghiên cứu điều phối worker cho các tác vụ stateless/độc lập: **decoding, preprocessing (resize/OffscreenCanvas/`CameraTracker`), postprocessing/scoring**. | **RÀNG BUỘC CỨNG:** **KHÔNG BAO GIỜ** song song hóa Stateful Pose Tracking theo cách chia frame xen kẽ hoặc làm gãy temporal state của MediaPipe `VIDEO` mode. |

#### B. Kỹ thuật KHÔNG CHỌN / HOÃN (Kèm Lý do Kỹ thuật)

| Kỹ thuật | Trạng thái | Lý do không chọn / hoãn |
|---|---|---|
| **PA6 / Live Skeleton Overlay khi đang quay** | **Hoãn (Deferred)** | Tranh chấp CPU/GPU/VRAM và gây thermal throttling trong lúc quay trên mobile/máy tầm trung; tạo độ phức tạp khớp timestamp live-vs-recorded. Chỉ xem xét lại sau khi PA1 + PA7 vận hành ổn định 100%. |
| **Stateless `IMAGE` Mode Parallel Pose Inference (PA4)** | **Không chọn** | Mất ROI tracking của MediaPipe `VIDEO` mode → phải chạy full BlazePose person detector mỗi frame, tăng jitter ở góc xoay/che khuất và tranh chấp WebGL context trên GPU đơn. |
| **Tự động hạ model `full → lite` giữa bài** | **Loại bỏ bắt buộc** | Đang tồn tại ở `session.ts:362-367`. Gây reset tracking graph giữa bài quyền và làm thay đổi sai số landmark giữa nửa đầu và nửa sau. |
| **Hard Catch-up Time Cap (Cắt xử lý khi quá thời gian)** | **Không chọn** | Xung đột trực tiếp với nguyên tắc ưu tiên toàn vẹn frame và độ chính xác chấm điểm; sẽ làm mất phần cuối bài quyền trên thiết bị yếu. |
| **Pixel Frame Interpolation (RIFE / FILM / Optical Flow)** | **Không chọn** | Nặng bất khả thi trên web và tạo ảnh tổng hợp bị mờ/ảo ảnh ở bàn chân đá nhanh; vi phạm nguyên tắc không coi dữ liệu tổng hợp là dữ liệu camera thật. |
| **Bật COOP/COEP toàn cục (Global Rollout)** | **Không bật hiện tại** | `COEP: require-corp` toàn trang sẽ chặn cross-origin `<img>` không có CORP (Google OAuth Avatar, Chat Generative UI). Tách sang kế hoạch benchmark & route-scoped rollout ở Mục 6. |

### 3.3. Thiết kế Deep-Module Seams (`codebase-design`) & Sơ đồ PA1 + PA7

Tách God-object `PoomsaeSession` (`session.ts`, 797 dòng) thành **6 Deep Modules** có interface tối giản, chỉ đặt **Seam** tại các ranh giới thực sự có ≥ 2 adapter thay thế nhau:

```mermaid
flowchart TB
  UI["PoomsaePage + Stage + SessionPanel (Progress HUD: %, processed, remaining, ETA)"]
  ORCH["PoomsaeSessionOrchestrator (Thin State Machine + Feature Flags)"]

  subgraph RECORD["Giai doan 1: Record-Only (0 tai AI, 0 live skeleton)"]
    CAP["Seam 1: CaptureRecorder (WebCodecsCaptureWorker / MediaRecorderCapture)"]
    STORE["Seam 2: PersistentMediaStore (OpfsStorageWorker / IdbChunkedStore)"]
    MAN["FrameManifest + CheckpointStore"]
  end

  subgraph ANALYZE["Giai doan 2: Full Offline Analysis (Sau khi bam Ket thuc)"]
    DEC["Seam 3: MediaDecoder (WebCodecsDecoder / EnhancedVideoDecoder VFR-aware)"]
    PRE["Independent Stage: Preprocess / CameraTracker Worker (OffscreenCanvas)"]
    POSE["Seam 4: SequentialStatefulPoseRunner (1 Worker, MediaPipe VIDEO full, Zero-copy)"]
    RECON["Module 5: FrameReconciler (10-state Manifest + Gap Classifier + Recovery)"]
    SCORE["Module 6: ScoringWorker (scorePoomsae + Quality Gate)"]
  end

  subgraph REPLAY["Giai doan 3: Synchronized Full Replay"]
    REV["ReviewPanel + ReviewPlayer + overlay-renderer (Video + Skeleton + Joint Angles + Results)"]
  end

  UI <--> ORCH
  CAP --> STORE
  CAP --> MAN
  STORE --> DEC
  DEC -- "Bounded Window (4-8 frames)" --> PRE
  PRE -- "Zero-copy Transferable" --> POSE
  POSE --> RECON
  MAN --> RECON
  RECON -- "Checkpoint every 5s" --> STORE
  RECON -- "100% Verified Ordered PoseSample[]" --> SCORE
  SCORE -- "ScoreReport + IntegrityReport" --> UI
  STORE -- "Recorded Video Blob" --> REV
  SCORE -- "SkeletonTrack + LiveFrame[]" --> REV
```

**Feature Flags kiểm soát độc lập từng Phase (`pipeline/flags.ts`):**
```typescript
export interface PoomsaePipelineFlags {
  /** Mặc định mục tiêu: 'record-first-offline' (PA7); giữ 'legacy-ram' để rollback */
  liveStrategy: 'legacy-ram' | 'record-first-offline';
  /** 'auto' | 'webcodecs' | 'mediarecorder' */
  captureBackend: 'auto' | 'webcodecs' | 'mediarecorder';
  /** 'auto' | 'opfs' | 'indexeddb' */
  storageBackend: 'auto' | 'opfs' | 'indexeddb';
  /** 'auto' | 'webcodecs' | 'video-element' */
  decoderBackend: 'auto' | 'webcodecs' | 'video-element';
  /** Luôn giữ 'sequential-stateful' cho Pose Tracking */
  inferenceStrategy: 'sequential-stateful';
  /** PA1: Chuyển scorePoomsae sang Scoring Worker */
  scoringInWorker: boolean;
  /** PA1: Transfer trực tiếp ImageBitmap/VideoFrame không clone lần 2 */
  zeroCopyPoseTransfer: boolean;
  /** Cấm hạ model full -> lite giữa bài (bắt buộc true) */
  forbidMidRunDowngrade: boolean;
  /** Phase 4: Chỉ bật khi benchmark chứng minh không làm mất động tác nhanh */
  experimentalTemporalRecovery: boolean;
}
```

---

## 4. Chính sách Không giới hạn cứng Catch-up Time, Thứ tự Ưu tiên & Progress HUD

### 4.1. Thứ tự Ưu tiên 6 Cấp Bất biến
Hệ thống **không áp đặt trần cứng thời gian chờ sau ghi (Catch-up Time Limit)**. Mọi quyết định kỹ thuật, hàng đợi và điều phối tài nguyên phải tuân thủ nghiêm ngặt thứ tự ưu tiên sau:

1. **Cấp 1 — Toàn vẹn & Đầy đủ Frame (Frame Completeness & Integrity):** Bảo toàn tối đa frame ghi được xuống đĩa; 100% frame đã lưu phải được giải mã và đưa qua suy luận hoặc báo cáo lỗi tường minh.
2. **Cấp 2 — Độ chính xác Pose Estimation & Tracking:** Duy trì cố định model `pose_full.task` và trạng thái stateful `VIDEO` mode xuyên suốt bài quyền.
3. **Cấp 3 — Tính nhất quán theo Thời gian (Temporal Consistency):** Đúng thứ tự `ptsUs` tăng nghiêm ngặt, tôn trọng VFR thực tế, không tạo bước nhảy giả.
4. **Cấp 4 — Độ chính xác Chấm điểm Poomsae (Poomsae Scoring Accuracy):** Không làm sai lệch góc khớp, đỉnh đòn (`tPeak`), thời gian giữ tấn (`tHold`), vận tốc/nhịp (`snap`, `rhythmTempo`) và tổng điểm.
5. **Cấp 5 — Độ ổn định & Khả năng Phục hồi (Stability & Recoverability):** Không OOM, không crash tab, có checkpoint phục hồi khi gián đoạn.
6. **Cấp 6 — Tốc độ & Thời gian chờ (Speed / Wait Time):** Chỉ tối ưu tốc độ thông qua các kỹ thuật **không đánh đổi** Cấp 1–5 (Zero-copy, Pipeline Parallelism, WebCodecs HW decode, Worker cho các tầng độc lập).

### 4.2. Các Hành vi Bị Cấm Tuyệt đối
- **CẤM** bỏ qua frame (frame skipping) hoặc lấy mẫu thưa (frame sampling) trong lúc phân tích để rút ngắn thời gian chờ.
- **CẤM** tự động hạ cấp model `full → lite` giữa bài quyền (gỡ bỏ hoàn toàn cơ chế tại `session.ts:362-367`).
- **CẤM** giảm độ phân giải/chất lượng đầu vào model dưới ngưỡng chuẩn chỉ để tăng FPS inference.
- **CẤM** công bố điểm chính thức (Official Score) trước khi hoàn tất bước **Frame Reconciliation** trên toàn bộ bản ghi.

### 4.3. Thiết kế Progress HUD Sau Ghi hình (Post-Recording Analysis HUD)
Vì không đặt giới hạn cứng thời gian chờ, trải nghiệm người dùng phụ thuộc trực tiếp vào khả năng minh bạch hóa tiến trình. Thiết kế bám sát 3 seam đã xác minh (`session.ts:717-748`, `Stage.tsx:66-68,226-243`, `SessionPanel.tsx:92-117`) và nguyên tắc giao diện sạch, rõ ràng, không cuộn ngang trên mobile 320–430px:

- **Dữ liệu mở rộng trong `SessionState` (`pipeline/session.ts`):**
  - `analysisStage`: `'decoding' | 'inferring' | 'reconciling' | 'scoring'`
  - `totalFrames`: tổng số frame cần xử lý (từ `FrameManifest` hoặc `QueueMetrics.accepted` khi đã đóng nguồn)
  - `processedFrames`: số frame đã hoàn tất inference (`QueueMetrics.processed`)
  - `remainingFrames`: `Math.max(0, totalFrames - processedFrames)`
  - `progress`: `totalFrames > 0 ? processedFrames / totalFrames : null` (0.0 → 1.0)
  - `etaSeconds`: tính theo **EMA tốc độ xử lý** ($\text{rate}_{\text{ema}}$ frames/s cập nhật mỗi 500ms, làm mượt tránh nhảy số đột ngột): `remainingFrames / Math.max(0.1, rateEma)`. Hiển thị `"Đang ước tính..."` trong 2 giây đầu khi chưa đủ mẫu.
- **Vị trí hiển thị trên UI:**
  1. **`Stage.tsx` (`L68, L226-243`):** Mở rộng `busyOverlay` và thanh tiến trình đáy sân đấu áp dụng cho cả `mode === 'live' && phase === 'draining'`, hiển thị thanh tiến trình mượt, `%` hoàn thành và nhãn giai đoạn hiện tại.
  2. **`SessionPanel.tsx` (`L92-117`):** Thay dòng thông báo 1 dòng hiện tại bằng khối **Analysis Progress Card** gồm:
     - Thanh `role="progressbar"` (`aria-valuenow`, `aria-valuemin="0"`, `aria-valuemax="100"`).
     - Bốn chỉ số rõ ràng dùng `font-variant-numeric: tabular-nums` (không rung giật số), bố cục grid 2×2 trên màn hình hẹp (320–430px) và 4 cột trên desktop để **tuyệt đối không cuộn ngang**:
       - **Tiến độ:** `64%`
       - **Đã xử lý:** `1.152 / 1.800 frame`
       - **Còn lại:** `648 frame`
       - **Ước tính còn lại (ETA):** `~24 giây`
     - Thông điệp trấn an ngắn gọn: *"Đang phân tích toàn bộ khung hình ở độ chính xác cao nhất (không bỏ sót frame)."*

---

## 5. Chính sách Xử lý Gap > 0.25s & Frame Reconciliation

### 5.1. Vấn đề Hiện tại & Quy tắc Bất biến
Audit `src/features/support/tools/poomsae/core/smoothing.ts:91-113` và `core/scoring.ts:143-164` xác nhận:
- `segmentTrack()` hiện cắt cứng chuỗi tại mọi khoảng trống `f.t - prev.t > 0.25s` (`maxGapS = 0.25`) và loại bỏ frame có `meanVisibility < 0.5`.
- `scorePoomsae()` tại `scoring.ts:147` **chỉ chấm duy nhất segment dài nhất** (`segments.reduce(...)`), âm thầm bỏ qua mọi đoạn còn lại trong bài quyền (chỉ ghép `liveOverAll` cho overlay hiển thị, không tính vào điểm/kỹ thuật).

**Quy tắc bất biến mới:** **TUYỆT ĐỐI KHÔNG âm thầm bỏ qua các đoạn bài quyền hoặc chỉ chấm đoạn dài nhất.** Mọi gap `> 0.25s` phải được chẩn đoán nguyên nhân, ưu tiên khôi phục bằng Reconciliation trước, và nếu không thể khôi phục thì phải báo cáo tường minh kèm đánh giá tác động lên độ tin cậy điểm số.

### 5.2. Phân loại 5 Nguyên nhân Gốc của Gap > 0.25s

| # | Nguyên nhân gốc | Trạng thái trong `FrameManifest` | Khả năng khôi phục | Hành động bắt buộc |
|---|---|---|---|---|
| **1** | **Frame đã được ghi nhưng chưa được phân tích** | `persisted_unverified` / `decoded_pending` | **100% khôi phục được** | Chạy tiếp decoder + stateful inference cho các frame còn thiếu; không được chấm điểm trước khi `pending === 0`. |
| **2** | **Inference thất bại / lỗi Worker / mất WebGL context** | `inference_failed` | **Khôi phục được** | Retry cục bộ; nếu lỗi WebGL/Worker → khởi động lại Worker (hoặc chuyển CPU delegate) và **reprocess từ keyframe trước đó (kèm warm-up 25 frame)** để phục hồi đúng trạng thái stateful `VIDEO`. |
| **3** | **Landmark không hợp lệ / độ tin cậy thấp (`meanVisibility < 0.5`)** | `low_visibility_invalid` | **Khôi phục một phần / Chẩn đoán** | Kiểm tra lại bằng reprocess với ngữ cảnh thời gian đầy đủ (tránh trường hợp tracking bị lạc do lỗi thoáng qua); nếu vẫn mờ/thiếu sáng/mất khớp thực sự → gắn nhãn vùng chất lượng thấp. |
| **4** | **Che khuất / mất người khỏi khung hình (Occlusion / Out-of-frame)** | `inferred_no_pose` | **Không khôi phục ảnh thật được** | Phân biệt rõ đây là lỗi khung hình/góc quay (không phải lỗi mất frame của pipeline). Đánh dấu khoảng che khuất trên timeline replay và áp dụng Chính sách Gap không thể khôi phục (Mục 5.4). |
| **5** | **Thực sự thiếu trong nguồn video / camera / OS** | `camera_undelivered` / `capture_dropped` / `encode_dropped` / `persist_failed` | **Không khôi phục được** | Ghi nhận chính xác mốc thời gian & thời lượng mất nguồn trong `IntegrityReport`; tuyệt đối không bịa frame giả. |

### 5.3. Chuỗi Vòng đời 10 Trạng thái & Quy trình Frame Reconciliation
Mở rộng `integrity.ts` thành `FrameReconciler` với 10 trạng thái chuẩn hóa (`camera_undelivered`, `capture_dropped`, `encode_dropped`, `persist_failed`, `persisted_unverified`, `decoded_pending`, `inference_failed`, `inferred_no_pose`, `low_visibility_invalid`, `valid_pose`, kèm cờ `duplicate_or_ooo` ở bộ đếm ngoại lệ):

1. **Bước 1 — Đối soát Manifest:** So sánh `persisted_frames` với `decoded_frames` và `inferred_frames`. Nếu còn bất kỳ `persisted_unverified` hoặc `decoded_pending` nào → **chặn Scoring**, quay lại pha giải mã/suy luận.
2. **Bước 2 — Retry & Stateful Reprocess:** Với nhóm `inference_failed` hoặc nghi ngờ lạc tracking sau reset Worker → giải mã lại từ IDR keyframe gần nhất phía trước (có **warm-up ≥ 25 frame**) hoặc **reprocess toàn bộ video** nếu có nhiều điểm đứt gãy, đảm bảo 100% chuỗi đi qua một đồ thị stateful `VIDEO` liền mạch.
3. **Bước 3 — Gap Audit:** Quét toàn bộ chuỗi `PoseSample[]` đã sắp xếp theo `ptsUs` tăng dần để phát hiện mọi khoảng trống `gap > thresholdS` và gắn đúng 1 trong 5 nguyên nhân gốc ở Mục 5.2.

### 5.4. Chính sách Đối với Gap Thực sự Không thể Khôi phục (Truly Unrecoverable Gaps)
Khi gap `> thresholdS` thuộc Nguyên nhân 4 (che khuất/ra khỏi khung) hoặc Nguyên nhân 5 (mất nguồn thực sự):
1. **Cảnh báo tường minh (Explicit Warning):** Hiển thị banner cảnh báo trên trang kết quả và đánh dấu trực tiếp dải màu đỏ/vàng trên thanh timeline của `ReviewPlayer.tsx` (ghi rõ mốc thời gian `t_start → t_end`, thời lượng gap, và nguyên nhân).
2. **Phân loại Mức độ Ảnh hưởng Chấm điểm (Scoring Impact Classification):**
   - `none`: 0 gap không khôi phục.
   - `minor_localized`: 1–2 gap ngắn ở pha chuyển tiếp/đứng nghỉ, tổng thời lượng mất `< 3%` bài quyền và không cắt vào đỉnh đòn.
   - `major_structural`: tổng thời lượng mất `3% – 10%` bài quyền hoặc xảy ra trong pha kỹ thuật chính (`techniques`/`holds`).
   - `invalid_run`: mất `> 10%` bài quyền, hoặc có gap đơn lẻ `> 1.5s`, hoặc chia cắt bài quyền khiến đoạn hợp lệ bao phủ `< 85%` tổng thời lượng.
3. **Cấm coi dữ liệu nội suy là dữ liệu thật:** Mọi nội suy landmark cho gap nhỏ (`1.5 * dt < gap <= thresholdS`) phải gắn cờ `interpolated: true` trong dữ liệu trung gian, không tính vào tỷ lệ `valid_pose` thật, và **không bao giờ nội suy bắc cầu qua gap dài không thể khôi phục**.
4. **Cổng Chất lượng & Hạ Độ tin cậy (Confidence Downgrade / Quality Gate):**
   - `minor_localized` → công bố điểm kèm nhãn `confidenceTier: 'medium'` và cảnh báo vùng bị ảnh hưởng.
   - `major_structural` → hạ xuống `confidenceTier: 'low'`, hiển thị rõ các đoạn chưa được chấm đầy đủ thay vì âm thầm chấm 1 đoạn rồi gắn mác điểm chính thức hoàn chỉnh.
   - `invalid_run` → **Từ chối công bố Điểm Chính thức độ tin cậy cao** (`officialScoreEligible: false`), chỉ hiển thị bản xem trước chẩn đoán + hướng dẫn người dùng quay lại (ví dụ: đứng lùi lại để trọn khung hình, cải thiện ánh sáng).

### 5.5. Kế hoạch Đánh giá lại Thực nghiệm Ngưỡng `0.25s` cho Động học Taekwondo
Không mặc định `maxGapS = 0.25s` (hiện đang hardcode ở `core/smoothing.ts:92` và `ui/overlay-data.ts:37`) là ngưỡng tối ưu cho Taekwondo:
- **Bối cảnh vật lý Taekwondo:** Một cú đá nhanh (`apChagi`, `dollyoChagi`, `yeopChagi`) từ lúc co gối đến đỉnh đòn chỉ diễn ra trong **0.20–0.35 giây** (6–10 frame ở 30fps) — nếu gap `0.25s` rơi đúng đỉnh đòn thì nội suy tuyến tính sẽ san phẳng hoàn toàn đỉnh đòn! Ngược lại, một pha xoay người 180°/270° (`turn`) có thể gây tự che khuất (self-occlusion) thoáng qua ~0.25–0.35s mà sau đó tư thế vẫn liên tục.
- **Thí nghiệm thực nghiệm (Phase 0 & Phase 4):**
  - Chạy **Artificial Gap Injection** trên 3 video thật `public/video_test_task/poomsae/*` (che/xóa có kiểm soát các cửa sổ `0.15s`, `0.25s`, `0.35s`, `0.50s` tại 3 loại pha: *đứng giữ tấn*, *xoay người*, *đỉnh đòn đá/đấm*).
  - Đo `Joint Angle Error (MAE)` và `Scoring Deviation (ΔAccuracy, ΔPresentation, ΔTotal)` cho từng ngưỡng.
  - Từ dữ liệu thực nghiệm, chốt ngưỡng tách đoạn phù hợp (hoặc ngưỡng phân tách theo pha chuyển động) trước khi đụng vào bất kỳ hằng số nào trong `core/smoothing.ts`.

---

## 6. COOP/COEP & WASM Multithreading: Kế hoạch Benchmark Riêng & Triển khai An toàn

### 6.1. Hiện trạng & Lý do KHÔNG Bật COOP/COEP Toàn cục Hiện tại
Audit trực tiếp cấu hình và mã nguồn TaekLink-web cho thấy:
- **Hiện trạng headers:** `vite.config.ts:20-32` không cấu hình COOP/COEP; `vercel.json:3-8` chỉ đặt `Cache-Control` cho `/assets/(.*)`; `motion.vite.ts:88` chỉ đặt `Cross-Origin-Resource-Policy: same-origin` cho các route motion cục bộ (`/__motion/`, `/video_test_task/`, `/.motion-local/`). Do đó `window.crossOriginIsolated === false`.
- **Tài nguyên của `/support/poomsae`:** 100% same-origin (`public/game/adventure/motion/v1/{pose.task,pose_full.task,wasm/*}` qua `src/features/game/adventure/motion/production-pose-assets.ts:49-50` và `blob:` cục bộ); `index.html` không nhúng font/script/iframe từ CDN ngoài.
- **Rủi ro gãy tính năng nếu bật `COEP: require-corp` toàn cục:**
  - Chặn toàn bộ thẻ `<img>` cross-origin không trả về header `Cross-Origin-Resource-Policy`: ảnh đại diện Google OAuth (`src/components/ui/Avatar/index.tsx:23`), ảnh ngoài trong Chat Generative UI (`src/features/chat/generative-ui/components/GenerativeComponent.tsx:51,74,75,88,89`), và ảnh ngoài trong chat/knowledge views.
  - Dù `supabase.auth.signInWithOAuth` dùng full-page redirect (`/auth/callback`) chứ không dùng popup và API backend (`src/config/env.config.ts:3-8`) dùng CORS `fetch`, `COOP: same-origin` vẫn cắt `window.opener` trên toàn app.

**Quyết định:** **KHÔNG bật COOP/COEP toàn cục trong các Phase 0–3.** Toàn bộ kiến trúc PA1 + PA7 hoạt động đầy đủ không cần `SharedArrayBuffer`.

### 6.2. Kế hoạch Benchmark Riêng biệt (Isolated Benchmark Plan — Phase 4)
Trước khi quyết định bật `COOP/COEP` cho `/support/poomsae`, chạy benchmark tách biệt trên 3 video thật (`quyen_1(1).mp4`, `quyen_1(2).mp4`, `quyen_2.mp4`) so sánh trực tiếp 6 tổ hợp backend:

| Tổ hợp thử nghiệm | Mục tiêu đo | Thiết bị kiểm chứng |
|---|---|---|
| **B1:** WASM SIMD (1 thread, `crossOriginIsolated=false`) | Baseline CPU hiện tại | Desktop CPU-only, Android tầm trung |
| **B2:** WASM Multithreading (2 / 4 / 8 threads + `SharedArrayBuffer`, `crossOriginIsolated=true`) | Đo hệ số tăng tốc thực tế & mức tiêu thụ RAM/nhiệt | Desktop CPU-only, Android tầm trung, iOS Safari |
| **B3:** WebGL2 GPU Delegate (1 Pose Worker) | So sánh tốc độ & độ ổn định GPU vs WASM Threads | Desktop iGPU/dGPU, Android, iOS Safari |
| **B4:** Pipeline Parallelism (Dedicated Web Workers cho Decode / Preprocess / Pose / Scoring) | Đo độ giảm Main Thread Blocking & tổng thời gian xử lý | Tất cả nhóm thiết bị |
| **B5:** Hardware vs Software Video Encode/Decode (`WebCodecs prefer-hardware` vs `MediaRecorder` H.264/VP8/VP9) | Đo tốc độ decode/encode, CPU%, thermal drift & sai lệch landmark | Desktop (Chrome/FF/Safari), Android, iOS |
| **B6:** CPU vs GPU Numerical Parity | So sánh `MPJPE`, `Joint Angle MAE`, `Scoring Deviation` giữa CPU (float32) và GPU (float16) | 3 video thật `public/video_test_task/poomsae/*` |

### 6.3. Chiến lược Triển khai An toàn (Chỉ kích hoạt nếu Benchmark đạt ngưỡng)
Chỉ xem xét kích hoạt `COOP/COEP` khi benchmark chứng minh **WASM Multithreading tăng tốc ≥ 1.4x** trên nhóm thiết bị CPU-only/fallback mà không tăng tỷ lệ crash/OOM và không làm sai lệch điểm (`ΔTotal <= 0.1`):
1. **Phương án ưu tiên — Route-scoped Headers cho `/support/poomsae`:**
   - Chỉ gắn `Cross-Origin-Opener-Policy: same-origin` và `Cross-Origin-Embedder-Policy: require-corp` cho route `/support/poomsae` và `/support/poomsae/(.*)` (`ROUTES.SUPPORT_POOMSAE` trong `src/constants/route.constants.ts:25`) tại `vercel.json` và Vite dev/preview middleware.
   - **Xử lý SPA Navigation Caveat:** Trong ứng dụng React Router SPA, điều hướng client-side từ `/` hoặc `/support` sang `/support/poomsae` **không reload document**, nên `window.crossOriginIsolated` vẫn là `false`. Để kích hoạt isolation an toàn mà không ảnh hưởng toàn app, đường dẫn vào `/support/poomsae` phải dùng full-document navigation (`<a href="/support/poomsae">` hoặc kiểm tra 1 lần khi mount: nếu flag `wasmThreadsEnabled && !window.crossOriginIsolated` thì thực hiện hard reload 1 lần có chống vòng lặp bằng `sessionStorage`).
2. **Phương án thay thế (cần kiểm chứng tương thích Safari):**
   - Kiểm tra CORP trên toàn bộ tài nguyên ảnh hoặc đánh giá `COEP: credentialless` (giữ được no-cors `<img>` trên Chromium/Firefox nhưng **Safari hiện chưa hỗ trợ `credentialless`**, nên vẫn cần fallback mượt về WASM SIMD 1-thread).

---

## 7. Bộ Testcase Video Thực tế, 13 Chỉ số Ưu tiên & Kế hoạch Thử nghiệm Camera Thật

### 7.1. Bảng Metadata Thực tế — Bộ Video `public/video_test_task/poomsae/`
Đã trích xuất và kiểm chứng chéo bằng cả `ffprobe` và Node MP4 box parser (tất cả 3 file đều là faststart: `ftyp` @0, `moov` @28 dài 15.5–20.5 KB, `mdat` theo sau; brand `mp42`, Core Media Video/Audio):

| File | Kích thước | Thời lượng | Độ phân giải (Coded / Display / Rot) | Codec / Profile / Màu | Bitrate (Tổng / Video / Audio) | Tổng Frame | Avg FPS | VFR / `stts` Delta | Keyframes (`stss`) & GOP | B-frames / `ctts` / `elst` |
|---|---|---|---|---|---|---:|---:|---|---|---|
| `quyen_1(1).mp4` | 6,786,388 B (6.47 MiB) | 24.900 s | 720×1280 / 720×1280 / 0° | H.264 High L3.1 (`avc1`, `64001f`, `yuv420p`, `bt709`) + AAC-LC 44.1kHz stereo | 2,180 / 2,049 / 126 kbps | **747** | 30.000 | **CFR** (1 entry, `20/600s` = 33.333 ms chính xác) | **6** (`[1, 150, 299, 448, 597, 744]`), GOP 147–149 (med 149, avg 148.6 ≈ **4.95 s**) | `has_b_frames=2`, `ctts` (747), `elst` (`mediaTime=40`) |
| `quyen_1(2).mp4` | 6,640,639 B (6.33 MiB) | 24.667 s | 720×1280 / 720×1280 / 0° | H.264 High L3.1 (`avc1`, `64001f`, `yuv420p`, `bt709`) + AAC-LC 44.1kHz stereo | 2,154 / 2,021 / 128 kbps | **740** | 30.000 | **CFR** (1 entry, `20/600s` = 33.333 ms chính xác) | **5** (`[1, 150, 299, 446, 593]`), GOP 147–149 (med 149, avg 148.0 ≈ **4.93 s**) | `has_b_frames=2`, `ctts` (740), `elst` (`mediaTime=40`) |
| `quyen_2.mp4` | 9,004,580 B (8.59 MiB) | 33.433 s | 720×1280 / 720×1280 / 0° | H.264 High L3.1 (`avc1`, `64001f`, `yuv420p`, `bt709`) + AAC-LC 44.1kHz stereo | 2,155 / 2,023 / 126 kbps | **1,003** | 30.000 | **CFR** (1 entry, `20/600s` = 33.333 ms chính xác) | **7** (`[1, 150, 299, 448, 597, 746, 893]`), GOP 147–149 (med 149, avg 148.67 ≈ **4.96 s**) | `has_b_frames=2`, `ctts` (1,003), `elst` (`mediaTime=40`) |

**Phát hiện kỹ thuật quan trọng từ 3 file video thật trên codebase hiện tại:**
1. `mp4-info.ts` đọc chính xác `{ frameCount, fps, durationSec }` trên 3 file strict-CFR này, nhưng có lỗi container tại `mp4-info.ts:94` (hardcode `body: 8`, sẽ vỡ nếu `moov` dùng 64-bit extended size `size === 1`), và **thiếu hoàn toàn** `stss`, bảng PTS từng frame cho VFR, `ctts`, `elst` (`mediaTime=40` ticks = 2 frames), `stsd` (`avcC`), `tkhd` (rotation), `stsz`, `stco`.
2. **Nút thắt chí mạng tại `frame-source-video.ts:156-183`:** `feedVideo()` seek từng frame một (`747 / 740 / 1,003` lần seek) trên video có **GOP ~149 frame (~5 giây) và 2 B-frames**. Mỗi lần seek trong GOP buộc bộ giải mã chạy lại từ IDR keyframe trước đó (độ phức tạp xấu nhất `O(N × GOP)` thay vì giải mã tuyến tính `O(N)`). Đây là bằng chứng rõ ràng cho nhu cầu chuyển sang **Sequential Decoder** (WebCodecs `VideoDecoder` + MP4/WebM demuxer hoặc playback-driven `rVFC` khi fallback).

### 7.2. Kịch bản Kiểm thử Bắt buộc trên Bộ Video Thật & Fault Injection

1. **Exact Demux / Decode Frame & Timestamp Verification (100% Coverage, Không Sampling):**
   - Số frame giải mã ra phải khớp chính xác **100%** (`747`, `740`, `1,003` frames), thứ tự `ptsUs` tăng nghiêm ngặt, tôn trọng `ctts` + `elst` offset, **0 frame bị bỏ qua / 0 sampling**.
   - Bổ sung 1 video VFR tổng hợp (hoặc quay từ điện thoại thiếu sáng) và 1 video WebM từ `MediaRecorder` để xác minh đường dẫn VFR & WebM.
2. **Kiểm thử Động học Taekwondo:**
   - Kiểm tra độ ổn định landmark, góc khớp (`kneeL/R`, `elbowL/R`, `trunkLean`) và thời điểm đỉnh đòn (`tPeak`, `tHold`) tại các pha: đá/đấm tốc độ cao, tự che khuất (occlusion), xoay người 90°/180°/270°, chuyển tấn (`apKubi`, `apSeogi`, `dwitKubi`).
3. **Kiểm thử Đồng bộ Replay vs Skeleton / Joint Angles / Analysis Results:**
   - Tại các mốc kiểm tra đại diện (đầu bài, đỉnh đòn, giữa bài, cuối bài) trên `ReviewPlayer.tsx`: so sánh `v.currentTime` với `SkeletonTrack.t`, góc khớp vẽ bởi `arc()` (`overlay-renderer.ts:171-172,263-264`) và `d.live.frames` (`overlay-renderer.ts:97`). Tiêu chuẩn: sai lệch đồng bộ `|t_video - t_overlay| <= 16.7 ms` (≤ 1/2 frame ở 30fps), không bị lật ngược trái/phải (`unmirrored`), không mất duration trên WebM.
4. **Bộ Fault Injection Tests (Tiêm lỗi có kiểm soát):**
   - **CPU overload:** `debugInferenceDelayMs = 80ms` (12.5 FPS) trên bài 120s @ 30fps → xác minh `overflowRejected === 0`, không cắt bài, phân tích đủ 100%, HUD cập nhật % & ETA mượt.
   - **Queue full (Bounded Decoder Window):** Giới hạn decoder window = 4 frames khi Pose Worker chậm 5x → xác minh backpressure tạm dừng decoder, Peak RAM không tăng, 0 frame bị mất.
   - **Worker crash:** Gọi `worker.terminate()` đột ngột giữa phiên phân tích → xác minh tự tạo lại Worker mới, khôi phục từ checkpoint + warm-up keyframe, hoàn tất 100%.
   - **Inference error cục bộ:** Giả lập `detectAsync` throw 1 lần (retry pass) và 3 lần (vượt max retry) → xác minh `FrameReconciler` ghi nhận đúng `inference_failed`, không treo, không âm thầm bỏ qua.
   - **GPU context loss:** Kích hoạt `debugGpuFailure: 'run'` → xác minh không mất video đã lưu trên OPFS/IDB, chuyển CPU delegate và reprocess hoàn tất.
   - **Storage interruption / Quota exceeded:** Giả lập `QuotaExceededError` hoặc lỗi ghi OPFS → xác minh fallback sang `IdbChunkedStore` hoặc cảnh báo rõ ràng, không crash tab.
   - **Out-of-order / Duplicate PTS:** Tiêm PTS trùng hoặc giảm → xác minh phát hiện `duplicate_or_ooo`, không bao giờ truyền timestamp giảm vào `detectForVideo`.

### 7.3. 13 Chỉ số Ưu tiên (Primary Benchmark Metrics) & Giới hạn Quan sát Trình duyệt

| # | Chỉ số Ưu tiên | Công thức / Nguồn đo | Ngưỡng Mục tiêu | Giới hạn Quan sát của Trình duyệt |
|---|---|---|---|---|
| **1** | **Frame Coverage Rate** | Hệ thống: $N_{\text{inf}} / \max(1, N_{\text{per}})$; Đầu-cuối: $N_{\text{inf}} / \max(1, N_{\text{obs}})$ | Hệ thống = **100%** | Tách riêng 2 tỷ lệ; không che giấu `sourceDropped` ở tầng OS/driver. |
| **2** | **Reconciliation Match Rate** | $(N_{\text{valid}} + N_{\text{nopose}} + N_{\text{lowvis}} + N_{\text{fail}}) / N_{\text{per}}$ | **100%** (mọi frame có trạng thái) | Với `MediaRecorder`, chỉ biết chính xác $N_{\text{per}}$ sau khi demux/decode. |
| **3** | **Overflow Rejected Frames** | Tổng frame bị queue từ chối (`N_ovf`) | **= 0** | Chính xác tuyệt đối ở tầng JS. |
| **4** | **Source Dropped Frames** | Delta `meta.presentedFrames` (rVFC) hoặc gap heuristic (TrackProcessor) | Giảm tối đa; báo cáo trung thực | Trình duyệt không lộ bộ đếm drop phần cứng của camera driver; không tuyên bố "0 drop tuyệt đối" khi `exactDropCount === false`. |
| **5** | **Pose Landmark Error (MPJPE)** | $\frac{1}{N \cdot 33}\sum_{t,j} \|\hat{p}_{t,j} - p^{\text{ref}}_{t,j}\|_2$ (cm) so với baseline không nén `pose_full.task` | $\le 1.5\text{ cm}$ | Cần chạy trên cùng video gốc & cùng model `pose_full.task`. |
| **6** | **Joint Angle Error (MAE)** | $\frac{1}{N}\sum |\hat{\theta}_t - \theta^{\text{ref}}_t|$ (độ) cho `elbowL/R`, `kneeL/R`, `trunkLean` | $\le 1.5^\circ$ | Đo riêng cả pha giữ tấn và pha đỉnh đòn nhanh. |
| **7** | **Temporal Jitter** | RMS đạo hàm bậc 2 (gia tốc khớp cổ tay/cổ chân) tại các pha giữ tấn (`holds`) | Không tăng so với baseline | Tránh tối ưu làm giảm jitter giả tạo nhưng làm tù đỉnh đòn. |
| **8** | **Poomsae Scoring Deviation** | $|\text{Score}_{\text{candidate}} - \text{Score}_{\text{baseline}}|$ (Accuracy, Presentation, Total, Deductions) | $\Delta\text{Total} \le 0.1$ điểm | Khóa nguyên thuật toán `core/scoring.ts` & fixture `koryo-run.json.gz`. |
| **9** | **Replay-to-Skeleton Sync Error** | $|t_{\text{videoFrame}} - t_{\text{overlaySample}}|$ tại các mốc kỹ thuật trên `ReviewPlayer.tsx` | $\le 16.7\text{ ms}$ (≤ 0.5 frame @30fps) | Phụ thuộc độ chính xác `HTMLVideoElement.currentTime` của từng trình duyệt. |
| **10** | **Inference Latency P50/P95/P99 & Thermal Drift** | Phân vị `inferenceMs` toàn phiên; tỷ số $\text{P95}_{\text{cuối}} / \text{P95}_{\text{đầu}}$ | Ghi nhận & cảnh báo nếu drift > 50% | Trình duyệt không có API đọc nhiệt độ CPU/GPU trực tiếp → suy đoán qua drift. |
| **11** | **Peak RAM / VRAM Usage** | `performance.measureUserAgentSpecificMemory()` / Chrome DevTools / Xcode Instruments | **≤ 120 MB** khi ghi (bài 180s) | Safari/Firefox không hỗ trợ `performance.memory` → bắt buộc đo bằng DevTools/OS profiler. |
| **12** | **Main Thread Blocking Time** | Tổng thời gian Long Tasks (`PerformanceObserver('longtask')` > 50ms) khi ghi & phân tích | Giảm **≥ 70%** so với PA0 | Safari iOS không hỗ trợ `longtask` → đo bổ sung bằng `rAF` frame-delta jitter. |
| **13** | **Storage Throughput, Post-Recording Time & ETA Accuracy** | $\text{BytesWritten}/\sum t_{\text{write}}$ (MB/s); $T_{\text{analyze}} = t_{\text{done}} - t_{\text{stop}}$; sai số ETA $|t_{\text{rem,est}} - t_{\text{rem,real}}|$ | Storage ≥ 10 MB/s; ETA sai lệch ≤ 20% sau 20% tiến độ | Đo thực tế trong Storage Worker & Session Telemetry. |

> *Ghi chú:* Ngoài 13 chỉ số ưu tiên trên, Phase 0 harness vẫn log đầy đủ bộ chỉ số chẩn đoán chi tiết (`Camera Frames Observed`, `Captured`, `Encoded`, `Persisted`, `Decoded`, `Inference Completed`, `Valid Pose`, `Failed`, `Duplicate`, `Effective Capture FPS`, `Inference FPS`, `Queue Backlog`, `End-to-end Latency`).

### 7.4. Kế hoạch Thử nghiệm Camera Thật (Real-Camera Test Plan — Desktop & Mid-range Mobile)
**Nguyên tắc bắt buộc:** Video quay sẵn trong `public/video_test_task/poomsae/` chỉ kiểm chứng được tầng Decode → Inference → Reconciliation → Scoring → Replay, **KHÔNG THAY THẾ ĐƯỢC thử nghiệm Camera thật** (vì video file có CFR ổn định, không có auto-exposure VFR, không có áp lực đồng thời từ camera ISP + encoder + OPFS write + thermal throttling).

| Nền tảng | Thiết bị & Trình duyệt | Kịch bản Quay Thật Bắt buộc | Tiêu chí Kiểm chứng Đặc thù |
|---|---|---|---|
| **Desktop** | Laptop văn phòng tầm trung (i5/Ryzen 5 hoặc CPU-only i3, 8–16 GB RAM) — **Chrome, Edge, Firefox** | Quay 720p@30 và 480p@30 trong **30s, 60s, 180s** (đủ ánh sáng & thiếu sáng để kích hoạt VFR); bài đi quyền có đá nhanh + xoay người + đi khuất khung hình 0.5s. | `overflowRejected === 0`; `WebCodecs` (Chrome/Edge) & `MediaRecorder` fallback (Firefox) đều lưu OPFS thành công; CPU% & Main Thread Long Tasks thấp khi ghi; Replay đồng bộ khớp 100%; thử đóng/reload tab giữa lúc phân tích để kiểm tra Checkpoint Recovery. |
| **Mid-range Mobile (Android)** | Snapdragon 6xx/7xx hoặc Dimensity tương đương, 4–6 GB RAM — **Chrome Android** | Quay **60s và 180s @ 720p30** liên tục 2 bài kế tiếp nhau (kiểm tra nhiệt độ); thử chuyển tab/tắt màn hình 5s rồi quay lại; kiểm tra chế độ thiếu dung lượng bộ nhớ. | Peak RAM ≤ 120 MB; không bị kill tab; phát hiện đúng VFR thực tế của camera Android; kiểm tra OPFS `SyncAccessHandle` throughput; đo `Post-Recording Processing Time`, Progress HUD (%, processed, remaining, ETA) không cuộn ngang ở 360px/375px/412px. |
| **Mid-range Mobile (iOS)** | iPhone 12–14 (iOS 17 & iOS 18+) — **Safari iOS** | Quay **60s và 180s @ 720p30** (MediaRecorder MP4 H.264 & WebCodecs trên iOS 18+); kiểm tra OPFS Worker + IndexedDB fallback (Private Mode); kiểm tra xoay dọc/ngang & Replay. | Không bị Safari kill tab do giới hạn RAM (~1–1.5 GB); không rò rỉ `VideoFrame`/`ImageBitmap` (luôn `.close()` trong `finally`); replay video + skeleton + góc khớp đồng bộ mượt mà. |

---

## 8. Lộ trình Triển khai theo Phase có Cổng Kiểm soát (Strict Gated Roadmap)

Mọi Phase đều được bảo vệ bởi `PoomsaePipelineFlags`, chỉ chuyển sang Phase tiếp theo khi đạt **100% Acceptance Criteria** của Phase hiện tại.

---

### Phase 0: Benchmark Harness & Baseline (1 tuần)

1. **Mục tiêu (Goal):** Xây dựng hệ thống đo đạc tự động & thu thập số liệu chuẩn (Baseline PA0) trên 3 video thật `public/video_test_task/poomsae/*` và camera thật (Desktop + Mobile) trước khi thay đổi kiến trúc.
2. **Công nghệ & Thuật toán được chọn:** `PerformanceObserver('longtask')`, bộ tính phân vị P50/P95/P99 trượt, `PoomsaePipelineFlags`, schema `FrameManifest` telemetry, kịch bản so sánh codec (`H.264` vs `VP8` vs `VP9` trên `MediaRecorder`) và thí nghiệm Artificial Gap Injection (`0.15s / 0.25s / 0.35s / 0.50s`).
3. **Điều kiện tiên quyết (Prerequisites):** Phê duyệt tài liệu kế hoạch này; giữ nguyên 3 video chuẩn `quyen_1(1).mp4`, `quyen_1(2).mp4`, `quyen_2.mp4` trong `public/video_test_task/poomsae/`.
4. **Danh sách File ảnh hưởng (Exact Paths):**
   - `[NEW]` `src/features/support/tools/poomsae/pipeline/flags.ts`
   - `[NEW]` `src/features/support/tools/poomsae/pipeline/telemetry.ts`
   - `[NEW]` `src/features/support/tools/poomsae/pipeline/benchmark-harness.ts`
   - `[MODIFY]` `src/features/support/tools/poomsae/pipeline/session.ts` (chỉ gắn observer đo chỉ số, không đổi logic nghiệp vụ)
5. **Tái sử dụng / Refactor / Tạo mới:**
   - *Tái sử dụng:* `pipeline/integrity.ts`, `pipeline/frame-queue.ts`, `core/scoring.ts`.
   - *Refactor:* Không refactor logic lõi ở Phase 0.
   - *Tạo mới:* `flags.ts`, `telemetry.ts`, `benchmark-harness.ts`.
6. **Kiến trúc & Luồng dữ liệu:**
   ```text
   [Video Fixture / Live Camera] -> Existing PA0 PoomsaeSession
        └─(non-invasive hooks)─> TelemetryCollector -> JSON Report (13 Primary + 13 Diagnostic Metrics)
   ```
7. **Mã giả (Pseudocode):**
   ```typescript
   // benchmark-harness.ts
   export async function runVideoBenchmark(videoUrl: string, flags: PoomsaePipelineFlags) {
     const collector = createTelemetryCollector();
     collector.startLongTaskObserver();
     const result = await runSessionWithFlags({ mode: 'upload', url: videoUrl, flags, onMetric: collector.record });
     return collector.finalize({
       expectedFrames: result.expectedFrames,
       score: result.report.summary,
       integrity: result.integrity,
     });
   }
   ```
8. **Rủi ro (Risks):** Overhead của telemetry làm lệch nhẹ phép đo; Safari không hỗ trợ `longtask` hoặc `performance.memory`.
9. **Phương án dự phòng (Fallback):** Ghi nhận `rAF` frame-delta jitter khi thiếu `longtask` và dùng Safari/Xcode Instruments cho RAM peak.
10. **Kế hoạch kiểm thử (Test Plan):** Chạy benchmark tự động trên 3 video thật (`747`, `740`, `1,003` frames); chạy thử nghiệm camera thật 60s trên 1 Desktop + 1 Android + 1 iPhone; đo so sánh `vp9` vs `vp8` vs `h264` trong `live-recorder.ts`.
11. **Tiêu chuẩn nghiệm thu (Acceptance Criteria):** Xuất được báo cáo JSON baseline đủ 13 chỉ số ưu tiên cho PA0; toàn bộ unit test hiện có (`core/*.test.ts`, `pipeline/*.test.ts`) pass 100%; có bảng dữ liệu so sánh codec và Artificial Gap Injection.
12. **Chiến lược Rollback:** Tắt flag telemetry (`enabled: false`); 0 ảnh hưởng đến luồng người dùng.

---

### Phase 1: Main-thread Offload, Zero-copy Transfer & PA1 Optimizations (1–1.5 tuần)

1. **Mục tiêu (Goal):** Triệt tiêu nguyên nhân chặn Main Thread, loại bỏ double-copy `ImageBitmap`, sửa lỗi race condition ở `rVFC`, và gỡ bỏ hành vi tự hạ cấp model `full → lite` giữa bài.
2. **Công nghệ & Thuật toán được chọn:** Dedicated `ScoringWorker` cho `scorePoomsae()`, Zero-copy `Transferable` (`ImageBitmap`/`VideoFrame`), chụp đồng bộ/khóa frame ở `rVFC`, chính sách `forbidMidRunDowngrade: true`, chuyển `CameraTracker` (`OffscreenCanvas`) ra Worker khi `heelTurn` bật.
3. **Điều kiện tiên quyết (Prerequisites):** Phase 0 hoàn tất và có số liệu baseline PA0 để đối chiếu.
4. **Danh sách File ảnh hưởng (Exact Paths):**
   - `[NEW]` `src/features/support/tools/poomsae/pipeline/scoring.worker.ts`
   - `[NEW]` `src/features/support/tools/poomsae/pipeline/scoring-client.ts`
   - `[MODIFY]` `src/features/motion-core/pose.ts` (thêm đường dẫn zero-copy transferable không gọi `createImageBitmap` lần 2 tại `L190`, giữ tương thích ngược)
   - `[MODIFY]` `src/features/support/tools/poomsae/pipeline/frame-source-camera.ts` (sửa race condition `startWithVideoCallback` tại `L214-222`)
   - `[MODIFY]` `src/features/support/tools/poomsae/pipeline/camera-motion.ts` (hỗ trợ chạy trong Worker)
   - `[MODIFY]` `src/features/support/tools/poomsae/pipeline/session.ts` (gọi `ScoringWorker`, tắt `maybeEstimate()` đồng bộ, tắt `switchVariant('lite')` khi `forbidMidRunDowngrade: true`)
5. **Tái sử dụng / Refactor / Tạo mới:**
   - *Tái sử dụng:* `core/scoring.ts`, `core/smoothing.ts`, `core/analyze.ts`, `motion-core/pose.worker.ts`.
   - *Refactor:* `motion-core/pose.ts` (zero-copy path), `frame-source-camera.ts` (fix rVFC), `session.ts`.
   - *Tạo mới:* `scoring.worker.ts`, `scoring-client.ts`.
6. **Kiến trúc & Luồng dữ liệu:**
   ```text
   Main Thread (UI + Thin Orchestrator)
     ├──(Transferable [bitmap], 0 extra clone)──> PoseWorker (MediaPipe VIDEO, full)
     └──(Ordered PoseSample[] via postMessage)──> ScoringWorker (scorePoomsae) ──> ScoreReport
   ```
7. **Mã giả (Pseudocode):**
   ```typescript
   // motion-core/pose.ts (zero-copy option)
   async detectAsync(source: ImageBitmap, tMs: number, opts?: { transferSource?: boolean }) {
     const payloadBitmap = opts?.transferSource ? source : await createImageBitmap(source);
     return this.postToWorker({ type: 'detect', bitmap: payloadBitmap, tMs }, [payloadBitmap]);
   }

   // frame-source-camera.ts (fix rVFC race: capture immediately inside callback)
   const onFrame = (_now: number, meta: VideoFrameCallbackMetadata) => {
     if (stopped) return;
     const tMs = (meta.mediaTime - firstMediaTime) * 1000;
     // Capture bitmap synchronously in callback turn before queuing downstream
     const bitmapPromise = createImageBitmap(video);
     enqueueCapturedFrame(seq++, tMs, bitmapPromise);
     video.requestVideoFrameCallback(onFrame);
   };
   ```
8. **Rủi ro (Risks):** Gọi `bitmap` sau khi đã transfer sẽ ném `InvalidStateError` nếu còn caller đọc lại; một số môi trường test (jsdom) không có `Worker`.
9. **Phương án dự phòng (Fallback):** Nếu `typeof Worker === 'undefined'` hoặc khởi tạo `ScoringWorker` thất bại → fallback gọi trực tiếp `scorePoomsae()` trên main thread (chỉ lúc `finalize`, không chạy định kỳ lúc đang quay).
10. **Kế hoạch kiểm thử (Test Plan):** Unit test cho `scoring.worker.ts` & zero-copy transfer; chạy lại benchmark Phase 0 trên 3 video thật và camera thật để đo mức giảm Long Tasks & RAM churn; kiểm tra `koryo-run` scoring parity.
11. **Tiêu chuẩn nghiệm thu (Acceptance Criteria):** Main Thread Long Tasks giảm **≥ 70%**; **0 lần** `createImageBitmap` thứ 2 trong luồng phân tích; **0 lần** hạ model `full → lite`; `Scoring Deviation === 0.0` so với baseline trên 3 video thật; 100% unit tests pass.
12. **Chiến lược Rollback:** Đặt `scoringInWorker = false`, `zeroCopyPoseTransfer = false`, `forbidMidRunDowngrade = false` trong `flags.ts`.

---

### Phase 2: Record-first Architecture, Video Compression, OPFS/IndexedDB (PA7) (2 tuần)

1. **Mục tiêu (Goal):** Chuyển chế độ camera trực tiếp sang **PA7 (Record-Only khi quay → Phân tích toàn bộ sau khi dừng)**, thay thế hoàn toàn RAM `ImageBitmap` backlog bằng video nén lưu bền vững xuống **OPFS SyncAccessHandle Worker** (fallback **IndexedDB Chunked Store**), nâng cấp **Sequential Decoder** (WebCodecs + VFR-aware fallback) và **Progress HUD**.
2. **Công nghệ & Thuật toán được chọn:**
   - `PersistentMediaStore` Seam: `OpfsStorageWorker` (`FileSystemSyncAccessHandle`) + `IdbChunkedStore` (giữ 1 kết nối DB mở).
   - `CaptureRecorder` Seam: `WebCodecsCaptureWorker` (`MediaStreamTrackProcessor` + `VideoEncoder` H.264 HW, GOP=30–60, 4–6 Mbps) + `MediaRecorderCapture` fallback (ưu tiên H.264/VP8 HW theo benchmark Phase 0, ghi chunk 1s xuống disk thay vì RAM).
   - `MediaDecoder` Seam: `WebCodecsDecoder` (đọc tuần tự `EncodedVideoChunk` / demux MP4, giải mã `O(N)` thay vì seek `O(N × GOP)`) + `EnhancedVideoDecoder` VFR-aware fallback; sửa bug `body: 8` và thêm `stts`/`stss`/`ctts`/`elst` vào `mp4-info.ts`.
   - Bounded Decoder Window (4–8 frames) làm backpressure cho pha offline.
   - Progress HUD (`%`, `processedFrames`, `remainingFrames`, `ETA`) trên `Stage.tsx` và `SessionPanel.tsx`.
3. **Điều kiện tiên quyết (Prerequisites):** Phase 1 đạt 100% Acceptance Criteria; Phase 0 đã chốt cấu hình codec/bitrate đạt `Scoring Deviation <= 0.1`.
4. **Danh sách File ảnh hưởng (Exact Paths):**
   - `[NEW]` `src/features/support/tools/poomsae/storage/media-store.ts` (Seam interface + capability probe)
   - `[NEW]` `src/features/support/tools/poomsae/storage/opfs.worker.ts`
   - `[NEW]` `src/features/support/tools/poomsae/storage/idb-chunks.ts`
   - `[NEW]` `src/features/support/tools/poomsae/pipeline/webcodecs-capture.worker.ts`
   - `[NEW]` `src/features/support/tools/poomsae/pipeline/decoder.ts` (Seam interface)
   - `[NEW]` `src/features/support/tools/poomsae/pipeline/webcodecs-decoder.ts`
   - `[MODIFY]` `src/features/support/tools/poomsae/pipeline/live-recorder.ts` (stream chunk xuống `PersistentMediaStore`, chỉnh ưu tiên codec)
   - `[MODIFY]` `src/features/support/tools/poomsae/pipeline/mp4-info.ts` (fix 64-bit box offset `L94`, đọc đầy đủ VFR PTS + `stss`/`ctts`/`elst`)
   - `[MODIFY]` `src/features/support/tools/poomsae/pipeline/frame-source-video.ts` (kết nối `MediaDecoder` Seam)
   - `[MODIFY]` `src/features/support/tools/poomsae/pipeline/session.ts` (hỗ trợ `liveStrategy: 'record-first-offline'`, tính `progress` & `etaSeconds`)
   - `[MODIFY]` `src/features/support/tools/poomsae/ui/Stage.tsx` & `src/features/support/tools/poomsae/ui/SessionPanel.tsx` (Post-recording Progress HUD)
5. **Tái sử dụng / Refactor / Tạo mới:**
   - *Tái sử dụng:* `ordered-processor.ts`, `pose-engine.ts`, `storage/db.ts`, `storage/recordings.ts`.
   - *Refactor:* `live-recorder.ts`, `mp4-info.ts`, `frame-source-video.ts`, `session.ts`, `Stage.tsx`, `SessionPanel.tsx`.
   - *Tạo mới:* `media-store.ts`, `opfs.worker.ts`, `idb-chunks.ts`, `webcodecs-capture.worker.ts`, `decoder.ts`, `webcodecs-decoder.ts`.
6. **Kiến trúc & Luồng dữ liệu:**
   ```text
   [Recording] Camera -> Preview <video> (NO live skeleton)
                      -> WebCodecsCaptureWorker / MediaRecorder -> OpfsStorageWorker / IdbChunkedStore
   [User Stop] PersistentMediaStore -> WebCodecsDecoder / EnhancedVideoDecoder (Bounded Window 4-8)
                      -> PoseWorker (VIDEO, full, Zero-copy) -> ScoringWorker -> ReviewPlayer
   ```
7. **Mã giả (Pseudocode):**
   ```typescript
   // webcodecs-capture.worker.ts (simplified)
   const encoder = new VideoEncoder({
     output: (chunk) => {
       const buf = new Uint8Array(chunk.byteLength);
       chunk.copyTo(buf);
       opfsHandle.write(buf, { at: offset });
       manifest.append({ seq: seq++, ptsUs: chunk.timestamp, keyFrame: chunk.type === 'key', offset, len: buf.byteLength });
       offset += buf.byteLength;
     },
     error: (err) => postMessage({ type: 'encode-error', message: err.message }),
   });
   encoder.configure({ codec: 'avc1.4d001f', width, height, bitrate: 5_000_000, hardwareAcceleration: 'prefer-hardware' });
   for await (const frame of readableFrames) {
     encoder.encode(frame, { keyFrame: frameIdx % 60 === 0 });
     frame.close(); // Giải phóng VRAM ngay lập tức
   }
   ```
8. **Rủi ro (Risks):** Firefox không hỗ trợ WebCodecs/`MediaStreamTrackProcessor`; Safari Private Mode chặn OPFS; tồn đọng file nháp OPFS nếu người dùng đóng tab đột ngột.
9. **Phương án dự phòng (Fallback):** Tự động fallback `WebCodecs → MediaRecorder` và `OPFS → IndexedDB Chunked Store` qua capability probe; quét dọn thư mục session mồ côi (`orphan > 24h`) khi khởi động.
10. **Kế hoạch kiểm thử (Test Plan):** Chạy 3 video thật (`747`, `740`, `1,003` frames) qua `WebCodecsDecoder` và `EnhancedVideoDecoder` xác minh tốc độ decode & khớp 100% frame; chạy Real-Camera Test Plan 180s @ 720p30 trên Desktop (Chrome/Firefox), Android tầm trung và iPhone Safari; kiểm tra UI Progress HUD không cuộn ngang trên 320px/375px/430px.
11. **Tiêu chuẩn nghiệm thu (Acceptance Criteria):** `overflowRejected === 0` với bài 180s @ 720p30; Peak RAM khi ghi **≤ 120 MB**; thời gian decode 3 video thật giảm **≥ 3x** trên WebCodecs so với seek cũ; `Scoring Deviation <= 0.1`; Progress HUD hiển thị chính xác %, processed, remaining, ETA (sai số ETA ≤ 20% sau 20% tiến độ).
12. **Chiến lược Rollback:** Đặt `liveStrategy = 'legacy-ram'`, `captureBackend = 'mediarecorder'`, `decoderBackend = 'video-element'`.

---

### Phase 3: Frame Reconciliation, Checkpoint/Recovery & Replay Sync Verification (1.5–2 tuần)

1. **Mục tiêu (Goal):** Hoàn thiện **FrameReconciler** 10 trạng thái, chính sách xử lý Gap > 0.25s theo 5 nguyên nhân gốc (chấm dứt việc âm thầm chỉ chấm đoạn dài nhất), cơ chế **Checkpoint & Retry/Recovery** khi crash/reload, và xác minh tuyệt đối đồng bộ **Replay Video ↔ Skeleton / Joint Angles / Analysis Results**.
2. **Công nghệ & Thuật toán được chọn:**
   - `FrameReconciler`: đối soát `Captured / Encoded / Persisted / Decoded / Inferred`, phân loại 5 nguyên nhân gap, tự động retry & stateful reprocess từ keyframe (warm-up ≥ 25 frame) cho lỗi hệ thống, gắn nhãn `confidenceTier` & `officialScoreEligible` cho gap không thể khôi phục.
   - `CheckpointManager`: lưu `(sessionId, lastProcessedSeq, partialSamples, manifestState)` xuống OPFS/IDB mỗi 5 giây; khôi phục tự động khi Worker crash hoặc người dùng mở lại trang sau reload.
   - Đồng bộ Replay: đảm bảo `ReviewPlayer.tsx` + `overlay-data.ts` + `overlay-renderer.ts` dùng cùng timebase PTS từ video đã ghi, hiển thị marker vùng gap/cảnh báo ngay trên thanh timeline replay.
3. **Điều kiện tiên quyết (Prerequisites):** Phase 2 đạt 100% Acceptance Criteria.
4. **Danh sách File ảnh hưởng (Exact Paths):**
   - `[NEW]` `src/features/support/tools/poomsae/pipeline/reconciler.ts`
   - `[NEW]` `src/features/support/tools/poomsae/storage/checkpoint.ts`
   - `[MODIFY]` `src/features/support/tools/poomsae/pipeline/integrity.ts` (mở rộng schema 10 trạng thái + 5 nguyên nhân gap + `confidenceTier`)
   - `[MODIFY]` `src/features/support/tools/poomsae/pipeline/session.ts` (tích hợp Reconciliation Gate & Checkpoint resume)
   - `[MODIFY]` `src/features/support/tools/poomsae/ui/ReviewPlayer.tsx`, `ui/ReviewPanel.tsx`, `ui/overlay-data.ts` (xác minh đồng bộ timebase + hiển thị cảnh báo gap & Integrity Badge trên replay)
5. **Tái sử dụng / Refactor / Tạo mới:**
   - *Tái sử dụng:* `storage/media-store.ts`, `storage/recordings.ts`, `ui/overlay-renderer.ts`.
   - *Refactor:* `integrity.ts`, `session.ts`, `ReviewPlayer.tsx`, `ReviewPanel.tsx`, `overlay-data.ts`.
   - *Tạo mới:* `reconciler.ts`, `checkpoint.ts`.
6. **Kiến trúc & Luồng dữ liệu:**
   ```text
   PoseWorker -> CheckpointManager (every 5s -> OPFS/IDB)
              -> FrameReconciler
                   ├─ Pending/Failed? -> Retry / Stateful Reprocess from Keyframe (warmup >= 25)
                   └─ Unrecoverable Gap? -> Classify Impact -> Set confidenceTier / Quality Gate
              -> ScoringWorker -> ReviewPlayer (Synced Video + Skeleton + Angles + Gap Markers)
   ```
7. **Mã giả (Pseudocode):**
   ```typescript
   // reconciler.ts
   export async function reconcileAndGate(manifest: FrameManifest, samples: PoseSample[], reprocessFn: ReprocessFn) {
     const recoverable = manifest.findByStatus(['persisted_unverified', 'decoded_pending', 'inference_failed']);
     if (recoverable.length > 0) {
       const startKey = manifest.findPrecedingKeyframe(recoverable[0].seq, /* warmupFrames */ 25);
       const recovered = await reprocessFn(startKey);
       samples = mergeBySeq(samples, recovered);
     }
     const gaps = detectGaps(manifest, samples, GAP_THRESHOLD_S); // phân loại 5 nguyên nhân gốc
     const impact = classifyGapImpact(gaps, manifest.totalDurationSec);
     return {
       samples,
       gaps,
       impact,
       confidenceTier: impact === 'none' ? 'high' : impact === 'minor_localized' ? 'medium' : 'low',
       officialScoreEligible: impact !== 'invalid_run',
     };
   }
   ```
8. **Rủi ro (Risks):** Ghi checkpoint quá dày gây áp lực I/O đĩa; reprocess sai keyframe làm lệch `tMs` tăng nghiêm ngặt của `detectForVideo`.
9. **Phương án dự phòng (Fallback):** Nếu ghi checkpoint lỗi → tiếp tục phân tích trong bộ nhớ (không làm hỏng phiên hiện tại) và ghi log cảnh báo; nếu reprocess từng đoạn gặp lệch biên → reprocess toàn bộ video từ đầu trên 1 đồ thị stateful sạch.
10. **Kế hoạch kiểm thử (Test Plan):** Chạy trọn bộ Fault Injection Tests ở Mục 7.2 (Worker crash, inference throw, GPU context loss, storage interruption, out-of-order/duplicate PTS); kiểm thử gap thật (người đi khuất khung hình 0.5s và 2.0s) xác minh cảnh báo + `confidenceTier` + không âm thầm chấm 1 đoạn; đo `Replay-to-Skeleton Sync Error` trên 3 video thật và video quay WebM/MP4 thực tế.
11. **Tiêu chuẩn nghiệm thu (Acceptance Criteria):** 100% Fault Injection Tests pass; Worker crash phục hồi hoàn tất không mất frame; `Replay-to-Skeleton Sync Error <= 16.7 ms`; mọi gap > ngưỡng đều hiển thị cảnh báo rõ nguyên nhân và mức độ ảnh hưởng; không có điểm chính thức độ tin cậy cao nào được công bố khi vi phạm Quality Gate.
12. **Chiến lược Rollback:** Tắt checkpoint resume qua flag; vẫn giữ `IntegrityReport` ở chế độ báo cáo không chặn nếu phát hiện lỗi phân loại sai ngưỡng.

---

### Phase 4: Temporal Processing (Có điều kiện) & Resource Management + Đánh giá COOP/COEP/WASM Threads (2 tuần)

1. **Mục tiêu (Goal):** Đánh giá thực nghiệm và chỉ tích hợp các cải tiến **Temporal Processing** nếu benchmark chứng minh tăng độ chính xác mà **không làm mất/tù động tác nhanh Taekwondo**; tối ưu **Resource Management** (Adaptive Worker Pool cho các tầng **độc lập**); thực hiện benchmark độc lập cho **COOP/COEP & WASM Multithreading** và chốt ngưỡng gap thực nghiệm cho Taekwondo.
2. **Công nghệ & Thuật toán được chọn:**
   - **Temporal Processing (Conditional — chỉ bật sau khi vượt qua benchmark):**
     - Đánh giá **One Euro Filter** (tái sử dụng `src/features/motion-core/one-euro-filter.ts`) vs **Bidirectional Zero-phase Smoothing** (`core/smoothing.ts:59-84`), **Occlusion Recovery** (kèm ràng buộc chiều dài xương / cờ `interpolated: true` minh bạch), và **Velocity Estimation** (so sánh đạo hàm mượt trên VFR thực tế).
     - Chốt ngưỡng gap thực nghiệm từ thí nghiệm `0.15s / 0.25s / 0.35s / 0.50s`.
   - **Resource Management & Independent-Stage Worker Pool:**
     - Điều phối động số worker cho các tầng **độc lập/stateless** (Decode demux buffer, Preprocess/`CameraTracker` `OffscreenCanvas`, Scoring/Postprocessing) dựa trên `hardwareConcurrency` & `deviceMemory`. **Giữ nguyên 1 Sequential Stateful Pose Worker (`VIDEO` mode).**
     - Theo dõi thermal drift (`P95` trượt) và tự động điều chỉnh nhịp decoder window khi thiết bị nóng.
   - **COOP/COEP & WASM Multithreading Benchmark:** Thực thi đầy đủ ma trận B1–B6 ở Mục 6.2; chỉ cấu hình route-scoped `/support/poomsae` nếu đạt speedup ≥ 1.4x và 0 regression.
3. **Điều kiện tiên quyết (Prerequisites):** Phase 3 đạt 100% Acceptance Criteria; hệ thống PA1 + PA7 đã chạy ổn định trên production/staging.
4. **Danh sách File ảnh hưởng (Exact Paths):**
   - `[NEW]` `src/features/support/tools/poomsae/pipeline/resource-manager.ts`
   - `[NEW]` `src/features/support/tools/poomsae/core/temporal-experimental.ts` (đặt sau flag `experimentalTemporalRecovery`, không sửa trực tiếp `core/smoothing.ts` trước khi benchmark pass)
   - `[MODIFY]` `src/features/support/tools/poomsae/pipeline/session.ts` (gắn `ResourceManager`)
   - `[OPTIONAL MODIFY]` `vercel.json`, `vite.config.ts` (chỉ nếu benchmark Mục 6.2 đạt ngưỡng và bật route-scoped COOP/COEP cho `/support/poomsae`)
5. **Tái sử dụng / Refactor / Tạo mới:**
   - *Tái sử dụng:* `motion-core/one-euro-filter.ts`, `core/smoothing.ts`, `pipeline/benchmark-harness.ts`.
   - *Refactor:* `session.ts` (gắn resource budget controller).
   - *Tạo mới:* `resource-manager.ts`, `temporal-experimental.ts`.
6. **Kiến trúc & Luồng dữ liệu:**
   ```text
   ResourceManager (Device Probe + Thermal Drift Monitor)
     ├─ Controls Bounded Window & Independent Workers (Decode / Preprocess / Scoring)
     └─ NEVER splits Stateful PoseWorker (1 instance VIDEO mode)
   Verified PoseSample[] -> [Optional Flag: Temporal Experimental Bench] -> ScoringWorker
   ```
7. **Mã giả (Pseudocode):**
   ```typescript
   // resource-manager.ts
   export function computeIndependentPoolConfig(hwConcurrency: number, deviceMemoryGb: number, thermalDrift: number) {
     const isConstrained = deviceMemoryGb <= 4 || thermalDrift > 1.5;
     return {
       decoderWindowSize: isConstrained ? 4 : 8,
       preprocessWorkers: isConstrained ? 1 : Math.min(2, Math.max(1, Math.floor(hwConcurrency / 4))),
       poseWorkers: 1, // BẤT BIẾN: 1 Sequential Stateful VIDEO Worker
     };
   }
   ```
8. **Rủi ro (Risks):** Thuật toán làm mượt mới làm giảm biên độ đỉnh đòn đá nhanh (`apChagi`, `dollyoChagi`) hoặc sai vận tốc (`snap`); bật route-scoped COOP/COEP gây reload ngoài ý muốn khi điều hướng SPA.
9. **Phương án dự phòng (Fallback):** Nếu bất kỳ bộ lọc mới nào làm giảm biên độ đỉnh đòn > 2% hoặc tăng `Scoring Deviation > 0.1` → **giữ nguyên `adaptiveSmooth` hiện tại** (`experimentalTemporalRecovery = false`); nếu WASM Multithreading không đạt ≥ 1.4x hoặc gây lỗi Safari → giữ nguyên WASM SIMD 1-thread (`crossOriginIsolated = false`).
10. **Kế hoạch kiểm thử (Test Plan):** A/B benchmark trên 3 video thật + video camera thật so sánh đỉnh vận tốc, góc khớp tại `tPeak`/`tHold`, `Temporal Jitter`, và `Scoring Deviation`; chạy ma trận B1–B6 cho COOP/COEP & WASM Threads; kiểm tra toàn bộ app (OAuth Avatar, Chat Generative UI) không bị chặn ảnh nếu bật route-scoped headers.
11. **Tiêu chuẩn nghiệm thu (Acceptance Criteria):** Chỉ merge Temporal Processing nếu cải thiện rõ `Joint Angle MAE` & `Occlusion Recovery` trong khi bảo toàn đỉnh đòn nhanh (`peak attenuation <= 2%`) và `Scoring Deviation <= 0.1`; `ResourceManager` giữ ổn định RAM ≤ 120 MB khi quay 180s; báo cáo chốt quyết định COOP/COEP có bằng chứng định lượng.
12. **Chiến lược Rollback:** Đặt `experimentalTemporalRecovery = false`; gỡ bỏ route-scoped headers trong `vercel.json`/`vite.config.ts` nếu từng bật.

---

## 9. Danh sách Tổng hợp Thay đổi File/Module, Quản trị Rủi ro & Rollback

### 9.1. Danh sách Đầy đủ File/Module Thay đổi (Complete File/Module Change List)

| Trạng thái | Đường dẫn File | Phase | Mục đích & Phạm vi thay đổi |
|---|---|---:|---|
| `[REUSE]` | `src/features/support/tools/poomsae/pages/PoomsaePage.tsx` | 0–4 | Giữ nguyên cấu trúc tab/modal/history; chỉ nhận thêm trạng thái HUD & cảnh báo từ `useSession`. |
| `[REUSE]` | `src/features/support/tools/poomsae/core/scoring.ts` & `core/analyze.ts` | 0–4 | **Giữ nguyên thuật toán chấm điểm**; chỉ gọi bên trong `ScoringWorker` (Phase 1) và gắn thêm `IntegrityReport` / `confidenceTier` ở tầng bao ngoài (Phase 3). |
| `[REUSE]` | `src/features/support/tools/poomsae/core/smoothing.ts` | 0–4 | Giữ nguyên `adaptiveSmooth` cho official scoring; chỉ xem xét điều chỉnh ngưỡng `maxGapS` sau khi có kết quả thực nghiệm Phase 0/4. |
| `[REUSE]` | `src/features/support/tools/poomsae/pipeline/frame-queue.ts`, `ordered-processor.ts`, `pose-engine.ts`, `gpu.ts` | 0–4 | Tái sử dụng hàng đợi lossless, xử lý tuần tự 1-in-flight và dò GPU. |
| `[REUSE]` | `src/features/support/tools/poomsae/ui/overlay-renderer.ts` | 0–4 | Giữ nguyên bộ vẽ skeleton, cung góc khớp (`arc()`) và panel chỉ số đồng bộ từng frame. |
| `[REUSE]` | `src/features/support/tools/poomsae/storage/db.ts`, `storage/recordings.ts` | 0–4 | Tái sử dụng kho lưu trữ `StoredRecording` (`MAX_RECORDINGS = 5`). |
| `[REUSE]` | `src/features/motion-core/pose.worker.ts`, `src/features/motion-core/one-euro-filter.ts`, `src/features/game/adventure/motion/production-pose-assets.ts` | 0–4 | Giữ nguyên model `pose_full.task`, `runningMode: 'VIDEO'` và tài sản same-origin. |
| `[NEW]` | `src/features/support/tools/poomsae/pipeline/flags.ts` | 0 | Khai báo `PoomsaePipelineFlags` điều khiển độc lập từng Phase & rollback tức thì. |
| `[NEW]` | `src/features/support/tools/poomsae/pipeline/telemetry.ts` | 0 | Thu thập 13 chỉ số ưu tiên + 13 chỉ số chẩn đoán, Long Tasks, P50/P95/P99 & thermal drift. |
| `[NEW]` | `src/features/support/tools/poomsae/pipeline/benchmark-harness.ts` | 0 | Bộ chạy benchmark tự động trên 3 video thật `public/video_test_task/poomsae/*` & Artificial Gap Injection. |
| `[NEW]` | `src/features/support/tools/poomsae/pipeline/scoring.worker.ts` & `scoring-client.ts` | 1 | Chuyển `scorePoomsae()` ra Dedicated Worker để giải phóng hoàn toàn Main Thread. |
| `[MODIFY]` | `src/features/motion-core/pose.ts` | 1 | Thêm đường dẫn Zero-copy `Transferable` (`transferSource`), loại bỏ `createImageBitmap` lần 2 tại `L190`. |
| `[MODIFY]` | `src/features/support/tools/poomsae/pipeline/frame-source-camera.ts` | 1 | Sửa race condition chụp pixel lệch frame ở `startWithVideoCallback` (`L214-222`). |
| `[MODIFY]` | `src/features/support/tools/poomsae/pipeline/camera-motion.ts` | 1 | Hỗ trợ chuyển `CameraTracker` (`OffscreenCanvas`) sang Worker khi `heelTurn` bật. |
| `[NEW]` | `src/features/support/tools/poomsae/storage/media-store.ts`, `opfs.worker.ts`, `idb-chunks.ts` | 2 | Seam `PersistentMediaStore`: OPFS `FileSystemSyncAccessHandle` trong Worker + IndexedDB Chunked Fallback + dọn dẹp orphan > 24h. |
| `[NEW]` | `src/features/support/tools/poomsae/pipeline/webcodecs-capture.worker.ts` | 2 | Ghi hình nén H.264 HW trong Worker (`MediaStreamTrackProcessor` + `VideoEncoder`) ghi trực tiếp OPFS + `FrameManifest`. |
| `[NEW]` | `src/features/support/tools/poomsae/pipeline/decoder.ts`, `webcodecs-decoder.ts` | 2 | Seam `MediaDecoder` giải mã tuần tự `O(N)` có bounded window backpressure (thay seek `O(N × GOP)`). |
| `[MODIFY]` | `src/features/support/tools/poomsae/pipeline/live-recorder.ts` | 2 | Ghi chunk 1s xuống `PersistentMediaStore` thay vì tích `chunks[]` trong RAM; tối ưu thứ tự ưu tiên codec theo benchmark Phase 0. |
| `[MODIFY]` | `src/features/support/tools/poomsae/pipeline/mp4-info.ts` | 2 | Sửa lỗi 64-bit box `body: 8` (`L94`), bổ sung đọc `stss`, `ctts`, `elst`, bảng PTS VFR. |
| `[MODIFY]` | `src/features/support/tools/poomsae/pipeline/frame-source-video.ts` | 2 | Kết nối `MediaDecoder` Seam cho cả Upload và Live Recorded Video. |
| `[MODIFY]` | `src/features/support/tools/poomsae/pipeline/session.ts` | 0–4 | Tách mỏng thành thin orchestrator điều phối PA1 + PA7; gỡ `switchVariant('lite')` (`L362-367`); bổ sung `progress`, `processedFrames`, `remainingFrames`, `etaSeconds`. |
| `[MODIFY]` | `src/features/support/tools/poomsae/ui/Stage.tsx` & `ui/SessionPanel.tsx` | 2 | Mở rộng `busyOverlay` & Progress HUD (%, processed, remaining, ETA) cho live post-recording analysis, không cuộn ngang ở 320–430px. |
| `[NEW]` | `src/features/support/tools/poomsae/pipeline/reconciler.ts` & `storage/checkpoint.ts` | 3 | `FrameReconciler` 10 trạng thái + phân loại 5 nguyên nhân gap + retry/stateful reprocess + lưu/phục hồi checkpoint mỗi 5s. |
| `[MODIFY]` | `src/features/support/tools/poomsae/pipeline/integrity.ts` | 3 | Mở rộng schema `IntegrityReport` (5 nguyên nhân gap, `impact`, `confidenceTier`, `officialScoreEligible`). |
| `[MODIFY]` | `src/features/support/tools/poomsae/ui/ReviewPlayer.tsx`, `ReviewPanel.tsx`, `overlay-data.ts` | 3 | Xác minh đồng bộ timebase tuyệt đối; hiển thị cảnh báo gap, Integrity Badge & marker trên thanh timeline replay. |
| `[NEW]` | `src/features/support/tools/poomsae/pipeline/resource-manager.ts` & `core/temporal-experimental.ts` | 4 | Quản lý Adaptive Worker Pool cho các tầng độc lập + thử nghiệm có điều kiện Temporal Processing sau flag. |
| `[OPTIONAL]` | `vercel.json`, `vite.config.ts` | 4 | Chỉ sửa nếu benchmark Mục 6.2 chứng minh WASM Multithreading đạt ≥ 1.4x và triển khai route-scoped `/support/poomsae` an toàn. |

### 9.2. Ma trận Đánh giá Rủi ro (Risk Assessment)

| Rủi ro | Mức độ | Khả năng | Biện pháp Giảm thiểu |
|---|---|---|---|
| **Safari iOS giới hạn RAM tab (~1–1.5 GB) và kill tab khi quay bài dài 180s** | Rất cao | Trung bình | Kiến trúc PA7 tắt 100% AI & WebGL khi đang quay; chỉ ghi video nén xuống OPFS/IDB (Peak RAM ≤ 120 MB); luôn `.close()` mọi `VideoFrame`/`ImageBitmap` trong `finally`. |
| **WebM từ `MediaRecorder` thiếu `Duration` / `Cues` index nên khó biết tổng frame trước khi decode** | Cao | Cao | Ưu tiên `WebCodecsCaptureWorker` tự ghi `index.bin` (PTS + keyframe) trên Chromium/Safari 18+; với `MediaRecorder` fallback ưu tiên MP4 H.264 hoặc decode tuần tự không seek và gắn nhãn `exactSourceCount` trung thực. |
| **Encode VP9 phần mềm ở `live-recorder.ts:10` gây nóng máy & `sourceDropped`** | Cao | Cao | Benchmark H.264 vs VP8 vs VP9 ngay tại Phase 0 và chuyển ưu tiên sang codec có hardware acceleration. |
| **Bật COOP/COEP toàn cục làm vỡ ảnh Avatar OAuth / Chat Generative UI** | Cao | Cao | **Không bật toàn cục**; tách thành benchmark riêng Phase 4 và chỉ cân nhắc route-scoped `/support/poomsae` kèm xử lý SPA reload. |
| **Tồn đọng file tạm OPFS gây đầy dung lượng thiết bị** | Trung bình | Trung bình | Kiểm tra `navigator.storage.estimate()` trước khi quay (yêu cầu ≥ 250 MB trống cho bài 3 phút); tự dọn session mồ côi > 24h lúc mở trang và xóa file tạm ngay khi hủy phiên. |
| **Temporal Processing mới (Phase 4) làm tù đỉnh đòn đá nhanh Taekwondo** | Cao | Trung bình | Đặt hoàn toàn sau flag `experimentalTemporalRecovery`; bắt buộc vượt qua A/B benchmark (`peak attenuation <= 2%`, `Scoring Deviation <= 0.1`) trước khi bật mặc định. |

### 9.3. Chiến lược Rollback Tổng thể
- **Tức thì (0 phút, không cần revert code):** Mọi tính năng mới từ Phase 0 đến Phase 4 đều nằm sau `PoomsaePipelineFlags` (`pipeline/flags.ts`). Khi phát hiện regression ở bất kỳ Phase nào, chỉ cần lật cờ tương ứng về giá trị mặc định an toàn (`liveStrategy = 'legacy-ram'`, `scoringInWorker = false`, `experimentalTemporalRecovery = false`) để quay về hành vi đã kiểm chứng.
- **Ở mức Phase:** Mỗi Phase là một PR/commit độc lập, không sửa trực tiếp công thức chấm điểm trong `core/scoring.ts` / `core/analyze.ts`, cho phép `git revert` sạch từng Phase mà không ảnh hưởng các Phase trước đó.

---

## 10. References

### A. Codebase References (TaekLink-web — Đã kiểm chứng trực tiếp)
- `src/features/support/tools/poomsae/pages/PoomsaePage.tsx` — Entry UI, replay & history wiring.
- `src/features/support/tools/poomsae/pipeline/session.ts` — `PoomsaeSession` orchestrator, `SkeletonTrack` (`L93-97,463-464`), `downgradeFraction` (`L362-367`), `finishLive()` / `finalize()` (`L717-748`).
- `src/features/support/tools/poomsae/ui/Stage.tsx` (`L66-68,226-243`) & `ui/SessionPanel.tsx` (`L92-117`) — Post-recording Progress HUD seams.
- `src/features/support/tools/poomsae/ui/ReviewPanel.tsx` (`L24-40`), `ReviewPlayer.tsx` (`L57-62,85-94,113-136,201`), `overlay-data.ts` (`L20-75`), `overlay-renderer.ts` (`L36-46,89,96-97,167-183,255-299`) — Synchronized replay & joint-angle rendering.
- `src/features/support/tools/poomsae/pipeline/frame-source-camera.ts` (`L166,214-222`) — `MediaStreamTrackProcessor` & `rVFC` race hazard.
- `src/features/support/tools/poomsae/pipeline/frame-source-video.ts` (`L156-183`) & `mp4-info.ts` (`L94`) — Seek-based decoder & MP4 box parser.
- `src/features/support/tools/poomsae/pipeline/live-recorder.ts` (`L10,17-32`) — `MediaRecorder` 3 Mbps in-memory chunks.
- `src/features/support/tools/poomsae/pipeline/frame-queue.ts` (`L22-42`), `ordered-processor.ts`, `integrity.ts`, `pose-engine.ts`, `gpu.ts`, `camera-motion.ts`.
- `src/features/support/tools/poomsae/core/smoothing.ts` (`L32,59-84,91-113`), `scoring.ts` (`L109-123,133-168`), `analyze.ts` (`L28`).
- `src/features/support/tools/poomsae/storage/db.ts`, `storage/recordings.ts` (`L6-25`).
- `src/features/motion-core/pose.ts` (`L31,52,190`), `src/features/motion-core/pose.worker.ts` (`L64,130`), `src/features/motion-core/one-euro-filter.ts`, `src/features/game/adventure/motion/production-pose-assets.ts` (`L49-50`).
- `vite.config.ts` (`L20-32`), `vercel.json` (`L3-8`), `motion.vite.ts` (`L88`), `src/constants/route.constants.ts` (`L25`), `src/config/env.config.ts` (`L3-8`), `src/components/ui/Avatar/index.tsx` (`L23`), `src/features/chat/generative-ui/components/GenerativeComponent.tsx` (`L51,74-75,88-89`).
- `public/video_test_task/poomsae/quyen_1(1).mp4`, `quyen_1(2).mp4`, `quyen_2.mp4` — Bộ video Poomsae thực tế đã audit bằng `ffprobe` & MP4 parser.

### B. Official Technical Specifications & Documentation
- Google AI Edge / MediaPipe Tasks Vision — *Pose Landmarker for Web (`runningMode: IMAGE vs VIDEO`, WebGL GPU Delegate)*: https://ai.google.dev/edge/mediapipe/solutions/vision/pose_landmarker/web_js
- W3C / MDN Web Docs — *WebCodecs API (`VideoEncoder`, `VideoDecoder`, `VideoFrame`)*: https://developer.mozilla.org/en-US/docs/Web/API/WebCodecs_API
- W3C / MDN Web Docs — *MediaStreamTrackProcessor (Insertable Streams)*: https://developer.mozilla.org/en-US/docs/Web/API/MediaStreamTrackProcessor
- W3C / MDN Web Docs — *Origin Private File System (OPFS) & `FileSystemSyncAccessHandle`*: https://developer.mozilla.org/en-US/docs/Web/API/File_System_API/Origin_private_file_system
- W3C / MDN Web Docs — *MediaStream Recording API (`MediaRecorder`)*: https://developer.mozilla.org/en-US/docs/Web/API/MediaRecorder
- W3C / MDN Web Docs — *Cross-Origin Opener Policy (COOP) & Embedder Policy (COEP)*: https://developer.mozilla.org/en-US/docs/Web/HTTP/Headers/Cross-Origin-Embedder-Policy
- Casiez, G., Roussel, N., & Vogel, D. (2012) — *1€ Filter: A Simple Speed-based Low-pass Filter for Noisy Input in Interactive Systems* (CHI 2012).
