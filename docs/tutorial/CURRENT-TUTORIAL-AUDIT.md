# 06 — Audit Tutorial hiện tại

> Snapshot trước triển khai. Kết quả hiện thực và các giới hạn còn lại được cập nhật trong [IMPLEMENTATION-STATUS.md](IMPLEMENTATION-STATUS.md).


Snapshot audit: 15/12/2026. **SOURCE** là kết luận từ file hiện tại; **BROWSER** có minh chứng trong [VALIDATION](research/VALIDATION.md); **PENDING** cần kiểm tra thêm. Các báo cáo Gap Analysis V6.2 trước đây phản ánh baseline cũ, không được coi là tình trạng hiện tại: code hiện đã có starter 3/deck quota/replay sandbox.

## Tóm tắt

Luồng kinh tế/encounter có nền tảng dùng lại được; phần guide mới chủ yếu là khung viền và dialogue cố định. Khoảng cách lớn nhất nằm ở orchestration, interaction lock, target lifecycle và điều kiện hoàn thành từng thao tác. Không thể đạt chuẩn bằng đổi vị trí một box.

Mức độ: **P0** có thể bypass/bế tắc/hỏng tính đúng của luồng; **P1** cản trở hiểu hoặc thao tác; **P2** polish/đo lường/asset gap. Severity của thiết kế không đồng nghĩa đang khai thác lỗi bảo mật server.

## Findings có dẫn chiếu code

