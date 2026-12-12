# TBot hardcode refactor — 2026-12-11

## Phạm vi và bằng chứng

Đã sửa luồng production trong TaekLink-web, ai-receptionist-be-py và ai-receptionist-web-be-java theo nguyên tắc Backend-driven Business State + Agent-driven UI + Thin Frontend. CodeGraph được dùng để truy vết controller/service Java và API/service/model Python. Web không có index CodeGraph, được đọc và tìm kiếm trực tiếp.

Đây là kiểm chứng bằng code, unit test và HTTP integration test với dependency nghiệp vụ được thay thế trong fixture. Không gọi LLM thật, không Browser E2E, không gọi Java production và không tạo Lead thật. Không khẳng định đã kiểm chứng toàn bộ nghiệp vụ ngoài TBot.

Workspace đã có thay đổi trước lượt này, bao gồm streaming, store, logging, security và browser test harness. Báo cáo chỉ nhận trách nhiệm các thay đổi nêu dưới đây; không ghi đè các thay đổi có sẵn.

## Audit và xử lý

Các dòng “trước” là vị trí trước refactor, có thể đã bị xóa. Đường dẫn web tính từ TaekLink-web; Python và Java tính từ repo tương ứng.

| Project / file / function | Dòng trước → hiện tại | Mức độ | Trước | Sau / nguyên nhân thay thế |
|---|---|---|---|---|
| Web `src/features/chat/utils/chat.utils.ts` / `buildIntelligentTBotFallbackReply` | 164 → deleted | Cao | Tự trả học phí, giảm giá, buổi miễn phí, lịch, thi đai theo keyword | Xóa cả hàm; dữ liệu phải đến từ backend/Agent |
| Web `src/features/chat/services/chat.service.ts` / `dispatchChatMessageStream` | 357 → 351 | Cao | Lỗi network được thay bằng câu trả lời local và COMPLETED | FAILED + retry tin nhắn, không tạo câu trả lời giả |
| Cùng hàm | 200 → deleted | Cao | `[fail]` chặn request, tạo lỗi giả | Xóa nhánh production |
| Cùng hàm | catch cũ → deleted | Cao | Delay 320/420/380 ms giả RECEIVED/SEARCHING/GENERATING | Chỉ dùng SSE thật; kết thúc stream thiếu final là lỗi |
| Cùng hàm / `markAccepted` | 208 | Vừa | Nhận session/status tự đánh dấu đã đọc | Bỏ cập nhật read cursor không có bằng chứng; giữ metadata thứ tự cục bộ và acknowledgment khi thực sự nhận event |
| Web `src/features/chat/components/ChatWorkspace.tsx` / `handleRegistrationSubmit` | 137 → 140 | Cao | HTML validity rồi toast thành công, không gửi API | Gọi `/api/v1/agent/actions`; reset/đóng chỉ sau `completed`; lỗi giữ dữ liệu |
| Web `src/features/chat/hooks/useChatSession.ts` / `submitUiInteraction` | 305 | Cao | Mọi response action được thêm vào chat | `actionResult` → toast và trả completion; response hội thoại → append Text/A2UI |
| Web `src/features/chat/generative-ui/renderer/DynamicUiRenderer.tsx` / `emit` | 55 → 48 | Cao | Mọi click/select/feedback/submit khóa toàn surface, lưu cờ RAM/localStorage | Chỉ đánh dấu component khi callback trả backend completion; bỏ `__surfaceCompleted` và đọc cờ hoàn thành localStorage |
| Web `src/features/chat/generative-ui/components/GenerativeComponent.tsx` / `BoundForm` | 91 | Vừa | Trạng thái hoàn thành lan toàn surface | Chỉ khóa các trường và submit của form đã được backend xác nhận; surface khác vẫn hoạt động |
| Web `src/features/chat/constants/chat.constants.ts` | seed 18–79 → deleted | Vừa | Conversation mẫu có dữ liệu nghiệp vụ, dù chưa được sử dụng | Xóa seed khỏi production constants |
| Cùng file / `TBOT_PEER` | 13 → deleted | Thấp | `isOnline: true` không có health evidence | Xóa trạng thái online cố định |
| Cùng file và `ChatWorkspace.tsx` / starter prompts | trial | Vừa | Prompt mặc định khẳng định học thử miễn phí | Đổi thành yêu cầu đăng ký học thử trung lập; không tự ánh xạ keyword ra UI |
| `ChatWorkspace.tsx` / quick action chips | 343 | Vừa | Chips cố định tiếp tục xuất hiện trong hội thoại | Không hiển thị chips cố định trong hội thoại; giữ starter cards ở màn chào, suggestions hội thoại do Agent/A2UI |
| Python `app/agent/tools/lead_registration_tools.py` / `register_lead` | 54 | Cao | Ghi đè Java receipt bằng câu “yêu cầu lặp lại không tạo thêm Lead” | Trả nguyên receipt allowlist từ Java, không tự khẳng định duplicate |
| Python `app/clients/java_lead_client.py` / `create` | 41–70 | Cao | Bỏ status/message/code và chi tiết lỗi nghiệp vụ | Validate receipt có leadId/status/message/code; truyền message/code của lỗi 4xx; che lỗi nội bộ 5xx; không trả headers/token/payload |
| Python `app/generative_ui/service.py` / `execute_business_action` | 246–292 | Cao | Mọi lỗi trừ auth thành 422, success chỉ là chuỗi | Chuẩn hóa actionResult; preserve HTTP error status; lỗi không kết nối thành 503, receipt thiếu field thành 502 |
| Python `app/api/agent_api.py` / `handle_a2ui_action` | 696–714 | Vừa | Chọn ghi danh bằng tên action, response success là Markdown | Chọn BUSINESS_ACTION bằng registry.kind hiện có; trả actionResult và content rỗng; bỏ business branch trùng sau SurfaceStore |
| Java `dto/Crm/LeadDTO.java` / `TbotReceipt` | 52 | Vừa | Receipt chỉ có leadId/intakeChannel, không đủ message/status cho web | Java cung cấp status/message/code sau service thành công; giữ constructor hai tham số cho caller hiện tại |

