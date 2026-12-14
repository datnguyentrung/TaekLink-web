# Tutorial V6.2 — triển khai trong game

Ngày: **15/12/2026, Asia/Saigon**. Đã tích hợp core FTUE vào React/Zustand và đấu trường Pixi của `/game`. Đây là code chạy thật; bản mẫu trong `mockups/` được giữ làm tham chiếu thiết kế.

## Trải nghiệm

Vào **Game → Cài đặt → Chạy lại hướng dẫn** để thử trong sandbox. Không cần làm mới tài khoản. Tài khoản mới bắt đầu tự động; bỏ qua cần xác nhận và không tự đánh hay giả chiến thắng.

1. Chọn Chỉ huy, mở rương bằng asset thật, xem hai đồng hành và ba kỹ năng. Chỉ trình diễn bootstrap đã có, không cộng thêm tài sản.
2. Spotlight ô 1 → chọn Thiết Sơn trong picker → ô 2 → chọn Minh Phong → lưu. Draft phải đúng mới tiến bước; giữ draft khi tải lại.
3. Chọn C01/C04/C05 theo thứ tự bất kỳ; đủ ba thẻ mới hướng dẫn lưu. Bỏ chọn sẽ trở về pha lựa chọn.
4. Chọn Chuẩn/Trợ giúp và vào S01 thật với chi phí 10 ST. Không cho tạo hai trận đang hoạt động hoặc trừ ST hai lần từ thao tác lặp.
5. Chọn Đá trước → Chỉ huy → Khóa lượt. Xác minh assignment accepted, đúng card/actor và còn 2 NL. Sau lượt đầu, bỏ forced guidance và để tự chơi.
6. Kết quả thắng dựa vào combat engine thật; phần thưởng S01 đúng receipt: 160 G, 10 XP, H03 và C02. Không kéo dài trận cho đủ ba vòng.
7. Xem thưởng bằng art thật; mở quick setup, tùy chọn thêm H03, chọn C02 rồi lưu bộ bốn thẻ. Hoàn tất về Võ đường; tải lại không quay về một lễ thưởng đã hoàn thành.

## Code chính

| Thành phần | Vai trò |
|---|---|
| `src/features/game/guide/TutorialEngine.ts` | Policy tập trung cho step/phase, semantic target, allowed action và predicate đội/deck |
| `src/features/game/guide/target-registry.ts` | Registry DOM sống, clip/visibility/hit test, Resize/MutationObserver, scroll/VisualViewport, inert và mô tả accessible |
| `src/features/game/components/GuideOverlay.tsx` | SVG mask, hand theo target thật, dialogue tránh mọi nút được phép, input/focus guard, recovery/exit |
| `src/features/game/components/RewardCeremony.tsx` | Trình diễn bootstrap và receipt S01; không có hàm cấp tài nguyên |
| `src/features/game/components/TutorialControls.tsx` | Để sau, xác nhận skip, quay lại học hoặc trở về save thật khi replay |
| `src/features/game/state/useGameStore.ts` | Draft/checkpoint, accepted transitions, guard trước domain mutation, snapshot/receipt/replay persistence và migration |
| Các màn Formation/Deck/Battle | Đăng ký target thật, bridge draft và callback; Pixi actor có DOM hitbox truy cập được |
| `src/features/game/styles/tutorial.scss` | Palette game, responsive, text wrap, controls ≥44 px, reduced motion |

ID F62.01–13 được giữ trong dữ liệu/debug, không đưa ra lời thoại cho người chơi. Core dùng tap; drag/hold/swipe là phần mở rộng trong chuẩn thiết kế, chưa cần cho luồng này.

## Dữ liệu và phục hồi

- Giữ `tk_game_state_v2`, schema/startVersion và dữ liệu hiện có. Thêm checkpoint phiên bản 1, draft đội/deck, trạng thái đã mở quà và đã thực hiện lượt đầu.
- Đóng picker transitory khi reload; khôi phục draft rồi đo target mới. Không persist DOM rect.
- Lưu snapshot terminal, battle receipt và settledBattleId. Tải lại giữa trận/kết quả không tạo trận mới hoặc phát quà lại. Khi đã rời kết quả, không ép mở kết quả lần nữa.
- Save S01 cũ không có receipt nhưng đã có first-clear/owned C02 được đưa thẳng vào quick setup, không tạo một receipt cấp thưởng giả.
- Save V6.0 có bộ 12 thẻ hợp lệ giữ nguyên deck/tài sản và bỏ qua core ba thẻ mới; học lại bằng sandbox V6.2.
- Replay ghi được backup trước khi bắt đầu. Nếu localStorage không ghi được, giữ nguyên save thật và báo lỗi. Thoát/skip/defer/complete khôi phục bản gốc. Badge replay không chiếm chiều cao scene.
- Target chưa mount/bị che/mất anchor: không vẽ rect cũ, có chờ/thử lại/để sau/skip. Renderer chưa sẵn sàng không nhận lệnh thẻ; lỗi khởi tạo có nút tải lại đấu trường.
- Tạm dừng trận có màn riêng; guide không che nút tiếp tục. Rời trận theo luật hiện có, không tự hoàn ST; resume tutorial trở về prep khi trận đã bị rời.