| ID | Mức / bước | Nguồn hiện tại | Nguyên nhân kỹ thuật và UX | Hướng sửa / acceptance |
|---|---|---|---|---|
| A01 | P0 / mọi LOCK_ACTION, LOCK_CHOICE | [GuideOverlay.tsx:60](<D:/TKD_Van_Quan/TaekLink-web/src/features/game/components/GuideOverlay.tsx:60>), [GuideDirector.ts:13](<D:/TKD_Van_Quan/TaekLink-web/src/features/game/guide/GuideDirector.ts:13>) | Root overlay pointer-events-none; không scrim/allowlist guard, mode JSON không được thực thi. Người chơi chạm dock/nút khác được | Engine guard + allowed actions ở adapter; thử click/key ngoài target không thay state |
| A02 | P0 / F62.03–05 | [CommanderTeamScreens.tsx:177](<D:/TKD_Van_Quan/TaekLink-web/src/features/game/screens/CommanderTeamScreens.tsx:177>), [useGameStore.ts:815](<D:/TKD_Van_Quan/TaekLink-web/src/features/game/state/useGameStore.ts:815>) | Draft đội nằm local component; chỉ save kiểm CH/duplicate/tối đa 4. Save trong bất kỳ bước 03/04/05 đều nhảy sang 06; không xác nhận H02 ở slot0 và H01 ở slot1 | Draft change bridge + predicates từng pha; save không vượt bước khi đội mẫu chưa hợp lệ |
| A03 | P1 / picker H02/H01 | [CommanderTeamScreens.tsx:334](<D:/TKD_Van_Quan/TaekLink-web/src/features/game/screens/CommanderTeamScreens.tsx:334>), [CommanderTeamScreens.tsx:354](<D:/TKD_Van_Quan/TaekLink-web/src/features/game/screens/CommanderTeamScreens.tsx:354>), [GameBottomSheet.tsx:65](<D:/TKD_Van_Quan/TaekLink-web/src/features/game/ui/GameBottomSheet.tsx:65>) | Hero picker portal z9999, guide z40; card picker có testid nhưng chưa tutorial anchor. Guide còn trỏ slot phía sau modal | Registry chuyển active layer + register hero buttons; chờ picker ready, highlight H02 thật |
| A04 | P0 / F62.09 | [ftue.v62.json:83](<D:/TKD_Van_Quan/TaekLink-web/src/features/game/guide/ftue.v62.json:83>), [BattleScreens.tsx:736](<D:/TKD_Van_Quan/TaekLink-web/src/features/game/screens/BattleScreens.tsx:736>) | JSON đòi `battle.hand.C01`; render hand dùng testid theo handSlotId, không có anchor đó | Semantic C01 + actorCH proxy, verify target tồn tại và assignment accepted |
| A05 | P1 / toàn guide | [GuideOverlay.tsx:33](<D:/TKD_Van_Quan/TaekLink-web/src/features/game/components/GuideOverlay.tsx:33>), [GuideOverlay.tsx:45](<D:/TKD_Van_Quan/TaekLink-web/src/features/game/components/GuideOverlay.tsx:45>) | querySelector đơn + interval 300 ms, chỉ check width/height. Không check covered/visible intersection hay VisualViewport; polling trễ | Registry lifecycle/visibility, observers+RAF, cùng hệ tọa độ host |
| A06 | P1 / khung lệch | [GuideOverlay.tsx:66](<D:/TKD_Van_Quan/TaekLink-web/src/features/game/components/GuideOverlay.tsx:66>) | Clamp top/left về4 nhưng giữ size, có thể dời khung khỏi target ngoài viewport | Scroll target vào vùng hợp lệ rồi đo lại; không vẽ khi target không hợp lệ |
| A07 | P1 / dialogue | [GuideOverlay.tsx:57](<D:/TKD_Van_Quan/TaekLink-web/src/features/game/components/GuideOverlay.tsx:57>), [GuideOverlay.tsx:75](<D:/TKD_Van_Quan/TaekLink-web/src/features/game/components/GuideOverlay.tsx:75>) | Chỉ chọn top-14 hoặc bottom-20 theo loại màn; không anchor/flip/obstacle solver | Dialogue gần target, tránh target/dock/hand, reflow theo visual viewport |
| A08 | P1 / TBot và step ID | [GuideOverlay.tsx:80](<D:/TKD_Van_Quan/TaekLink-web/src/features/game/components/GuideOverlay.tsx:80>), [GuideOverlay.tsx:86](<D:/TKD_Van_Quan/TaekLink-web/src/features/game/components/GuideOverlay.tsx:86>) | Avatar là chữ TBot; lộ F62.xx với người chơi | Dùng mascot asset được duyệt; step ID chỉ debug |
| A09 | P1 / hand | [GuideOverlay.tsx:59](<D:/TKD_Van_Quan/TaekLink-web/src/features/game/components/GuideOverlay.tsx:59>) | Chỉ có viền và box, không có hand/ripple/arrow | Target-based hand; pointer-events-none, reduced motion fallback |
| A10 | P1 / F62.02 | [OnboardingHubScreens.tsx:34](<D:/TKD_Van_Quan/TaekLink-web/src/features/game/screens/OnboardingHubScreens.tsx:34>) | Quà bằng emoji, 4 ô chữ, không hero/card art hoặc reveal; nút đi ngay lập đội | RewardCeremony từ receipt, asset thật,≤1,2s/skip; không cấp thêm |
| A11 | P1 / F62.06–07 | [CardsEquipScreens.tsx:294](<D:/TKD_Van_Quan/TaekLink-web/src/features/game/screens/CardsEquipScreens.tsx:294>), [useGameStore.ts:881](<D:/TKD_Van_Quan/TaekLink-web/src/features/game/state/useGameStore.ts:881>) | Deck draft local; chỉ save nhảy08, không có bridge đưa06→07 sau đủ 3 | Predicate đủ đúng tập, bật save phase; reload giữ draft, không bắt thứ tự |
| A12 | P0 / F62.09→10 | [useGameStore.ts:1227](<D:/TKD_Van_Quan/TaekLink-web/src/features/game/state/useGameStore.ts:1227>) | Mọi assignment accepted ở09 đều tiến10; chưa kiểm cụ thể C01/CH | Hoàn thành bằng action/card/actor/eventRef đúng, không chỉ accepted bất kỳ |
| A13 | P1 / F62.10 | [useGameStore.ts:1261](<D:/TKD_Van_Quan/TaekLink-web/src/features/game/state/useGameStore.ts:1261>), [useGameStore.ts:1374](<D:/TKD_Van_Quan/TaekLink-web/src/features/game/state/useGameStore.ts:1374>) | Lock cập nhật mastery, nhưng coreStep10 chỉ rời khi WIN; thiếu trạng thái first-turn-complete để gỡ forced guidance theo GDD | Sau LOCK+turn started/terminal mở PLAN; còn vòng chỉ soft hint |
| A14 | P1 / F62.11–12 | [BattleScreens.tsx:1059](<D:/TKD_Van_Quan/TaekLink-web/src/features/game/screens/BattleScreens.tsx:1059>), [BattleScreens.tsx:1100](<D:/TKD_Van_Quan/TaekLink-web/src/features/game/screens/BattleScreens.tsx:1100>) | Mở quickSetup chỉ là UI bool; guide có thể vẫn11, registry anchor state thiếu. H03 direct setFormationSlot không qua save result riêng | RESULT_ACK→12; optional H03 action validated, deck4 save completion rõ |
| A15 | P1 / recovery | [GuideOverlay.tsx:42](<D:/TKD_Van_Quan/TaekLink-web/src/features/game/components/GuideOverlay.tsx:42>), [GuideOverlay.tsx:55](<D:/TKD_Van_Quan/TaekLink-web/src/features/game/components/GuideOverlay.tsx:55>), [useGameStore.ts:324](<D:/TKD_Van_Quan/TaekLink-web/src/features/game/state/useGameStore.ts:324>) | Target thiếu thì rect null nhưng dialogue vẫn render; chưa có ngân sách wait/retry/pause hoặc reason | Missing target không có hole/hand; recovery controls và checkpoint không bị mất |
| A16 | P1 / draft persistence | [CommanderTeamScreens.tsx:159](<D:/TKD_Van_Quan/TaekLink-web/src/features/game/screens/CommanderTeamScreens.tsx:159>), [CardsEquipScreens.tsx:294](<D:/TKD_Van_Quan/TaekLink-web/src/features/game/screens/CardsEquipScreens.tsx:294>), [useGameStore.ts:1527](<D:/TKD_Van_Quan/TaekLink-web/src/features/game/state/useGameStore.ts:1527>) | Save chỉ lấy store, không lấy draft component. Reload giữa thao tác mất draft | Persist draftRefs/versions qua domain adapter; reconcile từ state+receipt |
| A17 | P1 / replay UI | [GameLayout.tsx:77](<D:/TKD_Van_Quan/TaekLink-web/src/features/game/app/GameLayout.tsx:77>) | Banner replay là shrink0 trong flow, có thể làm giảm chiều cao sân/formation | Badge/exit overlay nhỏ, không đổi scene bounds |
| A18 | P1 / replay durability | [useGameStore.ts:520](<D:/TKD_Van_Quan/TaekLink-web/src/features/game/state/useGameStore.ts:520>), [useGameStore.ts:1564](<D:/TKD_Van_Quan/TaekLink-web/src/features/game/state/useGameStore.ts:1564>) | Backup clone đã có và được serialize; subscribe catch bỏ qua quota lỗi. Chưa bảo đảm backup durable trước sandbox | Storage result checked, migration/version namespace, fail-safe không ghi đè real save |
| A19 | P1 / save scope | [useGameStore.ts:92](<D:/TKD_Van_Quan/TaekLink-web/src/features/game/state/useGameStore.ts:92>), [useGameStore.ts:104](<D:/TKD_Van_Quan/TaekLink-web/src/features/game/state/useGameStore.ts:104>) | Một key local origin, không theo tenant/student; logout giữ local game. Không thể gọi đây là save tài khoản server | Tách namespace/migration theo GDD ở phase riêng; không xóa dữ liệu cũ tự động |
| A20 | P2 / skip copy/confirm | [OnboardingHubScreens.tsx:129](<D:/TKD_Van_Quan/TaekLink-web/src/features/game/screens/OnboardingHubScreens.tsx:129>), [useGameStore.ts:579](<D:/TKD_Van_Quan/TaekLink-web/src/features/game/state/useGameStore.ts:579>) | Skip đang áp preset ngay, thiếu bước xác nhận preset GDD trước save | Confirm dùng preset hợp lệ; không auto START/WIN |
| A21 | P1 / accessiblity | [GuideOverlay.tsx:60](<D:/TKD_Van_Quan/TaekLink-web/src/features/game/components/GuideOverlay.tsx:60>), [GuideOverlay.tsx:94](<D:/TKD_Van_Quan/TaekLink-web/src/features/game/components/GuideOverlay.tsx:94>) | Không focus scope; live region chứa guide thường xuyên; controls 32 px dưới mục tiêu44px | Focus allowed targets, announce một lần, lối thoát≥44px |
| A22 | P2 / asset/mood | [GuideOverlay.tsx:80](<D:/TKD_Van_Quan/TaekLink-web/src/features/game/components/GuideOverlay.tsx:80>) + asset inventory | Có mascot chat/art nhưng chưa có mapping mood/hand/chest mở được kiểm chứng | Asset mapping+license review; dùng neutral fallback trung thực |

