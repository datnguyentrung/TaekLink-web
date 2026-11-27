# TaekLink Web — Modular Feature-Based Architecture (React + TypeScript + Vite)

Dự án **Frontend Web độc lập** cho hệ thống **TaekLink AI Workspace**, được thiết kế theo **Modular Feature-Based Architecture** với kết nối **Dual-Backend** (Python ADK Agent & Java Cloud Gateway).

## 1. Kiến trúc & Luồng chức năng chính

1. **Màn hình mặc định (ChatBot TBot + Thanh đóng/mở Lịch sử bên trái):**
   - Thanh bên trái (`MainLayout`) cho phép đóng/mở linh hoạt, tìm kiếm và chuyển đổi giữa các phiên hội thoại, tạo đoạn chat mới hoặc xóa lịch sử.
   - Khu vực Chat hỗ trợ đầy đủ tính năng như trên TaekLink Mobile:
     - Gọi **Server-Sent Events (SSE)** tới Python Backend (`/api/v1/agent/chat/stream` & `/api/v1/agent/chat/upload/stream`) hoặc qua Java Authenticated Gateway (`/api/v1/ai/chat/stream`).
     - Hiển thị trạng thái xử lý theo giai đoạn (`RECEIVED`, `PROCESSING`, `SEARCHING`, `GENERATING`, `COMPLETED`).
     - Gợi ý nhanh (Quick Action Chips), đính kèm hình ảnh/tài liệu, trả lời trích dẫn (Reply), thả cảm xúc (Reactions `❤️ 👍 🔥 👏 😊`), thu hồi tin nhắn, thử lại khi lỗi (`[fail]`).

2. **Menu Cửa sổ nổi (Avatar Popover) ở góc trái dưới:**
   - Nhấn vào mục **Avatar** ở góc dưới thanh bên trái sẽ bật ngay một cửa sổ nổi sát bên theo đúng bố cục ảnh mẫu:
     - **Bổ sung tri thức trung tâm (`x/9`)** -> Mở màn hình danh mục **9 biểu mẫu Tri thức** chuẩn hóa.
     - **Quản trị & Duyệt tri thức** -> Mở màn hình soạn thảo Rich Text, FAQ, tải file `.docx/.md` và duyệt công bố.
     - **Tùy chỉnh ngữ cảnh / Hồ sơ** -> Chuyển đổi Trung tâm (`Tenant`) hoặc Hồ sơ (`UserContext`).
     - **Hồ sơ** & **Cài đặt** (chuyển đổi giao diện Obsidian Dark / Dojang Light).
     - **Đăng nhập / Đăng xuất**.

3. **Luồng Đăng nhập & Chọn Ngữ cảnh (`/login` -> `/context/select`):**
   - Học nguyên bản luồng từ TaekLink Mobile:
     - Bước 1: Đăng nhập bằng Số điện thoại & Mật khẩu qua Java Backend (`POST /api/v1/auth/mobile/login`) hoặc chế độ Demo nhanh.
     - Bước 2: Chọn Trung tâm (`POST /api/v1/auth/mobile/tenants/select`) và chọn Hồ sơ làm việc (`POST /api/v1/auth/switch-context`).

4. **9 Biểu mẫu Bổ sung Tri thức Trung tâm (`/knowledge` & `/knowledge/forms/:formType`):**
   - Gửi trực tiếp tới Java Backend (`POST /api/v1/knowledge/forms/{formType}`):
     1. `center-profile` — Hồ sơ & Liên hệ Trung tâm
     2. `facility-item` — Cơ sở vật chất
     3. `policy-rule` — Chính sách & Nội quy (Học thử, Giờ mở cửa theo thứ, Nội quy, Nghỉ bù, Thi đai, Học phí, Thanh toán)
     4. `class-suitability` — Tư vấn Lớp học & Giáo trình
     5. `enrollment-step` — Quy trình Đăng ký
     6. `taekwondo-concept` — Kiến thức Chuyên môn & Lợi ích
     7. `poomsae` — Bài quyền
     8. `belt-rank` — Hệ thống Cấp đai
     9. `discount-rule` — Quy tắc Ưu đãi & Tính học phí

## 2. Chạy dự án

```bash
npm install
npm run dev
```

Build kiểm tra TypeScript & Production bundle:

```bash
npm run build
```
