# Báo cáo redesign frontend TaekLink (trừ `/game`)

Ngày: 2026-12-24 · Nhánh: `feat/mobile-redesign` (từ `b223b55` trên `dev`), chưa push.

## Route đã xử lý

| Nhóm | Route | Thay đổi chính trên điện thoại |
|---|---|---|
| Chat | `/:tenant`, `/:tenant/c/:sessionId` | Sidebar thành drawer, thanh trên; composer theo bàn phím; form ghi danh thành bottom sheet; đổi tên/xoá hội thoại bằng hộp thoại |
| Tri thức | `/knowledge`, `/forms/:formType`, `/workbench` | Thanh lưu dính đáy không còn vỡ; số liệu 2 cột; hộp thoại duyệt thành bottom sheet |
| Người dùng | `/users`, `/users/deletion-requests` | Bảng thành danh sách; trang cuộn được khi nhiều dòng |
| Đối kháng | `/tkd`, `/tkd/:roomCode` | Bố cục riêng cho điện thoại dọc và ngang, nút chấm điểm lớn; mã phòng sai có thông báo thay vì trang trắng |
| Trọng tài tập | `/practice`, `/tkd/practice` | `100dvh`, safe area, một vùng cuộn |
| Sprite Studio | `/support/sprite-sheet-studio` | Tab cấu hình/xem trước/frame, nút "Tạo Frame" cố định, kéo và chụm trên canvas |
| Support, Poomsae | `/support`, `/support/poomsae/*` | Header gọn, hub dạng danh sách, bỏ scroll lồng ở trang điểm trừ |
| Motion Lab (chỉ dev) | `/support/motion-lab` | Camera lên trước phần cấu hình |
| Khác | privacy, context select, guard, gate | Mục lục gập được; trạng thái tải/lỗi; lối đăng xuất khi không có hồ sơ |

`/login`, `/auth/callback`, 404 và trang chính Poomsae đã đáp ứng được từ trước, chỉ sửa nhỏ hoặc không sửa.

## Vấn đề ban đầu và kết quả

| Trước | Sau |
|---|---|
| Sidebar chiếm 3/4 màn 375px | Drawer |
| Sprite Studio không thao tác được | Dùng được từ 320px |
| Nút đối kháng 8×8px ở điện thoại dọc | Nút từ 44px |
| `/tkd/ABC123` trắng | Thông báo mã không hợp lệ |
| `window.prompt` đổi tên, xoá không hỏi | Hộp thoại có xác nhận |
| `Modal` không giữ focus, không khoá cuộn | Dựng trên Radix Dialog |
| Bundle chính 2.195 kB (gzip 650 kB) | 1.520 kB (gzip 442 kB) |
| Ảnh PNG 1,2–1,6 MB | WebP 7–50 kB (giữ file gốc) |
| eslint 60 lỗi/cảnh báo | 0 ngoài `features/game`; 40 trong game giữ nguyên |

## Kiến trúc

- Mới: `Drawer`, `ConfirmDialog`, mixin breakpoint `phone` / `below-desktop` / `touch`, hook `useVisualViewportHeight`, `useShellNav`, `lazyPage`, `RouteError`.
- Tách: `MainLayout` (Sidebar, ThreadList, GuestPrompt, useThreadHistory), chat (ChatHeader, ChatStarters, TrialRegistration), `SparringRoom` (SparringCompact, SparringFields, sparringLayout).
- Xoá `ChatHeroBanner` không còn dùng. Không thêm dependency.

## Khác biệt hành vi có chủ đích

- Xoá hội thoại cần xác nhận.
- "Kết thúc trận" hỏi lại ở bố cục điện thoại; nút "End Match" trên desktop vẫn kết thúc ngay.
- Bố cục đối kháng trên điện thoại không có nút Góp ý, Trợ giúp, Debug (vốn không có chức năng).
- Kéo trên canvas Sprite Studio giữ nguyên khi con trỏ rời khung (pointer capture), thay vì dừng ở mép.
- Ô tìm hội thoại là `type="search"` và có thông báo khi không khớp.
- Favicon dùng bản 64px; đây là thay đổi duy nhất ở `index.html`.