## Contract thực tế

Không thêm endpoint hay registry. `POST /api/v1/leads/tbot` và `POST /api/v1/agent/actions` giữ nguyên request DTO. Caller JWT, tenant và internal service token vẫn được chuyển đến Java; không mở đăng ký cho guest.

Java trước: `{leadId, intakeChannel}`. Sau: `{leadId, intakeChannel, status: "REGISTERED", message: "Thông tin ghi danh đã được ghi nhận.", code: "LEAD_REGISTERED"}`. Đây là message của nguồn nghiệp vụ Java sau `LeadService.createFromTbot`, không phải câu trả lời do BE-PY hay frontend tự tạo. Java đang trả cùng xác nhận receipt cho request mới và retry cùng identity, không phân biệt CREATED/DUPLICATE và không khẳng định đã tạo thêm Lead.

FastAPI bổ sung field tùy chọn `actionResult: ActionResult | null` vào envelope hiện tại. Business success có `content: []`, `actionResult: {kind: "BUSINESS_ACTION", status, message, code, completed: true}`. Status REGISTERED được kiểm tra trước khi sinh completion. HTTP 200 upstream thiếu receipt hợp lệ bị từ chối; status khác REGISTERED không trở thành success toast.

Lỗi business trả HTTP lỗi và `detail: {message, code, fieldErrors}`. Lỗi DTO giữ fieldErrors. Error 4xx Java có message/detail an toàn được chuyển tiếp; lỗi Java 5xx dùng thông báo an toàn, không đưa exception/stack trace ra client. Network không có response trả 503. Response không tương thích trả 502 thay vì tự khẳng định success. Cần cập nhật Java và Python cùng phiên bản: Java cũ thiếu field sẽ bị fail closed.

Conversational response vẫn giữ Text/Markdown và A2UI blocks. Không đổi catalog, compiler, validator, Agent prompt, Hybrid CLEF Routing hay Task-scoped Agent. Không gọi Composer, UI Intent Generator hoặc LLM sau business submit.

## Runtime flows

### Conversational Action

