from copy import deepcopy
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED
from lxml import etree
import shutil

root = Path(__file__).resolve().parents[2]
path = root / 'docs/TaekLink_Game_GDD_v6_Production.docx'
backup = Path(__file__).with_name('TaekLink_Game_GDD_v6_Production.before-2026-12-14.docx')
if not backup.exists():
    shutil.copy2(path, backup)
ns = {'w': 'http://schemas.openxmlformats.org/wordprocessingml/2006/main'}
W = '{' + ns['w'] + '}'
with ZipFile(path) as src:
    xml = etree.fromstring(src.read('word/document.xml'))
    body = xml.find('w:body', ns)
    paragraphs = body.findall('w:p', ns)
    text = lambda p: ''.join(p.xpath('.//w:t/text()', namespaces=ns))
    # Keep the original package, artwork, styles, fields and existing run formatting.
    references = {
        'Chi tiết NL/CD/target; deck phải đúng 12 và đủ loại.':
        'Chi tiết NL/CD/target; deck phải đúng 12 và đủ loại. Quy định hiển thị, mảnh nâng cấp và thanh ghim: Phụ lục F (14/12/2026).',
        'Bốn slot trang bị; kho cho phép so sánh, không mua trùng.':
        'Bốn slot trang bị; kho cho phép so sánh, không mua trùng. Thanh tiêu đề ghim; nâng bằng G, đột phá bằng G/J, không dùng mảnh thẻ (Phụ lục F).',
    }
    for p in paragraphs:
        if text(p) in references:
            replacement = references[text(p)]
            nodes = p.findall('.//w:t', ns)
            nodes[0].text = replacement
            for node in nodes[1:]: node.text = ''
    if any(text(p) == 'Quy định bổ sung về thẻ và trải nghiệm mobile' for p in paragraphs):
        raise SystemExit('Appendix already exists; do not duplicate.')
    normal = next(p for p in paragraphs if text(p).startswith('Portrait-first:'))
    heading = next(p for p in paragraphs if text(p) == 'Mobile web dọc – kiến trúc giao diện')
    subheading = next(p for p in paragraphs if p.xpath('./w:pPr/w:pStyle[@w:val="Heading2"]', namespaces=ns))
    def add(text_value, template=normal, page_break=False):
        p = etree.Element(W+'p')
        props = template.find('w:pPr', ns)
        if props is not None: p.append(deepcopy(props))
        if page_break:
            props = p.find('w:pPr', ns)
            if props is None: props = etree.SubElement(p, W+'pPr')
            etree.SubElement(props, W+'pageBreakBefore')
        run = etree.SubElement(p, W+'r')
        rprops = template.find('w:r/w:rPr', ns)
        if rprops is not None: run.append(deepcopy(rprops))
        etree.SubElement(run, W+'t').text = text_value
        sect = body.find('w:sectPr', ns)
        if sect is not None: sect.addprevious(p)
        else: body.append(p)
    add('PHỤ LỤC F / F01 / CẬP NHẬT 14/12/2026', page_break=True)
    add('Quy định bổ sung về thẻ và trải nghiệm mobile', heading)
    add('Phụ lục này là một phần của GDD V6.0, làm rõ luật thưởng và thay thế các mô tả/mockup cũ chưa đủ về Kho thẻ, Xây bộ bài và mobile. Giữ nguyên catalog, chỉ số, giá và công thức chiến đấu; không suy diễn trạng thái triển khai từ đặc tả này.')
    add('Thẻ và nâng cấp', subheading)
    add('36 thẻ, 7 phẩm cấp cố định, cấp kỹ năng 1–5. Từ cấp L lên L+1 cần 180×L×bậc G và 2×L mảnh dùng chung; lần lượt 2/4/6/8 mảnh. Hệ số cấp là 1+0,05×(L−1), chỉ nhân damage/heal/shield gốc; không tăng buff, xuyên giáp, phản đòn, NL, CD hoặc thời hạn. Không đổi chỉ số theo bố cục UI.')
    add('Mảnh thẻ không phải mảnh riêng của từng ID và không dùng để nâng trang bị. Trang bị nâng l→l+1 tốn 12×l×r G; đột phá cấp 10 tốn 150×r G + 3×r J. Màn trang bị không được yêu cầu mảnh thẻ.')
    add('Kho thẻ và chi tiết thẻ', subheading)
    add('Cả 36 thẻ phải có tác dụng đọc được từ program/catalog: hệ số sát thương, số đòn, khiên/hồi, mục tiêu và hiệu ứng phụ quan trọng. Chi tiết dùng số tại cấp hiện tại; ghi rõ thời hạn và điều kiện như trúng đòn, có khiên hoặc Chỉ huy khi cần. Không hiển thị trường effectDesc trống; không ghi “tăng ATK” cho hiệu ứng gây sát thương theo ATK.')
    add('Hiển thị mảnh “đang có / cần” ở vùng nâng cấp. Chỉ một nút “Cách kiếm mảnh”; không thêm nút “Cần thêm mảnh”, nút tìm mảnh trùng chức năng, bộ chọn cấp giả lập hoặc bảng 5 cấp. So sánh nâng cấp chỉ cần cấp hiện tại → cấp kế tiếp; khi chưa sở hữu hoặc đã tối đa thì ẩn nâng cấp không áp dụng.')
    add('“Cách kiếm mảnh” mở hộp nhỏ giữa màn, có icon riêng cho từng nguồn, lượng thưởng, giới hạn nhận và điều kiện mở. Chọn nguồn đóng hộp và chuyển đúng màn. Nhấn ngoài, dấu × hoặc Escape đóng hộp, giữ chi tiết thẻ. Chỉ giới thiệu là đang hoạt động khi có luồng trả thưởng thật; nguồn chưa đủ điều kiện phải ghi rõ khóa/mốc mở, không dùng dấu tích như đã hoàn thành.')

    add('PHỤ LỤC F / F02 / NGUỒN MẢNH VÀ QUYỀN NHẬN', page_break=True)
    add('Nguồn mảnh và giới hạn nhận thưởng', heading)
    add('Đây là bảng tổng hợp các quyền nhận đã quy định trong Chương 02/05/08; bổ sung đường tìm nguồn, không tạo farm vô hạn hoặc thưởng lặp mới.')
    for line in [
        'Nhiệm vụ ngày: mốc 100 điểm nhận 40 G + 2 mảnh; một lần/ngày. Sang ngày mới làm mới nhiệm vụ, tiến độ và quyền mốc; không nhận lại tiến độ của ngày cũ.',
        'Mục tiêu quiz tuần: hoàn thành một quiz nhóm mới nhận 2 mảnh theo chính sách tuần; reset thứ Hai. Chỉ dẫn tới luồng này khi chức năng đã được triển khai và xác minh trả thưởng.',
        'Sao chiến dịch Standard: tổng 15/30/60/90 sao nhận 100/200/300/400 G và 2/4/6/8 mảnh, mỗi mốc một lần. Friendly không cộng sao chuẩn. Đánh lại có thể cải thiện sao nhưng không nhận lại mốc đã trả.',
        'Thẻ thưởng vượt ải lần đầu: Ải 10/20/30 trả C13/C19/C25, chung quyền lần đầu giữa Standard và Friendly. Nếu đã sở hữu đúng thẻ thưởng đó, đổi thành 10 mảnh; replay không sinh thêm thẻ/mảnh.',
        'Boss tháng: thắng lần đầu mỗi mức dễ/vừa/khó nhận 300/500/800 G + 5/10/15 mảnh. Quyền nhận tách theo người chơi, boss, kỳ tháng và mức khó; không thưởng lặp. Giữ nguyên lệnh truy cập, giới hạn trận và luật hết hạn ở Chương 08.',
        'Thử thách tuần: mở sau Ải 15, dùng luật luân phiên và ải gợi ý đã clear. Thắng một lần theo luật tuần nhận 150 G + 3 mảnh; replay không thưởng. Không mở campaign từ trận thử thách; giữ ST10 và điều kiện đội hình/deck của luật tuần.',
        'Tháp: mở sau Ải 30, vượt tầng tuần tự. Lần đầu mỗi tầng trong tháng nhận 60+10×t G; tầng 5/10 thêm 5/10 mảnh. Sang tháng reset tiến độ/quyền tầng, không reset đồ; replay không thưởng.',
        'Thành tựu: A11 sở hữu 18 thẻ → 10 mảnh; A12 sở hữu 30 thẻ → 20 mảnh; A19 dùng 12 thẻ khác nhau trong các trận thắng → 5 mảnh; A23 thắng tháp tầng 5 → 5 mảnh. Mỗi thành tựu một lần suốt tiến trình, không reset theo kỳ tháp.',
        'Cửa hàng sau Ải 3: S01 rương đồng 10 mảnh, giá 1.000 G hoặc 10 J, 1/ngày. S02 rương bạc 20 mảnh + bình ST nhỏ, giá 1.800 G hoặc 18 J, 1/tuần. Hai phương thức trả tiền dùng chung hạn mức SKU; nội dung cố định, không gacha.',
    ]: add(line)
    add('Reset theo Asia/Ho_Chi_Minh: ngày lúc 00:00, tuần vào thứ Hai, tháng vào ngày 1. Chốt kỳ và mục tiêu trên snapshot/entitlement khi bắt đầu trận; giữ nguyên luật grace/expiry. Ledger ghi nhận idempotent theo quyền nhận; gọi lại settlement, reload hoặc đổi phương thức thanh toán không tạo thưởng kép.')
    add('Túi tối đa 999 mảnh. Mua vượt sức chứa phải từ chối trước khi trừ tiền. Thưởng hệ thống vượt sức chứa chuyển hộp nhận, áp dụng hạn 30 ngày và quy đổi đã quy định; claim chỉ ghi có phần thực nhận, không mất hoặc nhân đôi phần dư. Màn kết quả phải hiện lượng mảnh/thẻ được cấp; backend ledger vẫn là nguồn sự thật, state frontend không thay thế kiểm chứng server.')

    add('PHỤ LỤC F / F03 / BỐ CỤC VÀ ANDROID', page_break=True)
    add('Xây bộ bài, thanh ghim và thao tác trình duyệt', heading)
    add('Xây bộ bài', subheading)
    add('Chia thẻ sở hữu theo Tấn công, Phòng thủ, Hồi phục, Hỗ trợ, Đặc biệt; nhóm rỗng có thể ẩn. Trong từng nhóm, sắp phẩm cấp cao → thấp (Đỏ, Hồng, Cam, Tím, Lam, Lục, Trắng), cùng phẩm cấp dùng thứ tự ID ổn định. Hiện số đã chọn/tổng riêng cho nhóm. Giữ đúng 12 ID khác nhau, ≥3 Tấn công và ≥2 Phòng thủ/Hồi phục; không đổi bộ giữa trận.')
    add('Mỗi thẻ hiện tên, NL, phẩm cấp và tác dụng ngắn 1–2 dòng tại cấp sở hữu: giữ số, số đòn và mục tiêu quan trọng. Ví dụ “120% ATK – 1 địch”, “Tự khiên 10% HPmax / Phản 50% ATK”, “Hồi 10% HPmax / 1 đồng minh”. Thẻ chỉ Chỉ huy phải có nhãn. Không dùng đoạn diễn giải dài hoặc cắt mất số/mục tiêu để ép hai dòng; điều kiện đầy đủ xem ở chi tiết thẻ.')
    add('Tiêu đề và thao tác cố định', subheading)
    add('Thanh tiêu đề kèm nút quay lại ở Xây bộ bài, Trang bị chỉ huy, Kho thẻ, Cửa hàng, Thành tựu và các màn dùng chung phải ghim phía trên vùng nội dung. Nội dung cuộn bên dưới, không phủ chữ/nút của thanh ghim. “Lưu bộ bài” là overlay ở đáy vùng nhìn, không cuộn cùng danh sách; chừa khoảng cuối đủ để đọc/chọn thẻ cuối. Khi lưu, thông báo hiển thị tại vùng thao tác; modal phải nổi cao hơn các thanh ghim.')
    add('Tuyệt đối không cuộn ngang trong /game: trang, bộ lọc/tab, danh sách, bộ bài, bảng, sheet, dialog và đấu trường. Dùng wrap/grid co giãn và min-width:0; không tăng viewport, thu nhỏ cả trang hoặc cắt mất nút/nội dung để che lỗi. Chỉ cho phép cuộn dọc. Kiểm cả scrollWidth/clientWidth của từng vùng chức năng, không chỉ document; nút tối thiểu 44×44 CSS px.')
    add('Android: vuốt lên để ẩn thanh địa chỉ', subheading)
    add('Trên Android trong trình duyệt thường, giữ thao tác vuốt/cuộn native để trình duyệt tự thu thanh địa chỉ. Không hiển thị nút vào/thoát toàn màn hình, không gọi requestFullscreen khi chạm/vuốt hoặc vào /game. Giữ vùng cuộn ngoài cần thiết, shell sticky và visualViewport/dvh để game bám vùng nhìn; thanh tiêu đề/nút lưu không được làm mất thao tác cuộn của trình duyệt.')
    add('Chỉ hiện gợi ý vuốt khi thanh địa chỉ còn mở và bàn phím đóng; khi thanh đã thu thì ẩn gợi ý. Không khẳng định ẩn URL là Fullscreen API. Vuốt ngược theo cơ chế trình duyệt để hiện lại; không chặn pinch zoom, không bắt xoay màn hình. WebView không hỗ trợ thu thanh thì giữ viewport an toàn, không giả trạng thái đã ẩn. Desktop có thể giữ nút fullscreen tùy chọn, chỉ sau thao tác rõ ràng của người dùng.')
    add('Nghiệm thu: mobile 320×500, 375×812, 430×800; cuộn đầu/cuối, chữ phóng lớn, thẻ dài/nhiều đòn/chưa sở hữu; kiểm thanh ghim, modal và các nguồn thưởng. Android Chrome thật phải kiểm vuốt thu/mở URL, xoay máy và bàn phím; mô phỏng viewport desktop hoặc unit test không đủ chứng minh thanh URL trên thiết bị đã thu.')
    output = path.with_suffix('.updated.docx')
    with ZipFile(output, 'w', ZIP_DEFLATED) as dst:
        for item in src.infolist():
            dst.writestr(item, etree.tostring(xml, xml_declaration=True, encoding='UTF-8', standalone=True) if item.filename == 'word/document.xml' else src.read(item.filename))
output.replace(path)
print(f'Updated: {path}')
print(f'Backup: {backup}')