Không sửa catalog, công thức combat, bảng giá, first-clear grants hay GDD. Các guard mới chỉ hạn chế thao tác trong lúc đang học; ngoài core dùng validator và gameplay hiện có.

## Nghiệm thu

Kết quả cuối được ghi tại [IMPLEMENTATION-VERIFICATION.json](research/IMPLEMENTATION-VERIFICATION.json). Ảnh thật nằm trong [production-screens](research/production-screens/README.md); ảnh tổng hợp bên dưới là game đã tích hợp.

- **Build production PASS**, TypeScript strict và Vite; vẫn có cảnh báo chunk lớn.
- **116/116 unit tests game PASS** trong 10 file, gồm công thức, catalog, golden fixtures/simulation, rewards, replay và policy tutorial.
- **29/29 E2E PASS** ở lượt nghiệm thu tổng; thêm một ca reduced-motion độc lập và các lượt kiểm focused cuối. Tổng cộng 30 ca E2E khác nhau đã đạt; không cộng trùng các ca chạy lại.
- Full FTUE qua đủ 10 viewport. Ba viewport 320×500, 375×812, 430×800 còn kiểm chữ 150–200%, focus/Tab, missing target, skip/cancel, thẻ khóa và bảng nâng cấp.
- Không phát hiện tràn ngang ở document hoặc phần tử có box trong các ca kiểm. Dialogue tránh target và các nút được phép; target CSS đang chuyển động được kiểm với sai số tối đa 3 CSS px.
- Lint các module tutorial mới PASS; `git diff --check` PASS. Bằng chứng này là desktop Chrome/emulation, không phải chứng nhận native mobile hay playtest người mới.

Các test end-to-end mới nằm trong `tests/e2e/game-tutorial.spec.ts`. Happy path thực hiện lệnh chiến đấu qua UI, không sửa HP, không giả WIN hoặc gọi thẳng settlement để chứng minh FTUE. Các fixture riêng về replay/migration được ghi rõ và không dùng tài khoản/profile của người dùng.

Lệnh chạy lại:

```powershell
npm run build
npm run test:unit -- src/features/game --testTimeout=30000
npx playwright test --config tests/e2e/game-tutorial.config.ts --reporter=line
```

Đã dọn bốn khai báo/import không dùng trong hai file auth để TypeScript strict build đi qua; giữ nguyên các lời gọi đăng nhập và điều hướng hiện tại. Hai test SSR của GameLayout được sửa fixture đọc state đang seed thay vì Zustand boot snapshot; không thay hành vi production để làm test xanh.

## Phạm vi còn lại

- Đây là integration với domain local hiện có. Không bổ sung backend/REST/WS receipt adapter, account-scoped server save hay chống trùng nhiều thiết bị trong tác vụ này.
- Journey/LAB/contextual encounter hint tiếp tục dùng cơ chế hiện có; không ép quiz, shop hoặc nâng cấp vào core.
- Chưa chạy trên điện thoại Android/iOS thật, chưa kiểm native toolbar/keyboard/pinch zoom hoặc screen reader thật. Font 150–200% ở desktop Chrome là mô phỏng riêng.
- Chưa có playtest người mới để xác nhận đòn đầu ≤90 giây, core 90–150 giây, retention hoặc đo FPS/texture memory trên máy yếu.
- Asset mascot hiện có đã được tái sử dụng làm TBot theo hướng đã duyệt trong tác vụ; mood sheet/hand art/chest-open sprites hoàn chỉnh và hồ sơ brand/license riêng vẫn thuộc backlog art/release.
- Build có cảnh báo chunk lớn; chưa coi đây là một lần tối ưu bundle toàn ứng dụng. Không thêm dependency walkthrough mới.

![Tutorial đang chạy](research/production-screens/OVERVIEW.png)