Các dòng là snapshot hiện tại, có thể đổi sau chỉnh sửa khác. Mở link để đọc code; xem [SOURCE-INVENTORY](research/SOURCE-INVENTORY.json) khi đối chiếu version.

## Những phần đã có và nên giữ

- 13 step theo GDD và Journey/LAB đã có dữ liệu tập trung: [GuideDirector.ts:45](<D:/TKD_Van_Quan/TaekLink-web/src/features/game/guide/GuideDirector.ts:45>).
- Startup/migration đã phân biệt V6.0 và bản mới; starter đúng 3 thẻ, không còn baseline 12 thẻ cho người mới: [useGameStore.ts:247](<D:/TKD_Van_Quan/TaekLink-web/src/features/game/state/useGameStore.ts:247>).
- Deck validator có quota theo progression và grandfathering V6.0: [deck-rules.v62.ts:17](<D:/TKD_Van_Quan/TaekLink-web/src/features/game/progression/deck-rules.v62.ts:17>).
- Assignment gọi combat engine và kiểm accepted trước mutation: [useGameStore.ts:1213](<D:/TKD_Van_Quan/TaekLink-web/src/features/game/state/useGameStore.ts:1213>). Cần thêm predicate tutorial, không thay luật combat.
- First-clear được xét từ stageStars và H03/C02 chỉ thêm nếu chưa owned: [useGameStore.ts:1319](<D:/TKD_Van_Quan/TaekLink-web/src/features/game/state/useGameStore.ts:1319>). Có settledBattleId chống settle lặp trong phiên; không suy ra idempotency server xuyên thiết bị.
- Replay snapshot/sandbox và restore đã được thêm: [useGameStore.ts:520](<D:/TKD_Van_Quan/TaekLink-web/src/features/game/state/useGameStore.ts:520>). Không làm lại bằng cách reset nick thật.
- Fullscreen toggle/viewport observer đã có; game vẫn phải chạy khi thanh trình duyệt hiện. Không phục hồi toast/hint fullscreen bị bỏ theo yêu cầu người dùng.

