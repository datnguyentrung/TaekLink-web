# Nguồn nghiên cứu và mức độ bằng chứng

Tra cứu ngày 15/12/2026. Các nguồn công khai dưới đây chỉ hỗ trợ nhận định được nêu; không có tài sản thương mại nào được lấy để dùng trong mockup. Bản GDD và ảnh brief do người dùng cung cấp là nguồn yêu cầu nội bộ.

| Nguồn | Loại / dùng cho | Giới hạn |
|---|---|---|
| [Supercell Training Camp & Practice](https://support.clashroyale.com/hc/en-us/articles/49484905512219-Training-Camp-Practice-Mode) | Primary: luyện với bot không mất/nhận resource | Không phải mô tả toàn bộ FTUE Clash Royale |
| [Clash Royale bot practice release note](https://supercell.com/en/games/clashroyale/blog/release-notes/app-store-update-october-23-2023/) | Primary historical: thực hành deck đối thủ bằng bot | Không suy ra UX hiện tại từ release 2023 |
| [Apple Pocket editorial](https://apps.apple.com/al/ipad/story/id1782914684) | Platform editorial: game card giản lược/trận ngắn | Không dùng để chép luật hoặc tutorial step |
| [Google Play Pocket producer interview](https://play.google.com/store/apps/editorial?hl=en-US&id=mc_games_editorialmd_pokemon_trading_card_game_pocket_launch_fcp) | Platform editorial: sưu tập digital card | Không có số liệu retention cho TaekLink |
| [AFK Journey official listing](https://play.google.com/store/apps/details?gl=GB&id=com.farlightgames.igame.gp) | Primary listing: hero class/positioning | Không chứng minh chi tiết tutorial locking |
| [GameRefinery FTUE method](https://docs.gamerefinery.com/en/articles/6632053-how-is-the-ftue-of-our-competitors) | Research method: kho video chia chương để so sánh | Kho premium chưa truy cập, không ghi đã xem |
| [NN/G Onboarding vs contextual help](https://www.nngroup.com/articles/onboarding-tutorials/) | Nghiên cứu UX ứng dụng, hỗ trợ help đúng lúc | Không gán kết luận phổ quát cho mọi game |
| [NN/G Progressive Disclosure](https://www.nngroup.com/articles/progressive-disclosure/) | Trì hoãn phần nâng cao | Không phải bằng chứng cho một game cụ thể |
| [W3C Modal Dialog APG](https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/) | Focus/inert/modal semantics | Spotlight target ngoài bubble cần scope phù hợp |
| [MDN VisualViewport](https://developer.mozilla.org/en-US/docs/Web/API/VisualViewport) | Tọa độ và viewport events | API không xác nhận native Chrome đã ẩn |
| [Floating UI autoUpdate](https://floating-ui.com/docs/autoupdate) | Auto anchoring và cleanup | Dependency chưa được thêm; đề xuất để đánh giá |

Không dùng diễn đàn hoặc hướng dẫn không rõ phiên bản để quyết định gameplay TaekLink. Honkai: Star Rail/Genshin/Cookie Run/Epic Seven/Summoners War/RAID/AFK Arena được giữ trong shortlist benchmark, chưa được nghiên cứu trực tiếp đầy đủ. Nếu phase sau cần so sánh những game đó, ghi build/ngày/chặng thời gian, quay luồng có quyền và lập cùng một biểu mẫu: action count, words, target, lock policy, reward timing, recovery, agency. Không bịa số retention hay cognitive load.

## Provenance nội bộ

- `docs/TaekLink_Game_GDD_v6.2_Production.docx`: trích text thành [GDD-V6.2-EXTRACT.txt](GDD-V6.2-EXTRACT.txt). Số dòng của bản trích là paragraph index, không phải trang Word.
- `src/features/game/**`: current source là bằng chứng thực thi; inventory có SHA256 để xác định drift.
- `docs/game/ASSET_INVENTORY.md`, `LICENSE_REVIEW.md`, `ASSET_QA_REPORT.md`: đối chiếu kho asset, không thay một lần license audit mới cho mascot.
- Các skill game đã đọc nằm trong `.agents/skills/`; chỉ đề xuất bổ sung hướng dẫn, không chỉnh skill trong tác vụ này.
