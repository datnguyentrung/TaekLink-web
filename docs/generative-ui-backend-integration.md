# TBot Generative UI: hợp đồng tích hợp backend

Frontend đã có một **module sâu** tại `src/features/chat/generative-ui`: caller chỉ cần đưa một `UiMessage` hợp lệ vào `DynamicUiRenderer` và nhận `InteractionEvent`. Component Registry là allow-list duy nhất; frontend không bao giờ thực thi code do LLM tạo ra.

## Phản hồi assistant

Trong giai đoạn tương thích, trường SSE `content` vẫn là string. Để gửi Generative UI, Python/ADK serialize JSON message vào string đó:

```json
{
  "messageId": "msg_001",
  "role": "assistant",
  "schemaVersion": "1.0",
  "content": [
    { "id": "intro", "type": "markdown", "props": { "content": "Chọn mục tiêu của bạn." } },
    { "id": "goal", "type": "checkbox_group", "props": { "options": [{ "label": "Sức khỏe", "value": "health" }], "submitLabel": "Xác nhận" } }
  ]
}
```

Các response Markdown cũ tiếp tục hoạt động nguyên vẹn. Trước khi phát SSE, backend phải validate `schemaVersion`, `type` theo allow-list và giới hạn payload/depth; frontend cũng validate lại bằng Zod.

## Interaction endpoint đề xuất (giai đoạn sau)

Thêm endpoint có version rõ ràng, ví dụ `POST /ai/chat/interactions`, nhận nguyên event sau và kiểm tra session, tenant, quyền, schema và action ở backend:

```json
{
  "messageId": "msg_001",
  "componentId": "goal",
  "componentType": "checkbox_group",
  "eventType": "submit",
  "value": ["health"],
  "submittedAt": "2026-11-29T00:00:00.000Z"
}
```

`interaction.ts` hiện là local adapter và phát browser event `tbot:ui-interaction`; thay adapter tại seam này khi endpoint sẵn sàng. Với request submit thành công, backend lưu `submittedValue` vào props/interaction state của message lịch sử. Payload khi tải lại phải đưa giá trị đó về để renderer hiển thị read-only/submitted.

## Adapter phụ thuộc dịch vụ

- Upload chỉ chọn và preview tệp ở frontend; cần URL upload ký sẵn hoặc endpoint upload thật.
- Map luôn hiển thị fallback cho đến khi một map provider adapter được cấu hình; không có API key trong component.
- Link/media chỉ chấp nhận `http`/`https`. Backend vẫn phải allow-list host nếu nghiệp vụ yêu cầu.