## Coverage và điều chưa được chứng minh

Tests có luồng account/replay, fragment rewards, golden fixtures, simulation và E2E. E2E hiện có happy path; nó không chứng minh mọi click ngoài target bị khóa, missing anchor được recover, draft giữa picker survive reload hoặc screen reader dùng được. Chưa có playtest học thao tác của người mới, chưa có native Safari/Android device acceptance trong tác vụ tài liệu này.

Hai ca SSR của `immersive-controls.test.ts` và lỗi unused variables trong build toàn dự án đã được ghi nhận trong công việc trước; không coi chúng là bằng chứng engine tutorial mới lỗi hay đã đạt. Không sửa source production để làm báo cáo này có màu xanh.

## Tái hiện trong trình duyệt

Các ca sau đã chạy bằng Chrome headless, trong context riêng không dùng tài khoản hoặc profile người dùng; xem [dữ liệu đầy đủ](research/BROWSER-EVIDENCE.json):

- **A01 — BROWSER:** ở F62.03 vẫn bấm được dock “Chỉ huy”; màn chuyển sang Chỉ huy, overlay biến mất, step lưu vẫn F62.03.
- **A02 — BROWSER:** tại 320×500 và 375×812, đặt H02 vào draft không tiến F62.04. Sau reload, H02 chưa lưu bị mất. Bấm Lưu khi chỉ có CH vẫn chuyển sang deck và F62.06.
- **A07 — BROWSER:** ở 320×500, bubble bắt đầu tại y≈507,8 và cao≈148,9 px, hoàn toàn dưới viewport; đây là lỗi khả dụng đã tái hiện, không chỉ nhận xét thẩm mỹ. Ở 375×812 bubble nằm xa target.
- **A16 — BROWSER:** draft đội hình chưa lưu mất sau reload, xác nhận giới hạn persistence hiện tại.

Ảnh gốc: [đội hình 320×500](research/current-screens/formation-320.png), [đội hình 375×812](research/current-screens/formation-375.png). Các finding khác trong bảng vẫn mang mức **SOURCE**, trừ khi có ca kiểm tương ứng trong bằng chứng.
