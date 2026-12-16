<!-- CODEGRAPH_START -->
## CodeGraph

In repositories indexed by CodeGraph (a `.codegraph/` directory exists at the repo root), reach for it BEFORE grep/find or reading files when you need to understand or locate code:

- **MCP tool** (when available): `codegraph_codegraph_explore` answers most code questions in one call — the relevant symbols' verbatim source plus the call paths between them, including dynamic-dispatch hops grep can't follow. Name a file or symbol in the query to read its current line-numbered source. If it's listed but deferred, load it by name via tool search.
- **Shell** (always works): `codegraph explore "<symbol names or question>"` prints the same output.

If there is no `.codegraph/` directory, skip CodeGraph entirely — indexing is the user's decision.

OpenCode puts the MCP server's key in front of each tool's name, so it lists this tool as `codegraph_codegraph_explore` where other agents list `codegraph_explore`; if the server is registered under another key, that key replaces the first `codegraph_`.
<!-- CODEGRAPH_END -->

## /game: tuyệt đối không cuộn ngang (bắt buộc)

- Toàn bộ `/game` **KHÔNG ĐƯỢC có scroll ngang**, ở cấp trang hoặc bất kỳ vùng con nào: Kho thẻ, bộ lọc, tab, danh sách, bộ bài, bảng nâng cấp, bottom sheet, dialog và đấu trường. Chỉ cho phép cuộn dọc.
- Không dùng `overflow-x-auto`, `overflow-x-scroll`, carousel hoặc hàng nút/tab cần vuốt ngang trong game. Bộ lọc phải xuống dòng hoặc dùng grid responsive; mọi lựa chọn phải truy cập được mà không kéo ngang.
- Sửa nguyên nhân gây tràn: `min-width: 0`, cột `minmax(0, 1fr)`, nội dung dài xuống dòng, bảng và select vừa chiều rộng khả dụng. Không ép nội dung rộng hơn viewport, không thu nhỏ cả trang hoặc cắt mất nội dung/nút để che lỗi. `overflow-x: hidden/clip` chỉ là lớp bảo vệ, không thay thế việc sửa layout.
- Trước khi báo hoàn thành thay đổi giao diện `/game`, mở web thật và kiểm tra ít nhất **320×500, 375×812, 430×800**. Kiểm cả nội dung dài, thẻ chưa sở hữu, hiệu ứng nhiều đòn, bảng nâng cấp và hộp thoại; kiểm khi tăng cỡ chữ/zoom.
- Kiểm tra **mọi scroll container bên trong**, không chỉ `document.documentElement.scrollWidth`. Không được có vùng chứa nội dung chức năng với `scrollWidth > clientWidth + 1px`, thanh cuộn ngang, hoặc nội dung/nút bắt buộc nằm ngoài chiều rộng hiển thị. Lưu ảnh/bằng chứng khi kiểm tra responsive.
- Giữ nguyên công thức, giá, chỉ số và luật gameplay trong GDD V6.0 khi sửa layout. Quy tắc này áp dụng cả tính năng mới và sửa lỗi.