API, phân quyền, thuật toán chấm điểm, store và worker không đổi.

## Kiểm thử

| Kiểm tra | Kết quả |
|---|---|
| `tsc -b` | Đạt |
| `vitest` | 368/368 (một bài climbing của game từng trượt khi máy đang tải nặng, chạy riêng đạt) |
| `eslint` ngoài game | 0 lỗi |
| `npm run build` | Đạt |
| Audit bố cục 24 route × 8 bề rộng (320–1920) | 175/192, sau khi sửa thì 17 màn lỗi đều đạt |
| E2E Sprite Studio, ngày A2UI, lỗi chat | 19/19 |
| E2E `/game` | Không chạy xong, dừng theo yêu cầu |
| E2E `hybrid-a2ui` | Không chạy (cần backend Python) |
| `/code-review` so với `b223b55` | Đã sửa các lỗi tìm được: vùng chạm bị CSS ghi đè, focus ô đổi tên, lỗi tải chunk, trạng thái guard, mô tả bị ẩn trên desktop thấp, logout thiếu xử lý lỗi |

`/game`: diff của `features/game` và `pages/game` rỗng, không import component đã sửa. Route của nó nay nằm dưới route cha có màn lỗi chung. Chưa so ảnh trước/sau.

Audit tự động kiểm tra: không crash, không tràn ngang; dưới 768px không có điều khiển nhỏ hơn 24px. API được giả lập.

## Còn tồn đọng

Chưa làm so với kế hoạch:

- Sprite Studio không có sheet "Hiển thị"; toolbar là các hàng cuộn ngang.
- Motion Lab chưa đưa cấu hình vào sheet; số đếm ngược xuống dòng ở 375px (có từ trước).
- Trang chính Poomsae giữ nguyên bố cục.
- Chat, login và các trang auth vẫn tải tĩnh.

Chưa kiểm chứng:

- Không có thiết bị iOS/Android thật; chỉ giả lập viewport bằng Chromium.
- Luồng đăng nhập, realtime đối kháng và backend chỉ kiểm bằng dữ liệu giả.
- Camera và pose trên máy yếu; màn kết quả và review Poomsae.
- Toast hiện trên hộp thoại đang mở có thể không bấm được.

Việc nên làm sau: dùng chung một nguồn cho ngưỡng 767px (JS và SCSS) và giới hạn bước điểm (60/99/20); thiết bị chỉ xoay vuốt trên `ViewCanvasStage` chưa nhảy được.

## Sẵn sàng deploy Vercel

| Kiểm tra | Kết quả |
|---|---|
| Build từ bản clone sạch (`npm ci`, `npm run build`, không có `.env`) | Đạt, `dist` 790 MB |
| `vitest` | 368/368 |
| Bản production: `/tkd`, `/game`, `/practice` khi chưa đăng nhập | Chuyển về `/login` |

Đã sửa: bản production trước đây bỏ qua đăng nhập khi thiếu `VITE_SKIP_AUTH`; ảnh nháp `public/.temp` bị đưa vào bản build; thiếu khai báo phiên bản Node; thêm cache dài hạn cho `/assets` và `.env.example`.

Cần biết khi deploy:

- Deploy bằng cách import repo từ Git. CLI trên gói Hobby giới hạn nguồn 100 MB, dự án này vượt xa ([Vercel limits](https://vercel.com/docs/limits)).
- Đặt biến môi trường theo `.env.example`. API phải là HTTPS và cho phép CORS từ domain Vercel. `.env` hiện dùng `VITE_PYTHON_API_URL` nhưng code đọc `VITE_AGENT_API_URL`.
- Không đưa `VITE_PYTHON_INTERNAL_TOKEN` lên Vercel.
- Ảnh game khiến bản deploy nặng, tốn băng thông (Hobby có 100 GB mỗi tháng). Nên nén hoặc chuyển sang CDN riêng.
- Audit bố cục 192 màn chưa chạy lại trọn vẹn sau các sửa đổi review; 17 màn từng lỗi đã đạt.