```mermaid
flowchart TD
  A[GenerativeComponent.emit / web generative-ui/components] --> B[DynamicUiRenderer.emit]
  B --> C[useChatSession.submitUiInteraction]
  C --> D[chat.service.dispatchA2uiAction]
  D --> E[agent_api.handle_a2ui_action / Python app/api/agent_api.py]
  E --> F[ActionRegistry.require / app/generative_ui/action_registry.py]
  F --> G[GenerativeUiService.authorize_action / app/generative_ui/service.py]
  G --> H[SurfaceStore authorizes owner and stored carried intent]
  H --> I[_run_agent_once / app/api/agent_api.py]
  I --> J[GenerativeUiService.assemble_response]
  J --> K[compiler.compile_response / app/generative_ui/compiler.py]
  K --> L[Text and validated A2UI response]
  L --> M[useChatSession appendMessage]
  M --> N[ChatMessageBubble and DynamicUiRenderer]
```

### Business Action và widget

```mermaid
flowchart TD
  A[BoundForm submit hoặc ChatWorkspace.handleRegistrationSubmit] --> B[useChatSession.submitUiInteraction]
  B --> C[dispatchA2uiAction POST /api/v1/agent/actions]
  C --> D[resolve_direct_agent_context + handle_a2ui_action]
  D --> E[ActionRegistry.require kind BUSINESS_ACTION]
  E --> F[GenerativeUiService.execute_business_action]
  F --> G[JWT presence + tenant + context limit + submit + DTO validation]
  G --> H[action_registry._register_lead]
  H --> I[lead_registration_tools.register_lead]
  I --> J[JavaLeadClient.create caller JWT + tenant + internal token]
  J --> K[TbotLeadController.create / Java controller/Crm/TbotLeadController.java]
  K --> L[Java JWT security + tenant check + validated DTO]
  L --> M[LeadService.createFromTbot / service/Crm/LeadService.java]
  M --> N[Existing identity lock + duplicate lookup + business receipt]
  N --> O[FastAPI actionResult, no LLM, no SurfaceStore requirement]
  O --> P[Toast API message; no appended TBot message]
```

### Surface lifecycle

```mermaid
flowchart TD
  A[DynamicUiRenderer.emit] --> B{Local change or no action?}
  B -- Yes --> C[Only update local values]
  B -- No --> D[Stable eventId and inFlight guard]
  D --> E[Await onInteraction]
  E --> F{Backend confirmed completed?}
  F -- Yes --> G[Mark only submitting component]
  G --> H[BoundForm disables its fields and submit]
  F -- Conversational response --> I[Render response, leave surface usable]
  E -- API failure --> J[Toast and inline error, preserve fields]
  J --> K[Release pending, allow retry]
  H --> K
  I --> K
```

Không có State Machine/Interaction Registry mới. In-flight khóa tạm thời surface đang gửi, không phải hoàn thành nghiệp vụ. Completion hiện chỉ giữ trong renderer đang mount; không tin cờ localStorage cũ. Reload có thể gửi lại, Java chịu trách nhiệm chống tạo trùng theo tenant + identity như trước. EventId được giữ khi retry cùng payload trong renderer/widget; không thêm cơ chế dedup bằng RAM Python.

## Loại interaction và giới hạn

| Loại | Implementation hiện tại |
|---|---|
| Conversational | Registry `AGENT_EVENT`, SurfaceStore xác thực carried intent, gọi Agent và render response |
| Business | Registry `BUSINESS_ACTION`, DTO/auth/tenant, Java xác nhận, toast + component completion |
| Navigation | `link_button` dùng URL http/https hợp lệ, mở liên kết, không sinh chat |
| Local | Các input/change/tabs không có server action chỉ cập nhật UI |
| Feedback | Không tự hoàn thành surface. Hiện chưa có feedback handler/API được đăng ký, vì vậy không tuyên bố lưu feedback thành công; server action không đăng ký bị từ chối. Chưa bổ sung endpoint mới |

## Files thay đổi trong lượt này

- Web: `chat.utils.ts` xóa fallback; `chat.service.ts` bỏ mock và thêm contract; `chat.constants.ts` xóa seed/online giả và trung lập CTA.
- Web: `useChatSession.ts` tách business result khỏi chat, bỏ trạng thái Agent đang xử lý giả cho direct action; `ChatWorkspace.tsx` nối widget vào API thật, chuyển completion về renderer, giữ referral token, giới hạn độ dài trường theo DTO.
- Web: `DynamicUiRenderer.tsx`, `generative-ui/types.ts`, `ChatMessageBubble.tsx` truyền completion signal; `GenerativeComponent.tsx` chỉ khóa form xác nhận thành công.
- Python: `java_lead_client.py`, `lead_registration_tools.py` preserve receipt/error; `generative_ui/models.py` thêm typed ActionResult; `generative_ui/service.py` chuẩn hóa và phân loại lỗi; `api/agent_api.py` dispatch theo registry kind.
- Python tests: `tests/test_lead_registration.py` và `tests/test_agent_scoped_a2ui.py` cập nhật contract, thêm lỗi upstream/network/stateless form. Test retry xác nhận request đi tiếp Java, không giả lập Python dedup đã bỏ trước đó.
- Java: `dto/Crm/LeadDTO.java` bổ sung business receipt. Controller/service giữ validation, auth, tenant và dedup hiện có; không thay đổi CRM management permissions.
- Report này được tạo mới. Các file dirty khác trong workspace không thuộc thay đổi mới của lượt này.

## Kết quả kiểm tra thực tế

| Kiểm tra | Kết quả |
|---|---|
| `npx tsc -b --pretty false` | PASS |
| ESLint tập trung 9 file web thay đổi | PASS; hook/widget/service kiểm tra lại sau chỉnh sửa cuối cũng PASS |
| Python Conda `ai-receptionist`: `pytest tests/test_lead_registration.py tests/test_agent_scoped_a2ui.py -q -k 'not every_runtime_domain_prompt_loads'` | 21 passed, 1 deselected |
| Chạy cả `test_agent_scoped_a2ui.py` trước khi loại riêng test prompt | 14 passed, 1 failed: `test_every_runtime_domain_prompt_loads` đòi literal heading `DATA_SCOPE_AND_RENDERING_POLICY` không hiện trong prompt đang nạp. Không sửa prompt XML theo ràng buộc người dùng |
| Maven JDK 25: `-Dtest=TbotLeadControllerTest,LeadServiceTest test` | 9 passed (2 controller + 7 service), không lỗi |
| Python mặc định / `.venv` lúc đầu | Môi trường không phù hợp: thiếu OpenTelemetry hoặc pytest async plugin. Chuyển sang Conda sẵn có, không cài dependency mới |
| Maven mặc định lúc đầu | JDK không hỗ trợ release 21; chạy lại bằng JDK sẵn có `ms-25.0.4`, đạt |
| Browser / toast rendered / form tương tác thật | Chưa chạy; TypeScript/lint và code review, không khẳng định UI E2E thành công |
| Live LLM / live Java write / production Lead | Không thực hiện |

Các test tập trung bao phủ allowlist receipt, caller JWT/tenant/service headers, attribution, confirmation/authentication, upstream 403/422 message/code, mất kết nối, HTTP success contract không có chat content, retry, DTO invalid, action không đăng ký, guest bị từ chối, carried intent không bị client thay thế, parser/compiler và SSE validated blocks. Java tests dùng fixture/mock, không chứng minh kết nối ba service đang chạy thật.

## Hardcode hợp lệ giữ lại và debt

Giữ label nút, loading, toast clipboard, validation bắt buộc, fallback khi component/schema không hợp lệ, animation và timer “đã chép” 1.2 giây: chúng phản ánh UI thật, không tạo dữ liệu hay kết quả nghiệp vụ. Giữ catalog/schema/allowlist bảo vệ action. Giữ starter prompts trung lập và tên thương hiệu UI; chúng không trả lời thay backend. Mock playground chỉ dùng trang playground, không được nối vào fallback chat production.

Java message REGISTERED là thông báo nghiệp vụ sau commit/service, được giữ ở đúng nguồn sự thật. Java chưa phân biệt receipt CREATED/DUPLICATE; nếu cần UI phân biệt, phải thay đổi service trả kết quả này từ nhánh duplicate thực tế, không suy đoán phía Python/web.

Feedback persistence chưa có handler. Completion sau reload không được đồng bộ từ Java; form có thể submit lại an toàn qua cơ chế identity dedup hiện có. Chưa có unit runner cho React UI trong repo nên chưa kiểm chứng toast/DOM tự động. Một test heading prompt còn lỗi như trên; không sửa hoặc khẳng định prompt test đã đạt. Không thay đổi các `a2ui_agent.xml`.
