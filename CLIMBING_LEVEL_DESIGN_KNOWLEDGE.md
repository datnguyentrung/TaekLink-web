# CLIMBING LEVEL DESIGN KNOWLEDGE

Audit snapshot cây làm việc TaekLink-web (HEAD b20f639) và ai-receptionist-web-be-java (HEAD 70c94b8), bao gồm thay đổi chưa commit. FE = `TaekLink-web/src/features/game/adventure/`; BE = `ai-receptionist-web-be-java/src/main/java/com/dat/ai_receptionist_web/`. Các dòng viện dẫn thuộc snapshot đó. Không đổi source, không thêm chương.

## 1. Executive summary

Sáu chương đều PASS solver vật lý chính thức; cả sáu vẫn PASS khi bỏ bệ risky. Solver khởi tạo lại world mỗi cú, không chạy một lượt leo liên tục và không kiểm camera RUSH. Thiết kế hai mode cần replay liên tục riêng. RUSH đứng yên tại spawn chết sau 3.525 giây mô phỏng, ASCENSION không dâng gai vì thời gian. Java giữ run và cấp thưởng theo catalog rút gọn; frontend sở hữu level và physics. Phụ lục mang nguyên schema, dữ liệu **tất cả chương**, Java catalog và simulator có thể chạy ngoài repo.

## 2. Vật lý và tầm nhảy

FE `climbing/physics.ts:16–61,172–257,455–833,915–972`, `climbing/ClimbingEngine.ts:377–458,510–602`, `screens/ClimbingScreen.tsx:190–276`.

| Hạng mục | Giá trị |
|---|---|
| Hệ tọa độ | World X 0–360, tâm chân x 13–347, Y dương xuống, y là đáy chân; floorY=0 trong catalog, không giới hạn Y trên cho ASCENSION |
| Hitbox | Platform/gate 26×52; trap 26×44 |
| Thời gian | 120 Hz; RAF cap 0.1 s, tối đa 12 tick/frame, bỏ dư khi chạm cap |
| Charge/độ cao | Tap ≤100 ms, cap 950 ms; H=70–300 px |
| Gia tốc dọc | 1200 lên, 1500 xuống, terminal +1350 px/s |
| Đi bộ | ±112 px/s, accel 1200, decel 1800 px/s² |
| Air steering | 420 px/s², cap tăng tốc theo hướng giữ 156.8; không input không drag, có thể giữ vx launch=200 |
| Fall | Panic từ 340 px dưới apex; hard land từ 420, khoá 420+220 ms, mỗi đoạn nhân recoverMult 0.7–1; soft land >16 px, animation 90 ms |

`q=clamp((holdMs−100)/850,0,1); p=q²(3−2q); H=70+230p; vx0=dir*(100+100p); vy0=−sqrt(2400H)`. Tick đầu giữ đặt charge=0; các tick sau cộng dtMs, đứng yên (vx=0); thả nhảy theo hướng tại thời điểm thả, không mang đà đi bộ/moving/ice. Không tự nhảy khi đầy. Trên không giữ hướng để tăng/giảm vx và lật facing; từ +200 cần khoảng 200/420 s để hãm về 0 nếu không va. Hai hướng triệt tiêu; tilt gamma ngoài ±8° dùng khi không bấm hướng. A/D hoặc ←/→, Space/W/↑; chạm nửa màn để lái, vuốt xuống >18 CSS px đổi sang giữ nhảy. Có thể giữ qua lúc tiếp đất để bắt đầu charge; **NOT IMPLEMENTED** coyote time, buffer cho press-release trên không, cooldown riêng, wall jump/bounce. Biên và mặt cạnh solid dừng vx.

Tới đỉnh `ta=−vy0/1200`: `y=y0+vy0*t+600*t²`. Sau đỉnh `u=t−ta`: `y=y0−H+750*u²` tới u=.9 s, sau đó `y=y0−H+607.5+1350*(u−.9)`. Tick chia tại apex/terminal, x cập nhật trước y. Đáp nếu vy≥0, nextY≥prevY, prevY≤plat.y+0.5 và nextY≥plat.y, overlap nghiêm ở x cuối tick; chọn top cao nhất, hoà ưu tiên entry đầu. Sàn plane phủ ngang ở floorY kể cả thiếu bệ floor. Khi đi khỏi support tìm bệ cùng y (tolerance .5), nếu không thì rơi. Solid có va cạnh với độ cao body và epsilon .5, va dưới đáy bằng đầu khi đang lên: snap feet=bottom+52, vy=0. Không có nảy tường.

Bảng dưới đo bằng engine: từ x=13, không gió/chướng ngại, một bệ đo full width, giữ hướng trong chuyến bay, mode ASCENSION H=800. Tầm là dịch chuyển **tâm chân**, không gồm đi trước khi charge. Cột 950 là tầm tối đa không gió trong phép đo (vx=200 giữ nguyên); bounce xuất phát sau khi landing đã kích hoạt. — = không đáp. 300 là trường hợp biên apex, không dùng làm bước bắt buộc.

| ΔY (px) | Thời gian 950 (s) | Tap 100 | 550 ms | 700 ms | 850 ms | 950 ms | Bounce |
|---:|---:|---:|---:|---:|---:|---:|---:|
| 50 | 1.29 | 75.63 | 159.39 | 210.49 | 248.49 | 258.33 | 173.92 |
| 100 | 1.23 | — | 146.33 | 197.05 | 237.04 | 245.00 | 163.46 |
| 125 | 1.19 | — | 138.49 | 191.08 | 230.50 | 238.33 | 158.24 |
| 150 | 1.16 | — | 128.03 | 183.62 | 222.33 | 231.67 | 153.01 |
| 175 | 1.12 | — | 116.27 | 174.66 | 214.16 | 223.33 | 146.48 |
| 200 | 1.08 | — | — | 164.21 | 205.98 | 215.00 | 139.94 |
| 225 | 1.03 | — | — | 150.77 | 196.17 | 205.00 | 132.10 |
| 240 | 0.99 | — | — | 138.83 | 188.00 | 198.33 | 126.88 |
| 250 | 0.97 | — | — | 125.40 | 183.10 | 193.33 | 122.96 |
| 275 | 0.89 | — | — | — | 166.75 | 178.33 | 111.20 |
| 300 | 0.72 | — | — | — | — | 143.33 | 83.76 |

`Dcenter=abs(cB−cA)`, `Dedge=max(0,Dcenter−(wA+wB)/2)`. Khoảng thực từ x khi thả đến miền x đáp `(leftB−13,rightB+13)∩[13,347]` tại tick đáp. Overhang ở hai bệ có thể giảm gần 26 px so với gap mép; solver lấy điểm cất cách mép vào trong 2 px. Tính vùng đáp có margin, kiểm cả trường hợp quá đà qua đích. Motion thay đổi miền theo đồng hồ; gió/collision có thể đổi bảng.

## 3. Camera và gai đáy

FE `climbing/camera-strategy.ts:3–159`, `climbing/hazard-rise.ts:14–70`, `catalog/climb-modes.ts:6–97`, `climbing/physics.ts:776–828`, `climbing/ClimbingEngine.ts:377–390,480–506,610–635`.

Canvas logical W=360, H=clamp(360*CSSheight/CSSwidth,420,800), mặc định trước resize 570. Backing store round(CSSsize×min(DPR,2)), scale X/Y độc lập; ở giới hạn H có thể méo tỉ lệ hình. ScreenY=y−C; nhìn phía trên chân y−C, dưới chân H−(y−C) (trừ 32 để lấy đáy còn sống). Spawn/restore: `C=startY−H+96; S=startY+64` với S là tip gai; không có camera ngang. Chết khi chân y≥S hoặc y≥C+H, kiểm trước và sau cập nhật camera. Pause dừng tick, blur/ẩn trang auto pause. Độ cao max(0,floorY−y), HUD round(px/10) m; progress target tính tới đỉnh hình chữ nhật gate cao hơn bệ 64 nếu gateY=summitY.

**RUSH:** Từ tick 1, `t+=dt; S-=24*sample(curve,32*t)*m*dt; C=S+32−H`. Mốc curve (tọa độ thời gian đã nhân 32, multiplier) (0,.7),(300,1),(600,1.35),(1000,1.85),(1400,2.3),(1800,2.8). Nội suy từng đoạn, ngoài cap giữ 2.8. Tốc độ ở mốc 16.8/24/32.4/44.4/55.2/67.2 px/s; gia tốc đoạn =24*m*32*Δmult/Δcoord. Không đổi theo chương/cao độ, trái chú thích `heightPx`. m mặc định 1, FAST_SPIKES 1.4 (94.08 cap), hàm tạo clamp min .5. Trước khi C đổi tick này, clamp y≥C+52+12 và xoá vy âm nếu bị cắt. Gần đỉnh, chỉ còn khoảng 64 px trên chân, 12 trên đầu; phải để camera mở đường đủ trước khi nhảy, tránh kẹt giữa chờ camera và gai. Resize giữ S, tính C mới. Cảnh báo gap<160. Ngân sách đứng tại yP là N tick nhỏ nhất có tổng quãng gai dâng ≥ SArrival−yP. Khi đạt cap: ceil(120*gap/(67.2*m)). Spawn đo 423 tick=3.525 s hoặc FAST_SPIKES 309 tick=2.575 s. Trừ thời gian đi, chờ, charge, không dựa vào wall time hoặc pause.

**ASCENSION:** Không dâng theo thời gian. Nếu y<C+.42H, tính `C=min(C, C+(y−.42H−C)*(1−exp(−10dt)), y−52−12)`; ngược lại giữ. `S=min(S,C+H−32)`. Không hạ C hay S khi rơi; vẫn có thể còn follow lên trong lúc rơi nếu chân ở trên follow line. Best height ghi cả khi bay, không drive S; cả hai mode có progressGapPx=null. Quanh line: nhìn trên chân .42H=176.4–336 px; dư rơi khoảng .58H−32=211.6–432 px, số thật là S−y. Resize `C=min(C,S+32−Hnew); S=min(S,C+Hnew−32)`. Cảnh báo <150. Đứng lâu được nếu bệ/hazard ổn định; nhảy rồi lỡ có thể làm gai dâng qua bệ cũ. Hai mode cần test ở H420 và H800, nhất là đoạn bẫy/dò đích.

## 4. Bệ, trap và môi trường

FE `contracts/adventure.types.ts:3–87`, `climbing/physics.ts:63–102,222–249,401–452,524–774`. Schema đầy đủ phụ lục. Required platform id,x,y,width,height,kind,coinReward; optional motion và route. Runtime direct level có height mặc định 16 ở solid collision và 14 khi render, coins mặc định 5; không dựa vào default để bỏ field catalog.

| Kind | Cơ chế; ví dụ đang có |
|---|---|
| floor | Bệ thường ở groundY cộng floor plane. ch1_p0 x0 y0 w360, h24, 0 coin. |
| one_way | Chỉ đáp từ trên, xuyên từ dưới/cạnh, không drop-through. ch2_p4 làm bậc giữa moving và ice. |
| solid | Va chân/cạnh/đầu như §2; không có trong catalog, có cấu hình fixture hợp lệ `tests/climbing-engine.test.ts:121–149`. Tạo hành lang có đủ 52 px cho thân và thử vòng cạnh. |
| checkpoint | Bệ một chiều, không biến loại vì modifier; không có revive giữa chương. ch1_p9 đặt dưới gate. |
| moving | x+amp*sin(2π*t/periodMs+(phase??0)), phase radian, t ms, thiếu motion thì offset 0. Đang đứng nhận Δoffset trước input, clamp biên; không hưởng vx bệ lúc cất. Giữ toàn sweep trong world, kiểm shift cả khi start. ch2_p3/p8. |
| crumble | 1100 ms đứng thì biến mất, 2600 ms hồi; rời trước vỡ thì standMs giảm 0.5 mỗi ms, reset khi hồi. Charge 950 ms gần hết ngân sách; cần đáp vào bệ ổn định sau đó. ch2_p6. |
| bounce | Đáp → vx=0, vy=−sqrt(720000), bật ngay, không grounded, không charge/cooldown; vẫn ghi landing, thưởng và lastSafe. Không steer thì bật thẳng; tầm steer ở bảng. ch3_p6. |
| ice | Accel 360, decel 180, giữ 60% vx lúc đáp. Từ 112 rồi thả trượt 34.379 px/75 tick; thường 3.033 px/8 tick. Công thức tổng max(0,|v0|−i*a/120)/120; charge xoá vx. ch2_p5. |

Bẫy dùng AABB strict 26×44, không tính tiếp xúc biên, test cuối tick. Hit đầu theo thứ tự nếu không miễn: vx=±150 ra xa tâm bẫy (hoà sang phải), vy=−130, mất grounded, hủy charge, miễn trap 1000 ms; không có HP, không chết trực tiếp vì trap. Gió vẫn chạy trong miễn, knockback ghi đè sau vòng hazards. Nguồn FE `climbing/hazards.ts:4–97`, `physics.ts:759–774` trong cùng thư mục.
- wall_spike: rect x,y,width,height luôn bật. Để thân an toàn ở band, tâm cách rect ≥13 px theo X, cộng 10 nếu muốn tránh cả hình răng nhô. Kiểm cả moving sweep và quỹ đạo, không có warning theo giờ.
- falling_rock: `u=mod(t+phaseMs,periodMs)` dương, phase mặc định 0; warn khi u<telegraph (700 ms mặc định), tiến độ u/telegraph; sau đó top=topY+fallSpeed*(u−telegraph)/1000 (520 mặc định), hình vuông size, tâm ngang x, idle nếu top>groundY. Reset modulo; period ngắn có thể cắt pha. Không tương tác bệ. Thời gian tiếp cận thực tùy y, telegraph có thể ngoài viewport; marker và cột báo tối đa 80 px.
- wind: feet trong [y,y+height], không grounded thì vx=clamp(vx+force*dt,−320,320), sau khi đã di chuyển tick này. Full width, force có dấu, nhiều zone xử lý tuần tự. Đặt đích moving ở vị trí còn nhiều pha đáp.
- fog/dark: chỉ hình ảnh. Fog gradient phủ world dải y, feather 80 px, alpha .45 mỗi lớp, cull theo lõi; có thể cộng khi chồng lớp. Dark lấy max strength theo feetY (1 trong dải và giảm tuyến tính trong 80 px), opacity .6×strength, spotlight quanh (x,y−22) từ radius 67.5 tới 150. Chi tiết FE `climbing/environment.ts:3–40`, `climbing/ClimbingEngine.ts:1083–1222`.

## 5. Validator và thiết kế

FE `climbing/map-validator.ts:26–267`. BFS theo ID: seed mặt spawn và floor full width; tại mỗi node sample x từ x+2 tới x+w−2 clamp [13,347], step18, thêm midpoint nếu chưa có mẫu <4 px, và hai đầu. Thử dir −1/0/1, hold 100,175,250,325,400,475,550,625,700,775,850,900,950. Mỗi lần reset world mode ASCENSION H570, inject launch, chạy stepFixedTick không input tối đa 300 tick, lấy landing đầu kể cả bounce. Ghi witness đầu (from/launchX/hold/dir), queue bệ mới. Không yêu cầu mỗi cạnh đi lên. Gate check **hình học**: nới miền tâm trên bệ 12 px mỗi đầu, clamp world rồi nới 13 px theo thân, test overlap gate và thân dọc. Valid khi mọi bệ reachable và gate đạt từ ít nhất một bệ. Solver dùng solid collision và hazards runtime; không có tiêu chí riêng safe/risky, không stop edge lúc dead, zone chỉ visual. Audit thêm lần bỏ risky, không phải validator chính thức.

| Quy tắc | Căn cứ |
|---|---|
| 6 chương, 11/14/16/23/28/35 bệ, W=360, không boss/seal, y giảm nghiêm, gap entry kề ≤240, next-ID theo order hiện tại | FE `tests/catalog-persistence.test.ts:24–51` |
| Ice giữa màn, không gate; wall spike không cắt x mở rộng 13 px của bệ tĩnh khi overlap Y của thân 44 | FE `tests/environment.test.ts:65–76`, `tests/hazards.test.ts:72–87`; không kiểm rock/wind/motion envelope ở test này |
| Không có luật tổng quát về min width, reward, số bẫy, ID pattern, chapter height | Giữ số hữu hạn, kích thước/period dương, coin nguyên ≥0, ID duy nhất, không dùng __floor__, một checkpoint đúng gate. Java không cấp platform coin ≤0. Duplicate có thể bị map/set che mất. |

Các PASS giả: đặt lại rock/moving ở t=0 mỗi cạnh; nhảy từ bệ bounce như có thể đứng; bỏ phí thời gian di chuyển/charge/crumble, không nối x đáp với x cất; camera RUSH và death không là ràng buộc đường; gate có thể overlap từ bệ khác hoặc x “đi ngang” bị solid chặn; hazard knockback có thể giúp cạnh PASS. Có cả FAIL giả vì mẫu thưa, không air steer hay chọn phase hoặc walk-off. Dùng replay chuỗi input liên tục cho hai mode, kiểm cả nhiều H, modifier nếu cần.

Hai tuyến song song khả thi nếu y hai tuyến lệch nhau để test order không fail, không bắt buộc bệ theo thứ tự. Dùng solid cho đường vòng/trần, one_way cho đường bỏ bậc, bounce→moving→bệ ổn định, crumble làm cửa sổ nhảy, ice làm thử thách hãm; wind+moving cần thử sai pha. Bệ nghỉ nên rộng, không trap, ASCENSION nghỉ được; RUSH chỉ đứng trong ngân sách. NOT IMPLEMENTED bệ di chuyển trục Y, phase do trigger, công tắc, HP, tạm dừng gai theo phân đoạn, checkpoint hồi sinh hay khóa tuyến theo mode.

Tầng đề xuất theo bao đo 550/700/850/950 ms tương ứng dễ/vừa/khó/cực khó; đây là bao so sánh chứ không phải hard rule. Ví dụ Δ175, tầm lần lượt 116.27/174.66/214.16/223.33 px. Phân mức theo khoảng tâm cần đi, còn margin x/timing, khả năng nhìn thấy đích và mức nghiêm trọng khi hụt; chỉ bệ tùy chọn nên ép vào biên max. Luôn đo ở các x/charge lân cận và khi tiến trình camera thay đổi.


## 6. Catalog, độ khó và pattern

Số liệu min/max/mean. Gaps tính giữa entry kề theo array; tuyến chính bỏ risky; width bỏ floor; X moving lấy tọa độ gốc. Risky là số bệ gắn nhãn, không phải số route trong đồ thị. Hai test (đủ bệ, bỏ risky) đều PASS ở cả sáu chương. Không có trường difficulty chương.

| ID | Bệ / độ cao | ΔY tất cả | ΔY chính | ΔX tâm / mép tuyến chính | Rộng | Risky | Bệ theo loại | Trap; zone | Tổng coin bệ / thắng coin / XP |
|---|---:|---|---|---|---|---:|---|---|---|
| ch1_dojo | 11 / 1240 | 65.00/150.00/124.00 | 115.00/150.00/137.78 | 72.50/150.00/128.33 ; 0.00/25.00/13.89 | 60.00/200.00/127.50 | 1 | floor 1, one_way 9, checkpoint 1 |  ;  | 110/60/120 |
| ch2_bamboo | 14 / 1720 | 75.00/175.00/132.31 | 120.00/175.00/156.36 | 70.00/170.00/144.09 ; 0.00/60.00/38.18 | 50.00/190.00/108.85 | 2 | floor 1, one_way 7, moving 2, ice 2, crumble 1, checkpoint 1 | wind 1, falling_rock 1 ; fog 1 | 179/85/170 |
| ch3_cliff | 16 / 2260 | 85.00/190.00/150.67 | 130.00/190.00/173.85 | 72.50/162.50/143.85 ; 0.00/65.00/47.31 | 50.00/180.00/100.00 | 2 | floor 1, one_way 7, moving 2, ice 2, crumble 2, bounce 1, checkpoint 1 | wall_spike 2, wind 1, falling_rock 1 ; fog 1, dark 1 | 248/120/240 |
| ch4_glacier | 23 / 3480 | 80.00/220.00/158.18 | 135.00/220.00/183.16 | 66.00/162.50/146.68 ; 0.00/70.00/55.47 | 48.00/180.00/91.32 | 3 | floor 1, one_way 5, ice 7, moving 4, crumble 3, bounce 2, checkpoint 1 | wind 2, wall_spike 2, falling_rock 2 ; fog 2 | 460/170/340 |
| ch5_tempest | 28 / 4560 | 95.00/205.00/168.89 | 140.00/205.00/190.00 | 65.00/162.50/149.04 ; 0.00/74.00/62.46 | 46.00/180.00/87.52 | 3 | floor 1, one_way 7, moving 5, crumble 5, ice 6, bounce 3, checkpoint 1 | wind 3, wall_spike 3, falling_rock 2 ; fog 1, dark 1 | 664/230/460 |
| ch6_dragon_peak | 35 / 5920 | 95.00/215.00/174.12 | 140.00/215.00/197.33 | 76.00/163.00/153.27 ; 0.00/82.00/67.73 | 44.00/180.00/84.18 | 4 | floor 1, one_way 6, ice 8, moving 7, crumble 8, bounce 4, checkpoint 1 | wind 3, wall_spike 4, falling_rock 3 ; fog 2, dark 1 | 1070/320/650 |

1. Dojo nhập môn, bệ thường rộng, zigzag và một bệ thưởng phụ; không trap.
2. Bamboo đưa moving/ice/crumble vào, wind/rock/fog làm thử thách thời điểm.
3. Cliff thêm bounce, gai hai bên và dark, yêu cầu đọc đường bay.
4. Glacier dùng nhiều ice, các nhịp bệ hẹp hơn, moving/crumble.
5. Tempest nhiều gió, phối với moving và rock.
6. Dragon Peak dài nhất và nhiều bệ động nhất, bốn bệ risky, phối tối và gai hai bên.

Mẫu lặp chính là trái–phải, số bệ và chuỗi động tăng khi lên chương. Solid chưa dùng, branch thường ngắn. Có thể làm nhánh tái nhập sau nhiều bệ, shortcut bounce nối đích chuyển động, hành lang solid có lớp đọc trước, phân đoạn wind ngược chiều hoặc điểm quyết định rộng; kiểm chuyển đoạn có vị trí đứng và thời gian quan sát thực. Không yêu cầu rơi sâu ở tuyến chính nếu sau apex của nhánh chính gai có thể khóa đường quay lại.

## 7. Run, thưởng, checkpoint và tích hợp

FE `TaekLink-web/src/features/game/state/useGameStore.ts:439–493,552–790`, `screens/ClimbingScreen.tsx:41–48,117–187,384–403`, `climbing/ClimbingEngine.ts:480–602`, `persistence/progress-repository.ts:190–225,440–485`; BE `service/Game/GameRunService.java:66–279,342–449`.
- Start kiểm version và unlock, đóng run mở cũ, start revision 1, seed unsigned 32-bit khác 0, x180/groundY, visited rỗng. Continue cùng chapter dùng run cũ; retry forceNew. Restore x/y/IDs đã lưu, không restore đồng hồ, velocity, charge, camera/pha bẫy, gai khởi tạo cách chân 64 px. Pause cùng engine giữ trạng thái. Seed không điều khiển pha moving/rock; mode/ghost/modifiers là lựa chọn local.
- Mọi landing cập nhật lastSafe, kể cả bounce/floor; spawn support được đánh dấu visited. Chỉ frame coinsEarned>0 gọi callback; bệ 0 coin hoặc đáp lại bệ cũ có thể không tạo checkpoint sync. Record cập nhật local cache và gộp ID, trong path này batch flush khi finish, không thấy timer được đặt. Exit bỏ batch chưa flush, gọi abandon; chưa trực tiếp xoá activeRun cache trong action. Không có revive tự động từ checkpoint sau death.
- Frontend summit khi body overlap rect gate (gateX−28,gateY−64,56,64), grounded và hết khoá; không yêu cầu đứng trên một ID cụ thể. Server complete cần visited checkpoint **đầu tiên** trong catalog, không kiểm vị trí gate hay toàn bộ tuyến. Đặt một checkpoint có thưởng dương ngay dưới gate, buộc landing, tránh đi ngang từ bệ khác. Frontend ghi unlock local trước completion server và nuốt lỗi, nên hydrate sau reconnect có thể đưa tiến trình về trạng thái server. Engine dispatch summit trước death nếu cùng frame.
- Backend platform coin theo coinReward canonical >0, chỉ lần đầu mỗi ID/run (ledger key platform:runId:pid). Victory grants victoryCoins/victoryExp theo victory:runId, thêm completed và unlock entry kế; run mới có thể kiếm lại. Death không thưởng victory, không xoá coin đã sync, kết thúc server bằng abandon. Level do XP tổng trong `service/Game/GameProfileEconomyService.java:243–260`; không có score tổng hợp, records/ghost local theo chapter+mode, summit thắng non-summit, summit nhanh hơn tốt hơn, còn lại xếp height (`climbing/ghost.ts`, store 710–729).
- Modifiers `catalog/climb-modifiers.ts:1–58`, `climbing/modifiers.ts:1–22`: FAST_SPIKES x1.4 RUSH, cộng .30 coin; SLIPPERY đổi bệ thường thành ice +.25; FRAGILE ưu tiên đổi thành crumble +.35. Không đổi floor/gate/bệ có type, có thể giữ flag solid trên bệ đã đổi. VFX coin = round(base×mult); store bỏ amount và Java chỉ dùng spec, nên bonus không đi vào số coin backend. Không có modifier mode trong DTO kiểm thưởng.
- Server check ownership/session type bằng truy vấn lock, state, revision nếu gửi, ID hợp lệ, ledger idempotency, events cap 200 và seq tăng/không trùng. bestHeight chỉ lấy max client báo. Không có server replay physics hay kiểm tương ứng tọa độ/ID, bằng chứng input, checkpoint order, anti-cheat dựa trên mode hoặc ranked leaderboard. Không xác minh auto-expiry server chỉ từ comment trong store.

API dưới /api/v1/game (FE `api/game-run.api.ts:1–7,155–287,298–401`; BE `controller/Game/GameRunController.java:12–78`; Java records đầy đủ phụ lục). FE gửi X-Game-Catalog-Version và idempotency headers nếu có.

| Endpoint | Contract |
|---|---|
| GET /catalog | CatalogResponse: catalogVersion, catalogHash, chapters, skins; Canvas dùng local catalog |
| GET /progress | ProgressResponse: player/tenant/version, coins/diamonds/exp/level, unlock/completion, skins, flags, activeRun, revision |
| POST /runs | chapterId, catalogVersion → RunResponse; catalogVersion bắt buộc theo server |
| GET /runs/active | RunResponse hoặc 204 |
| POST /runs/{runId}/checkpoint | expectedRevision, platformIds,lastSafeX,lastSafeY,bestHeight,events[] → run,coinsDelta,totalCoins |
| POST /runs/{runId}/complete | FE gửi {}; Java cho expectedRevision tùy chọn → completed,rewardCoins,rewardExp,leveledUp,unlockedChapterId,progress |
| POST /runs/{runId}/abandon | {} → abandoned |
| PUT /loadout/skin; POST /shop/skins/{skinId}/unlock | equip body skinId, unlock path → ProgressResponse |
| PATCH /tutorial-flags | flags {climbDone?} → ProgressResponse |

FE/BE version global adventure.2; ChapterDefinition.version là metadata riêng, không migrate toạ độ/IDs theo version chương khi tiếp tục. Java catalog hash SHA-256 của JSON catalogVersion/chapters/skins. Thêm chương cần mở rộng union trong `contracts/adventure.types.ts`, record và CHAPTER_LIST trong `catalog/chapters.ts:3–357`, Java `service/Game/GameAdventureCatalogService.java:16–81,83–249`. Đồng bộ id/order/name/subtitle/version/worldWidth/groundY/summitY/gateX/gateY, tuples platform và victory rewards; Java DTO không có theme/motion/route/hazards/zones. Không đổi ID/thứ tự dữ liệu đang dùng mà bỏ qua active run. Khi thêm palette, sửa getChapterPalette và đăng ký assets. Cập nhật test có số lượng/order/next-ID cố định, chạy `catalog-persistence, climbing-engine, environment, hazards, routes, api-sync` và các bài mode/modifier/platform; Java `src/test/java/com/dat/ai_receptionist_web/service/Game/{GameRunServiceTest,GameRunControllerMappingTest,GameSecurityAndVerificationTest,GameConcurrencyAndE2eTest}.java`, và e2e fixtures theo contract. Mẫu hoàn chỉnh đã PASS: toàn bộ ch1_dojo trong phụ lục FE và entry Java tương ứng.

## 8. Render

FE `climbing/ClimbingEngine.ts:88–236,610–745,908–1120,1141–1335`. Canvas sky gradient, parallax far/mid/ground hệ số .14/.32/.52, alpha .88/.58/.35, tile mirror và scrim .32, fallback silhouette. Palette hardcode theo fragment ID (dragon/ch6, tempest/ch5, glacier/ch4, cliff/ch3, bamboo/ch2, fallback); field theme trong config không drive Canvas. Năm vùng progress (0,.2,.4,.6,.8) là Sân Tập/Rừng Tre/Vách Đá/Mây Mù/Đỉnh Tháp; không đổi physics (`catalog/tower-regions.ts:10–24`).
- Bệ live có thân bo, lip 3 px, border; ice cyan, moving teal, crumble nâu/rạn và rung ±1.5 px, bounce hồng và vạch, solid slate. Risky cam ưu tiên với viền dash; coin vàng radius 6 ở bệ chưa visited. Floor phủ nền, checkpoint không hình riêng; gate viền vàng với nhãn và pulse.
- Trap vẽ răng đỏ, rock marker vàng và khối slate, gió xanh có vệt; fog/dark phủ world dưới HUD. Gai đáy tip S, răng cao24 rộng30, warning dash ở S−6 và vignette đáy 130. Reduced motion giảm rung/bob/drift/blink, không đổi physics. Các field tuỳ chỉnh gián tiếp từ schema là vị trí/kích thước/kind, thời điểm hazard/motion, gió, vùng, rewards và vị trí gate; màu nhận dạng, palette/background, gate size, hiệu ứng warning là code.

## 9. Checklist và tình trạng xác minh

1. Kiểm tuple FE/BE và version; 360 px, y giảm, thứ tự ổn định, reward nguyên, một gate checkpoint; tránh mô hình phải tải asset chưa đăng ký.
2. Chạy validator gốc và bản bỏ risky; xem witness, kiểm solid và cả sweep của moving, mọi cửa sổ rock, drift/overlap gió, khoảng nhìn trước khi thả.
3. Replay input liên tục từ spawn, ở RUSH/ASCENSION và H420/H800; thử charge sớm/muộn, rơi hụt, bệ dự phòng, modifiers. Không tuyên bố PASS chạy end-to-end từ witness cục bộ.
4. Chạy test UI real browser 320×500, 375×812, 430×800 và font/zoom lớn; kiểm HUD/nội dung dài, tutorial, pause, result và mọi scroll container, lưu ảnh; kiểm test state bổ sung của /game theo AGENTS.md khi có chỉnh UI.
5. Kiểm checkpoint, death, retry, completion, reward/unlock sau reload trên API thật và mock. Cập nhật các test cố định số chương khi thêm chương.

Node chạy engine và validator gốc: sáu chương PASS và sáu bản bỏ risky PASS, không issue; số đo bảng và mô hình gai trích từ stepFixedTick/stepRise. Chạy Vitest tuần tự cho phạm vi leo: **12 file, 84 test PASS** (bỏ mission-store). Đối chiếu tự động: **127 tuple bệ FE/Java trùng** (ID, x/y, width/height, kind, coinReward). Lượt Vitest rộng ghi nhận 85 pass, 4 timeout trong mission-store và worker climbing-engine thoát bất thường. Maven dừng do JVM thiếu bộ nhớ trước khi cho kết quả test. Vite từng khởi động rồi hết bộ nhớ lúc optimizer. Playwright đã thử hai luồng Tutorial/RUSH trên /game bằng Chrome và fixture; còn trace/screencast nhưng không có báo cáo hoàn thành. Vì vậy kết quả kiểm browser 3 viewport và API thật là UNKNOWN. [Bằng chứng lần chạy browser](C:/Users/datng/.codex/visualizations/2026/12/21/01a29844-14e9-7071-be93-c279faa914df/playwright).

## Phụ lục A — snapshot chạy độc lập

Mỗi fence `file:` chứa module, line đầu là line 1 source gốc. `catalog/chapters.ts` là export đầy đủ metadata, theme, tất cả bệ, hazards, zones, reward và risky flags; trường optional vắng nghĩa là không khai báo. Không có danh sách cạnh route cố định. `java/catalog.java` là bản backend tương ứng. Có thể đọc catalog trực tiếp trong báo cáo.

Lưu snippet sau vào extract.py, đặt cạnh báo cáo rồi chạy `python extract.py`. Dùng Node 24: `node climb-audit/measure.mjs climb-audit climb-measurements.json`. Output JSON chứa witnesses/issue đủ và bản bỏ risky. Thử chapter data khác bằng thêm vào record/list của bản trích hoặc gọi validateChapter(data) từ module validator. Đây là chạy physics không cần browser/UI hay repo gốc.

```python
from pathlib import Path
import re
md = Path("CLIMBING_LEVEL_DESIGN_KNOWLEDGE.md").read_text(encoding="utf-8")
for name, code in re.findall(r"^`{3}\w+ file:([^\n]+)\n(.*?)^`{3}$", md, re.M | re.S):
    path = Path("climb-audit") / name
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(code, encoding="utf-8")
```


 
### contracts/adventure.types.ts

```typescript file:contracts/adventure.types.ts
export type SceneState = 'LOBBY' | 'CLIMB_TUTORIAL' | 'CLIMBING' | 'RESULT' | 'PAUSED';

/**
 * Climbing platform definition in world space.
 * World X is [0, 360]. World Y+ points downward; ground floor is y = 0,
 * and ascending platforms have negative Y values.
 */
export interface PlatformDef {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  kind: 'floor' | 'one_way' | 'solid' | 'checkpoint' | 'moving' | 'crumble' | 'bounce' | 'ice';
  /** Horizontal sweep for kind 'moving': amplitude in px, full period in ms. */
  motion?: { amp: number; periodMs: number; phase?: number };
  coinReward: number;
  /** Optional shortcut: narrower and near a hazard, with a bigger coin reward. */
  route?: 'risky';
}

/** Traps. Contact knocks the player back (no HP): the cost is lost height, not stats. */
export type HazardDef =
  | { id: string; type: 'wall_spike'; x: number; y: number; width: number; height: number }
  | {
      id: string;
      type: 'falling_rock';
      /** Horizontal center of the fall column. */
      x: number;
      topY: number;
      groundY: number;
      size: number;
      periodMs: number;
      phaseMs?: number;
      telegraphMs?: number;
      fallSpeed?: number;
    }
  | {
      id: string;
      type: 'wind';
      /** Top of the wind band (world Y, Y+ down) and its height. */
      y: number;
      height: number;
      /** Horizontal acceleration in px/s² (negative = blows left). */
      force: number;
    };

/** Visual environment band (world Y, Y+ down). Never blocks the player, only reduces sight. */
export interface EnvZoneDef {
  id: string;
  type: 'fog' | 'dark';
  y: number;
  height: number;
}

export interface ChapterDefinition {
  id: 'ch1_dojo' | 'ch2_bamboo' | 'ch3_cliff' | 'ch4_glacier' | 'ch5_tempest' | 'ch6_dragon_peak';
  order: number;
  name: string;
  subtitle: string;
  version: number;
  worldWidth: number;
  groundY: number;
  summitY: number;
  gateX: number;
  gateY: number;
  theme: {
    skyTop: string;
    skyBottom: string;
    accent: string;
    platformColor: string;
  };
  platforms: PlatformDef[];
  hazards?: HazardDef[];
  zones?: EnvZoneDef[];
  victoryCoins: number;
  victoryExp: number;
}

export interface ChapterCheckpoint {
  chapterId: string;
  lastSafePlatformId: string;
  playerX: number;
  playerY: number;
  bestHeight: number;
  claimedPlatformIds: string[];
  revision: number;
  updatedAt: string;
}

export interface RewardClaimRecord {
  claimKey: string;
  tenantId: string;
  playerId: string;
  sourceType: 'platform_coin' | 'chapter_victory' | 'daily_mission';
  sourceId: string;
  coins: number;
  exp: number;
  claimedAt: string;
}

export interface RunContext {
  runId: string;
  tenantId: string;
  playerId: string;
  chapterId: ChapterDefinition['id'];
  scene: SceneState;
  seed: number;
  activeMs: number;
  checkpoint: ChapterCheckpoint;
  tutorialFlags: {
    climbDone: boolean;
  };
  revision: number;
  updatedAt: string;
}

```
 
### catalog/chapters.ts

```typescript file:catalog/chapters.ts
import type { ChapterDefinition } from '../contracts/adventure.types.ts';

export const CHAPTER_CATALOG: Record<ChapterDefinition['id'], ChapterDefinition> = {
  ch1_dojo: {
    id: 'ch1_dojo',
    order: 1,
    name: 'Sân Võ Đường',
    subtitle: 'Chương 1 • Khởi đầu bước nhảy Tolo',
    version: 1,
    worldWidth: 360,
    groundY: 0,
    summitY: -1240,
    gateX: 180,
    gateY: -1240,
    theme: {
      skyTop: '#162838',
      skyBottom: '#264459',
      accent: '#f6c368',
      platformColor: '#8d6e4c',
    },
    platforms: [
      { id: 'ch1_p0', x: 0, y: 0, width: 360, height: 24, kind: 'floor', coinReward: 0 },
      { id: 'ch1_p1', x: 185, y: -115, width: 135, height: 18, kind: 'one_way', coinReward: 5 },
      { id: 'ch1_p2', x: 35, y: -240, width: 135, height: 18, kind: 'one_way', coinReward: 5 },
      { id: 'ch1_r1', x: 290, y: -310, width: 60, height: 18, kind: 'one_way', coinReward: 20, route: 'risky' },
      { id: 'ch1_p3', x: 180, y: -375, width: 130, height: 18, kind: 'one_way', coinReward: 8 },
      { id: 'ch1_p4', x: 40, y: -515, width: 125, height: 18, kind: 'one_way', coinReward: 8 },
      { id: 'ch1_p5', x: 190, y: -660, width: 125, height: 18, kind: 'one_way', coinReward: 10 },
      { id: 'ch1_p6', x: 45, y: -805, width: 120, height: 18, kind: 'one_way', coinReward: 10 },
      { id: 'ch1_p7', x: 185, y: -955, width: 120, height: 18, kind: 'one_way', coinReward: 12 },
      { id: 'ch1_p8', x: 45, y: -1100, width: 125, height: 18, kind: 'one_way', coinReward: 12 },
      { id: 'ch1_p9', x: 80, y: -1240, width: 200, height: 22, kind: 'checkpoint', coinReward: 20 },
    ],
    victoryCoins: 60,
    victoryExp: 120,
  },

  ch2_bamboo: {
    id: 'ch2_bamboo',
    order: 2,
    name: 'Rừng Tre',
    subtitle: 'Chương 2 • Thử thách thân pháp giữa rừng trúc',
    version: 1,
    worldWidth: 360,
    groundY: 0,
    summitY: -1720,
    gateX: 180,
    gateY: -1720,
    theme: {
      skyTop: '#0f2620',
      skyBottom: '#1f4a3c',
      accent: '#7ce3a1',
      platformColor: '#4c7a57',
    },
    platforms: [
      { id: 'ch2_p0', x: 0, y: 0, width: 360, height: 24, kind: 'floor', coinReward: 0 },
      { id: 'ch2_p1', x: 30, y: -120, width: 125, height: 18, kind: 'one_way', coinReward: 6 },
      { id: 'ch2_p2', x: 200, y: -255, width: 120, height: 18, kind: 'one_way', coinReward: 6 },
      { id: 'ch2_p3', x: 40, y: -400, width: 115, height: 18, kind: 'moving', coinReward: 8, motion: { amp: 26, periodMs: 4200 } },
      { id: 'ch2_r1', x: 300, y: -480, width: 50, height: 18, kind: 'one_way', coinReward: 24, route: 'risky' },
      { id: 'ch2_p4', x: 195, y: -555, width: 115, height: 18, kind: 'one_way', coinReward: 8 },
      { id: 'ch2_p5', x: 35, y: -715, width: 110, height: 18, kind: 'ice', coinReward: 10 },
      { id: 'ch2_p6', x: 205, y: -875, width: 110, height: 18, kind: 'crumble', coinReward: 10 },
      { id: 'ch2_p7', x: 50, y: -1045, width: 105, height: 18, kind: 'one_way', coinReward: 12 },
      { id: 'ch2_r2', x: 160, y: -1130, width: 50, height: 18, kind: 'one_way', coinReward: 30, route: 'risky' },
      { id: 'ch2_p8', x: 195, y: -1210, width: 105, height: 18, kind: 'moving', coinReward: 12, motion: { amp: 24, periodMs: 3800, phase: 1.5 } },
      { id: 'ch2_p9', x: 40, y: -1385, width: 110, height: 18, kind: 'ice', coinReward: 14 },
      { id: 'ch2_p10', x: 195, y: -1555, width: 110, height: 18, kind: 'one_way', coinReward: 14 },
      { id: 'ch2_p11', x: 85, y: -1720, width: 190, height: 22, kind: 'checkpoint', coinReward: 25 },
    ],
    hazards: [
      { id: 'ch2_wind1', type: 'wind', y: -700, height: 140, force: -80 },
      { id: 'ch2_rock1', type: 'falling_rock', x: 175, topY: -1200, groundY: -1050, size: 26, periodMs: 4200 },
    ],
    zones: [{ id: 'ch2_fog', type: 'fog', y: -1000, height: 380 }],
    victoryCoins: 85,
    victoryExp: 170,
  },

  ch3_cliff: {
    id: 'ch3_cliff',
    order: 3,
    name: 'Vách Núi',
    subtitle: 'Chương 3 • Đỉnh Thạch Vương hiểm trở',
    version: 1,
    worldWidth: 360,
    groundY: 0,
    summitY: -2260,
    gateX: 180,
    gateY: -2260,
    theme: {
      skyTop: '#1d1629',
      skyBottom: '#392a4d',
      accent: '#ff9d76',
      platformColor: '#6c5c7c',
    },
    platforms: [
      { id: 'ch3_p0', x: 0, y: 0, width: 360, height: 24, kind: 'floor', coinReward: 0 },
      { id: 'ch3_p1', x: 195, y: -130, width: 115, height: 18, kind: 'one_way', coinReward: 8 },
      { id: 'ch3_p2', x: 35, y: -275, width: 110, height: 18, kind: 'moving', coinReward: 8, motion: { amp: 24, periodMs: 4000 } },
      { id: 'ch3_p3', x: 200, y: -435, width: 105, height: 18, kind: 'ice', coinReward: 10 },
      { id: 'ch3_p4', x: 40, y: -600, width: 105, height: 18, kind: 'crumble', coinReward: 10 },
      { id: 'ch3_r1', x: 300, y: -690, width: 50, height: 18, kind: 'one_way', coinReward: 26, route: 'risky' },
      { id: 'ch3_p5', x: 205, y: -775, width: 100, height: 18, kind: 'one_way', coinReward: 12 },
      { id: 'ch3_p6', x: 45, y: -955, width: 100, height: 18, kind: 'bounce', coinReward: 12 },
      { id: 'ch3_p7', x: 205, y: -1140, width: 95, height: 18, kind: 'ice', coinReward: 14 },
      { id: 'ch3_p8', x: 45, y: -1325, width: 95, height: 18, kind: 'moving', coinReward: 14, motion: { amp: 22, periodMs: 3600, phase: 3 } },
      { id: 'ch3_p9', x: 200, y: -1515, width: 95, height: 18, kind: 'one_way', coinReward: 16 },
      { id: 'ch3_r2', x: 150, y: -1610, width: 50, height: 18, kind: 'one_way', coinReward: 36, route: 'risky' },
      { id: 'ch3_p10', x: 50, y: -1705, width: 95, height: 18, kind: 'crumble', coinReward: 16 },
      { id: 'ch3_p11', x: 200, y: -1895, width: 100, height: 18, kind: 'one_way', coinReward: 18 },
      { id: 'ch3_p12', x: 55, y: -2080, width: 105, height: 18, kind: 'one_way', coinReward: 18 },
      { id: 'ch3_p13', x: 90, y: -2260, width: 180, height: 22, kind: 'checkpoint', coinReward: 30 },
    ],
    hazards: [
      { id: 'ch3_spikeL', type: 'wall_spike', x: 0, y: -1010, width: 14, height: 130 },
      { id: 'ch3_spikeR', type: 'wall_spike', x: 346, y: -1200, width: 14, height: 110 },
      { id: 'ch3_wind1', type: 'wind', y: -1500, height: 150, force: 110 },
      { id: 'ch3_rock1', type: 'falling_rock', x: 170, topY: -1900, groundY: -1760, size: 26, periodMs: 3800, phaseMs: 900 },
    ],
    zones: [
      { id: 'ch3_fog', type: 'fog', y: -700, height: 260 },
      { id: 'ch3_dark', type: 'dark', y: -2100, height: 500 },
    ],
    victoryCoins: 120,
    victoryExp: 240,
  },

  ch4_glacier: {
    id: 'ch4_glacier',
    order: 4,
    name: 'Đỉnh Băng Giá',
    subtitle: 'Chương 4 • Băng trơn, gió rét và vách gai băng',
    version: 1,
    worldWidth: 360,
    groundY: 0,
    summitY: -3480,
    gateX: 180,
    gateY: -3480,
    theme: {
      skyTop: '#0b1c2c',
      skyBottom: '#1a3a52',
      accent: '#67e8f9',
      platformColor: '#3b6d8c',
    },
    platforms: [
      { id: 'ch4_p0', x: 0, y: 0, width: 360, height: 24, kind: 'floor', coinReward: 0 },
      { id: 'ch4_p1', x: 40, y: -135, width: 110, height: 18, kind: 'one_way', coinReward: 10 },
      { id: 'ch4_p2', x: 205, y: -280, width: 105, height: 18, kind: 'ice', coinReward: 10 },
      { id: 'ch4_p3', x: 45, y: -440, width: 100, height: 18, kind: 'moving', coinReward: 12, motion: { amp: 28, periodMs: 3600 } },
      { id: 'ch4_p4', x: 205, y: -605, width: 95, height: 18, kind: 'ice', coinReward: 12 },
      { id: 'ch4_r1', x: 300, y: -700, width: 50, height: 18, kind: 'one_way', coinReward: 38, route: 'risky' },
      { id: 'ch4_p5', x: 45, y: -780, width: 95, height: 18, kind: 'crumble', coinReward: 14 },
      { id: 'ch4_p6', x: 200, y: -955, width: 95, height: 18, kind: 'bounce', coinReward: 14 },
      { id: 'ch4_p7', x: 50, y: -1150, width: 95, height: 18, kind: 'ice', coinReward: 14 },
      { id: 'ch4_p8', x: 205, y: -1330, width: 90, height: 18, kind: 'moving', coinReward: 16, motion: { amp: 26, periodMs: 3300, phase: 1.2 } },
      { id: 'ch4_p9', x: 50, y: -1515, width: 90, height: 18, kind: 'crumble', coinReward: 16 },
      { id: 'ch4_r2', x: 155, y: -1610, width: 48, height: 18, kind: 'ice', coinReward: 42, route: 'risky' },
      { id: 'ch4_p10', x: 205, y: -1700, width: 90, height: 18, kind: 'one_way', coinReward: 16 },
      { id: 'ch4_p11', x: 50, y: -1885, width: 90, height: 18, kind: 'ice', coinReward: 18 },
      { id: 'ch4_p12', x: 205, y: -2075, width: 90, height: 18, kind: 'moving', coinReward: 18, motion: { amp: 28, periodMs: 3100, phase: 2.4 } },
      { id: 'ch4_p13', x: 45, y: -2265, width: 90, height: 18, kind: 'bounce', coinReward: 18 },
      { id: 'ch4_p14', x: 205, y: -2465, width: 88, height: 18, kind: 'crumble', coinReward: 20 },
      { id: 'ch4_p15', x: 55, y: -2660, width: 88, height: 18, kind: 'ice', coinReward: 20 },
      { id: 'ch4_r3', x: 280, y: -2755, width: 48, height: 18, kind: 'one_way', coinReward: 48, route: 'risky' },
      { id: 'ch4_p16', x: 205, y: -2855, width: 90, height: 18, kind: 'moving', coinReward: 20, motion: { amp: 26, periodMs: 3000 } },
      { id: 'ch4_p17', x: 55, y: -3055, width: 90, height: 18, kind: 'ice', coinReward: 22 },
      { id: 'ch4_p18', x: 200, y: -3260, width: 92, height: 18, kind: 'one_way', coinReward: 22 },
      { id: 'ch4_p19', x: 90, y: -3480, width: 180, height: 22, kind: 'checkpoint', coinReward: 40 },
    ],
    hazards: [
      { id: 'ch4_wind1', type: 'wind', y: -1120, height: 220, force: -120 },
      { id: 'ch4_spikeL', type: 'wall_spike', x: 0, y: -1480, width: 14, height: 140 },
      { id: 'ch4_rock1', type: 'falling_rock', x: 175, topY: -1880, groundY: -1700, size: 26, periodMs: 3400 },
      { id: 'ch4_wind2', type: 'wind', y: -2640, height: 220, force: 130 },
      { id: 'ch4_spikeR', type: 'wall_spike', x: 346, y: -2920, width: 14, height: 140 },
      { id: 'ch4_rock2', type: 'falling_rock', x: 175, topY: -3240, groundY: -3060, size: 28, periodMs: 3200, phaseMs: 800 },
    ],
    zones: [
      { id: 'ch4_fog1', type: 'fog', y: -1580, height: 420 },
      { id: 'ch4_fog2', type: 'fog', y: -3100, height: 360 },
    ],
    victoryCoins: 170,
    victoryExp: 340,
  },

  ch5_tempest: {
    id: 'ch5_tempest',
    order: 5,
    name: 'Tháp Bão Tố',
    subtitle: 'Chương 5 • Gió xoáy, đá rơi và trần đá cản lối',
    version: 1,
    worldWidth: 360,
    groundY: 0,
    summitY: -4560,
    gateX: 180,
    gateY: -4560,
    theme: {
      skyTop: '#111629',
      skyBottom: '#232c4f',
      accent: '#facc15',
      platformColor: '#4b557a',
    },
    platforms: [
      { id: 'ch5_p0', x: 0, y: 0, width: 360, height: 24, kind: 'floor', coinReward: 0 },
      { id: 'ch5_p1', x: 195, y: -140, width: 105, height: 18, kind: 'one_way', coinReward: 12 },
      { id: 'ch5_p2', x: 40, y: -295, width: 100, height: 18, kind: 'moving', coinReward: 12, motion: { amp: 28, periodMs: 3400 } },
      { id: 'ch5_p3', x: 205, y: -460, width: 95, height: 18, kind: 'crumble', coinReward: 14 },
      { id: 'ch5_p4', x: 45, y: -635, width: 95, height: 18, kind: 'ice', coinReward: 14 },
      { id: 'ch5_p5', x: 205, y: -815, width: 90, height: 18, kind: 'one_way', coinReward: 14 },
      { id: 'ch5_r1', x: 15, y: -910, width: 48, height: 18, kind: 'one_way', coinReward: 46, route: 'risky' },
      { id: 'ch5_p6', x: 50, y: -1005, width: 90, height: 18, kind: 'bounce', coinReward: 16 },
      { id: 'ch5_p7', x: 205, y: -1205, width: 90, height: 18, kind: 'moving', coinReward: 16, motion: { amp: 30, periodMs: 3100, phase: 1.0 } },
      { id: 'ch5_p8', x: 45, y: -1395, width: 88, height: 18, kind: 'crumble', coinReward: 18 },
      { id: 'ch5_p9', x: 205, y: -1585, width: 88, height: 18, kind: 'ice', coinReward: 18 },
      { id: 'ch5_p10', x: 50, y: -1780, width: 88, height: 18, kind: 'one_way', coinReward: 18 },
      { id: 'ch5_p11', x: 200, y: -1975, width: 88, height: 18, kind: 'moving', coinReward: 20, motion: { amp: 30, periodMs: 2950, phase: 2.2 } },
      { id: 'ch5_r2', x: 298, y: -2075, width: 46, height: 18, kind: 'ice', coinReward: 52, route: 'risky' },
      { id: 'ch5_p12', x: 45, y: -2170, width: 86, height: 18, kind: 'crumble', coinReward: 20 },
      { id: 'ch5_p13', x: 205, y: -2370, width: 86, height: 18, kind: 'bounce', coinReward: 20 },
      { id: 'ch5_p14', x: 50, y: -2575, width: 86, height: 18, kind: 'ice', coinReward: 22 },
      { id: 'ch5_p15', x: 205, y: -2775, width: 86, height: 18, kind: 'crumble', coinReward: 22 },
      { id: 'ch5_p16', x: 45, y: -2975, width: 86, height: 18, kind: 'moving', coinReward: 22, motion: { amp: 32, periodMs: 2850 } },
      { id: 'ch5_p17', x: 205, y: -3175, width: 84, height: 18, kind: 'one_way', coinReward: 24 },
      { id: 'ch5_r3', x: 150, y: -3275, width: 46, height: 18, kind: 'one_way', coinReward: 58, route: 'risky' },
      { id: 'ch5_p18', x: 50, y: -3375, width: 84, height: 18, kind: 'ice', coinReward: 24 },
      { id: 'ch5_p19', x: 205, y: -3575, width: 84, height: 18, kind: 'crumble', coinReward: 24 },
      { id: 'ch5_p20', x: 50, y: -3775, width: 84, height: 18, kind: 'bounce', coinReward: 26 },
      { id: 'ch5_p21', x: 205, y: -3980, width: 84, height: 18, kind: 'moving', coinReward: 26, motion: { amp: 30, periodMs: 2800, phase: 1.5 } },
      { id: 'ch5_p22', x: 50, y: -4180, width: 86, height: 18, kind: 'ice', coinReward: 28 },
      { id: 'ch5_p23', x: 200, y: -4375, width: 90, height: 18, kind: 'one_way', coinReward: 28 },
      { id: 'ch5_p24', x: 90, y: -4560, width: 180, height: 22, kind: 'checkpoint', coinReward: 50 },
    ],
    hazards: [
      { id: 'ch5_wind1', type: 'wind', y: -1150, height: 240, force: 140 },
      { id: 'ch5_spikeL1', type: 'wall_spike', x: 0, y: -1450, width: 14, height: 150 },
      { id: 'ch5_rock1', type: 'falling_rock', x: 175, topY: -1950, groundY: -1770, size: 28, periodMs: 3100 },
      { id: 'ch5_wind2', type: 'wind', y: -2540, height: 240, force: -145 },
      { id: 'ch5_spikeR1', type: 'wall_spike', x: 346, y: -2820, width: 14, height: 150 },
      { id: 'ch5_rock2', type: 'falling_rock', x: 175, topY: -3560, groundY: -3360, size: 28, periodMs: 2900, phaseMs: 700 },
      { id: 'ch5_spikeL2', type: 'wall_spike', x: 0, y: -4050, width: 14, height: 150 },
      { id: 'ch5_wind3', type: 'wind', y: -4200, height: 220, force: 145 },
    ],
    zones: [
      { id: 'ch5_fog1', type: 'fog', y: -1850, height: 380 },
      { id: 'ch5_dark1', type: 'dark', y: -3900, height: 520 },
    ],
    victoryCoins: 230,
    victoryExp: 460,
  },

  ch6_dragon_peak: {
    id: 'ch6_dragon_peak',
    order: 6,
    name: 'Đỉnh Long Vương',
    subtitle: 'Chương 6 • Trường thành thử thách — chậm đầu, khốc liệt về sau',
    version: 1,
    worldWidth: 360,
    groundY: 0,
    summitY: -5920,
    gateX: 180,
    gateY: -5920,
    theme: {
      skyTop: '#1b0d14',
      skyBottom: '#3b1520',
      accent: '#fb7185',
      platformColor: '#6d3540',
    },
    platforms: [
      { id: 'ch6_p0', x: 0, y: 0, width: 360, height: 24, kind: 'floor', coinReward: 0 },
      // Giai đoạn 1: Khởi động chắc nhịp (0 -> -1300)
      { id: 'ch6_p1', x: 40, y: -140, width: 108, height: 18, kind: 'one_way', coinReward: 14 },
      { id: 'ch6_p2', x: 205, y: -290, width: 104, height: 18, kind: 'one_way', coinReward: 14 },
      { id: 'ch6_p3', x: 45, y: -450, width: 100, height: 18, kind: 'ice', coinReward: 16 },
      { id: 'ch6_p4', x: 205, y: -620, width: 98, height: 18, kind: 'moving', coinReward: 16, motion: { amp: 26, periodMs: 3600 } },
      { id: 'ch6_p5', x: 45, y: -795, width: 96, height: 18, kind: 'crumble', coinReward: 18 },
      { id: 'ch6_p6', x: 205, y: -975, width: 94, height: 18, kind: 'one_way', coinReward: 18 },
      { id: 'ch6_r1', x: 300, y: -1070, width: 46, height: 18, kind: 'one_way', coinReward: 60, route: 'risky' },
      { id: 'ch6_p7', x: 50, y: -1165, width: 92, height: 18, kind: 'bounce', coinReward: 18 },
      // Giai đoạn 2: Tăng tốc & bẫy hỗn hợp (-1300 -> -3400)
      { id: 'ch6_p8', x: 205, y: -1370, width: 90, height: 18, kind: 'ice', coinReward: 20 },
      { id: 'ch6_p9', x: 45, y: -1570, width: 88, height: 18, kind: 'moving', coinReward: 20, motion: { amp: 32, periodMs: 3100, phase: 1.0 } },
      { id: 'ch6_p10', x: 205, y: -1770, width: 86, height: 18, kind: 'crumble', coinReward: 22 },
      { id: 'ch6_p11', x: 45, y: -1975, width: 86, height: 18, kind: 'ice', coinReward: 22 },
      { id: 'ch6_p12', x: 205, y: -2180, width: 86, height: 18, kind: 'moving', coinReward: 22, motion: { amp: 34, periodMs: 2900, phase: 2.1 } },
      { id: 'ch6_r2', x: 15, y: -2280, width: 46, height: 18, kind: 'crumble', coinReward: 66, route: 'risky' },
      { id: 'ch6_p13', x: 45, y: -2385, width: 84, height: 18, kind: 'bounce', coinReward: 24 },
      { id: 'ch6_p14', x: 205, y: -2595, width: 84, height: 18, kind: 'crumble', coinReward: 24 },
      { id: 'ch6_p15', x: 45, y: -2805, width: 84, height: 18, kind: 'ice', coinReward: 24 },
      { id: 'ch6_p16', x: 205, y: -3015, width: 82, height: 18, kind: 'moving', coinReward: 26, motion: { amp: 34, periodMs: 2800 } },
      { id: 'ch6_p17', x: 50, y: -3225, width: 82, height: 18, kind: 'crumble', coinReward: 26 },
      // Giai đoạn 3: Khốc liệt lên đỉnh (-3400 -> -5920)
      { id: 'ch6_p18', x: 205, y: -3435, width: 80, height: 18, kind: 'ice', coinReward: 28 },
      { id: 'ch6_r3', x: 152, y: -3540, width: 44, height: 18, kind: 'one_way', coinReward: 74, route: 'risky' },
      { id: 'ch6_p19', x: 45, y: -3645, width: 80, height: 18, kind: 'moving', coinReward: 28, motion: { amp: 35, periodMs: 2650, phase: 1.4 } },
      { id: 'ch6_p20', x: 205, y: -3855, width: 80, height: 18, kind: 'bounce', coinReward: 28 },
      { id: 'ch6_p21', x: 45, y: -4070, width: 78, height: 18, kind: 'crumble', coinReward: 30 },
      { id: 'ch6_p22', x: 205, y: -4285, width: 78, height: 18, kind: 'ice', coinReward: 30 },
      { id: 'ch6_p23', x: 45, y: -4500, width: 78, height: 18, kind: 'moving', coinReward: 30, motion: { amp: 36, periodMs: 2550, phase: 2.6 } },
      { id: 'ch6_p24', x: 205, y: -4715, width: 78, height: 18, kind: 'crumble', coinReward: 32 },
      { id: 'ch6_r4', x: 300, y: -4820, width: 44, height: 18, kind: 'ice', coinReward: 82, route: 'risky' },
      { id: 'ch6_p25', x: 45, y: -4925, width: 78, height: 18, kind: 'ice', coinReward: 32 },
      { id: 'ch6_p26', x: 205, y: -5140, width: 78, height: 18, kind: 'bounce', coinReward: 32 },
      { id: 'ch6_p27', x: 50, y: -5355, width: 80, height: 18, kind: 'crumble', coinReward: 34 },
      { id: 'ch6_p28', x: 205, y: -5565, width: 82, height: 18, kind: 'moving', coinReward: 34, motion: { amp: 32, periodMs: 2600 } },
      { id: 'ch6_p29', x: 60, y: -5750, width: 88, height: 18, kind: 'one_way', coinReward: 36 },
      { id: 'ch6_p30', x: 90, y: -5920, width: 180, height: 22, kind: 'checkpoint', coinReward: 70 },
    ],
    hazards: [
      { id: 'ch6_wind1', type: 'wind', y: -1550, height: 240, force: -135 },
      { id: 'ch6_spikeL1', type: 'wall_spike', x: 0, y: -1950, width: 14, height: 150 },
      { id: 'ch6_rock1', type: 'falling_rock', x: 175, topY: -2360, groundY: -2160, size: 28, periodMs: 2900 },
      { id: 'ch6_wind2', type: 'wind', y: -2980, height: 240, force: 145 },
      { id: 'ch6_spikeR1', type: 'wall_spike', x: 346, y: -3350, width: 14, height: 160 },
      { id: 'ch6_rock2', type: 'falling_rock', x: 175, topY: -3840, groundY: -3630, size: 28, periodMs: 2700, phaseMs: 500 },
      { id: 'ch6_wind3', type: 'wind', y: -4480, height: 260, force: -155 },
      { id: 'ch6_spikeL2', type: 'wall_spike', x: 0, y: -4750, width: 14, height: 160 },
      { id: 'ch6_spikeR2', type: 'wall_spike', x: 346, y: -5180, width: 14, height: 160 },
      { id: 'ch6_rock3', type: 'falling_rock', x: 175, topY: -5540, groundY: -5330, size: 30, periodMs: 2500, phaseMs: 900 },
    ],
    zones: [
      { id: 'ch6_fog1', type: 'fog', y: -2750, height: 420 },
      { id: 'ch6_dark1', type: 'dark', y: -4600, height: 560 },
      { id: 'ch6_fog2', type: 'fog', y: -5650, height: 420 },
    ],
    victoryCoins: 320,
    victoryExp: 650,
  },
};

export const CHAPTER_LIST: readonly ChapterDefinition[] = [
  CHAPTER_CATALOG.ch1_dojo,
  CHAPTER_CATALOG.ch2_bamboo,
  CHAPTER_CATALOG.ch3_cliff,
  CHAPTER_CATALOG.ch4_glacier,
  CHAPTER_CATALOG.ch5_tempest,
  CHAPTER_CATALOG.ch6_dragon_peak,
] as const;

export function getChapterDefinition(chapterId: string): ChapterDefinition {
  if (chapterId in CHAPTER_CATALOG) {
    return CHAPTER_CATALOG[chapterId as ChapterDefinition['id']];
  }
  return CHAPTER_CATALOG.ch1_dojo;
}

export function getNextChapterId(
  chapterId: ChapterDefinition['id']
): ChapterDefinition['id'] | null {
  const idx = CHAPTER_LIST.findIndex((c) => c.id === chapterId);
  if (idx < 0 || idx + 1 >= CHAPTER_LIST.length) return null;
  return CHAPTER_LIST[idx + 1].id;
}

```
 
### catalog/climb-modes.ts

```typescript file:catalog/climb-modes.ts
/**
 * Data-driven definitions for the two tower-climb modes.
 * World space: Y+ points down, ground floor is y = 0, higher ground is negative.
 */

export type ClimbMode = 'ASCENSION' | 'RUSH';

export interface SpeedCurvePoint {
  /** Climbed height in px (best height reached). */
  heightPx: number;
  /** Multiplier applied to `timeRisePxPerSec`. */
  mult: number;
}

export interface ClimbModeSpec {
  id: ClimbMode;
  name: string;
  tagline: string;
  description: string;
  /** Difficulty ratings (1..10) shown in the lobby. */
  ratings: { pressure: number; reflex: number; planning: number };
  /** World Y of the spike surface when the run starts (below the floor). */
  startSpikeY: number;
  /**
   * Progress rule: the spike surface is never lower than
   * `-bestHeightPx + progressGapPx`. `null` disables the rule.
   */
  progressGapPx: number | null;
  /** Time rule: base rise speed. 0 disables the rule. */
  timeRisePxPerSec: number;
  /** Piecewise-linear multiplier over best height (rest sections dip below 1). */
  speedCurve: readonly SpeedCurvePoint[];
  /** Distance below the spike surface at which the warning chip appears. */
  warnGapPx: number;
}

export const CLIMB_MODES: Record<ClimbMode, ClimbModeSpec> = {
  ASCENSION: {
    id: 'ASCENSION',
    name: 'Chinh phục',
    tagline: 'Chính xác · tính toán',
    description: 'Thanh gai chỉ dâng theo độ cao bạn đạt được. Đứng nghỉ thoải mái, nhưng rơi quá xa là chạm gai.',
    ratings: { pressure: 6, reflex: 7, planning: 10 },
    startSpikeY: 64,
    progressGapPx: null,
    timeRisePxPerSec: 0,
    speedCurve: [{ heightPx: 0, mult: 1 }],
    warnGapPx: 150,
  },
  RUSH: {
    id: 'RUSH',
    name: 'Truy đuổi',
    tagline: 'Nhanh · căng thẳng',
    description: 'Thanh gai liên tục dâng lên, không cho phép đứng chờ. Leo nhanh để không bị bắt kịp.',
    ratings: { pressure: 9, reflex: 10, planning: 7 },
    startSpikeY: 168,
    progressGapPx: null,
    timeRisePxPerSec: 38,
    speedCurve: [
      { heightPx: 0, mult: 0.75 },
      { heightPx: 300, mult: 1.05 },
      { heightPx: 600, mult: 1.4 },
      { heightPx: 1000, mult: 1.9 },
      { heightPx: 1400, mult: 2.35 },
      { heightPx: 1800, mult: 2.8 },
    ],
    warnGapPx: 160,
  },
};

export const CLIMB_MODE_LIST: readonly ClimbModeSpec[] = [CLIMB_MODES.ASCENSION, CLIMB_MODES.RUSH];

export function getClimbModeSpec(mode: ClimbMode): ClimbModeSpec {
  return CLIMB_MODES[mode];
}

export function isClimbMode(value: unknown): value is ClimbMode {
  return value === 'ASCENSION' || value === 'RUSH';
}

export function sampleSpeedMult(curve: readonly SpeedCurvePoint[], heightPx: number): number {
  if (curve.length === 0) return 1;
  if (heightPx <= curve[0].heightPx) return curve[0].mult;
  for (let i = 1; i < curve.length; i += 1) {
    const a = curve[i - 1];
    const b = curve[i];
    if (heightPx <= b.heightPx) {
      const t = (heightPx - a.heightPx) / Math.max(1, b.heightPx - a.heightPx);
      return a.mult + (b.mult - a.mult) * t;
    }
  }
  return curve[curve.length - 1].mult;
}

/** Height shown in metres (10 world px = 1 m). */
export function pxToMeters(px: number): number {
  return Math.round(px / 10);
}

```
 
### catalog/climb-modifiers.ts

```typescript file:catalog/climb-modifiers.ts
/**
 * Optional challenge modifiers. They only make a climb harder in exchange for a
 * small coin bonus (cosmetic currency). No modifier changes character stats.
 */
export type ClimbModifierId = 'FAST_SPIKES' | 'SLIPPERY' | 'FRAGILE';

export interface ClimbModifierSpec {
  id: ClimbModifierId;
  name: string;
  description: string;
  /** Added to the coin multiplier (1 + sum of all active bonuses). */
  coinBonus: number;
}

export const CLIMB_MODIFIERS: Record<ClimbModifierId, ClimbModifierSpec> = {
  FAST_SPIKES: {
    id: 'FAST_SPIKES',
    name: 'Gai nhanh',
    description: 'Gai dâng nhanh hơn 40%.',
    coinBonus: 0.3,
  },
  SLIPPERY: {
    id: 'SLIPPERY',
    name: 'Sàn trơn',
    description: 'Mọi bệ đều trơn như băng.',
    coinBonus: 0.25,
  },
  FRAGILE: {
    id: 'FRAGILE',
    name: 'Bệ mong manh',
    description: 'Bệ thường sẽ vỡ nếu đứng lâu.',
    coinBonus: 0.35,
  },
};

export const CLIMB_MODIFIER_LIST: readonly ClimbModifierSpec[] = Object.values(CLIMB_MODIFIERS);

export function isClimbModifierId(v: unknown): v is ClimbModifierId {
  return typeof v === 'string' && v in CLIMB_MODIFIERS;
}

/** Drops unknown/duplicate ids (e.g. stale local storage) and keeps catalog order. */
export function sanitizeModifiers(input: unknown): ClimbModifierId[] {
  if (!Array.isArray(input)) return [];
  const set = new Set(input.filter(isClimbModifierId));
  return CLIMB_MODIFIER_LIST.map((m) => m.id).filter((id) => set.has(id));
}

export interface ModifierEffects {
  riseSpeedMult: number;
  coinMult: number;
}

export function modifierEffects(ids: readonly ClimbModifierId[]): ModifierEffects {
  const active = sanitizeModifiers(ids);
  return {
    riseSpeedMult: active.includes('FAST_SPIKES') ? 1.4 : 1,
    coinMult: 1 + active.reduce((s, id) => s + CLIMB_MODIFIERS[id].coinBonus, 0),
  };
}

```
 
### catalog/tower-regions.ts

```typescript file:catalog/tower-regions.ts
/**
 * The tower is split into 5 named regions by climb progress (0..1) so every chapter
 * shares the same pacing language regardless of its absolute height.
 */
export interface TowerRegion {
  index: number;
  id: 'dojo_yard' | 'bamboo' | 'cliff' | 'mist' | 'summit';
  name: string;
  /** Inclusive lower bound of progress for this region. */
  from: number;
}

export const TOWER_REGIONS: readonly TowerRegion[] = [
  { index: 0, id: 'dojo_yard', name: 'Sân Tập', from: 0 },
  { index: 1, id: 'bamboo', name: 'Rừng Tre', from: 0.2 },
  { index: 2, id: 'cliff', name: 'Vách Đá', from: 0.4 },
  { index: 3, id: 'mist', name: 'Mây Mù', from: 0.6 },
  { index: 4, id: 'summit', name: 'Đỉnh Tháp', from: 0.8 },
];

export function regionAtProgress(progress: number): TowerRegion {
  const p = Math.max(0, Math.min(1, Number.isFinite(progress) ? progress : 0));
  let found = TOWER_REGIONS[0];
  for (const r of TOWER_REGIONS) if (p >= r.from) found = r;
  return found;
}

```
 
### climbing/modifiers.ts

```typescript file:climbing/modifiers.ts
import { sanitizeModifiers, type ClimbModifierId } from '../catalog/climb-modifiers';
import type { ClimbLevelDef } from './physics';

/**
 * Returns a level whose platforms reflect the platform-related modifiers.
 * Special platforms (moving, bounce, gate) and the floor keep their own behaviour.
 */
export function applyLevelModifiers(level: ClimbLevelDef, ids: readonly ClimbModifierId[]): ClimbLevelDef {
  const active = sanitizeModifiers(ids);
  if (!active.includes('SLIPPERY') && !active.includes('FRAGILE')) return level;
  return {
    ...level,
    platforms: level.platforms.map((p) => {
      if (p.isGatePlatform || p.y >= level.floorY) return p;
      if (p.type === 'moving' || p.type === 'bounce') return p;
      if (p.type) return p;
      // FRAGILE wins when both are active (a crumbling platform cannot also be ice)
      if (active.includes('FRAGILE')) return { ...p, type: 'crumble' as const };
      return { ...p, type: 'ice' as const };
    }),
  };
}

```
 
### climbing/physics.ts

```typescript file:climbing/physics.ts
import { HAZARD_CONFIG, stepHazards } from './hazards.ts';
import { ENV_CONFIG } from './environment.ts';
import type { ChapterDefinition, EnvZoneDef, HazardDef } from '../contracts/adventure.types';
import type { ClimbMode } from '../catalog/climb-modes';
import { createCameraStrategy, type CameraStrategy } from './camera-strategy';
import { createRiseState, stepRise, type RiseState } from './hazard-rise';

/**
 * Pure headless 120Hz Climbing Physics, Swept AABB Collision,
 * Animation FSM, and Y-only Camera for TaekLink .
 *
 * No DOM / Canvas dependencies so it can run deterministically in
 * browser RAF, Vitest unit tests, and map-validator reachability solver.
 */

export const JUMP_CONFIG = {
  worldWidth: 360,
  fixedDt: 1 / 120,
  tapMs: 100,
  maxHoldMs: 950,
  minHeight: 70,
  maxHeight: 300,
  riseGravity: 1200,
  fallGravity: 1500,
  terminalVy: 1350,
  walkSpeed: 112,
  walkAccel: 1200,
  walkDecel: 1800,
} as const;

export const PLAYER_HITBOX = {
  width: 26,
  height: 52,
  halfWidth: 13,
} as const;

export const FALL_THRESHOLDS = {
  panicDistance: 340,
  hardLandDistance: 420,
  hardLandDurationMs: 420,
  recoverDurationMs: 220, // 420 + 220 = 640ms <= 720ms
  softLandDurationMs: 90,
} as const;

export const SIM_LIMITS = {
  maxFrameDt: 0.1, // 100ms cap
  maxTicksPerFrame: 12,
} as const;

export type MoveDir = -1 | 0 | 1;

export type ClimbAnimState =
  | 'IDLE'
  | 'WALK'
  | 'CHARGE'
  | 'ASCEND'
  | 'FALL_NORMAL'
  | 'FALL_PANIC'
  | 'HARD_LAND'
  | 'RECOVER'
  | 'SOFT_LAND';

export interface ClimbPlatform {
  id: string;
  x: number;
  y: number;
  width: number;
  height?: number;
  solid?: boolean;
  coins?: number;
  isGatePlatform?: boolean;
  type?: 'moving' | 'crumble' | 'bounce' | 'ice';
  motion?: { amp: number; periodMs: number; phase?: number };
  /** Runtime flag: crumble platform is about to break (visual shake). */
  crumbling?: boolean;
  /** Optional risky-route platform (bonus coins, harder landing). */
  risky?: boolean;
}

export const PLATFORM_CONFIG = {
  crumbleStandMs: 1100,
  crumbleRespawnMs: 2600,
  bounceHeight: 300,
} as const;

export interface ClimbGate {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface ClimbLevelDef {
  id: string;
  floorY: number;
  spawnX: number;
  spawnY: number;
  platforms: readonly ClimbPlatform[];
  hazards?: readonly HazardDef[];
  zones?: readonly EnvZoneDef[];
  gate: ClimbGate;
}

export interface ClimbInputState {
  left: boolean;
  right: boolean;
  jumpHeld: boolean;
  tiltDir?: MoveDir;
}

export interface ClimbPlayerState {
  /** Horizontal center of feet in world coordinates [13, 347]. */
  x: number;
  /** Vertical bottom of feet in world coordinates (Y+ is down). */
  y: number;
  vx: number;
  vy: number;
  facing: -1 | 1;
  grounded: boolean;
  groundedPlatformId: string | null;
  charging: boolean;
  chargeMs: number;
  /** Y coordinate where the current fall began (local apex or ledge). */
  fallStartY: number;
  fallDistance: number;
  animState: ClimbAnimState;
  animTimerMs: number;
  animFrame: number;
  hardLandTimerMs: number;
  recoverTimerMs: number;
  softLandTimerMs: number;
}

export interface ClimbStepEvents {
  jumped: boolean;
  landed: boolean;
  hardLanded: boolean;
  coinsEarned: number;
  newlyVisitedPlatformIds: string[];
  atSummit: boolean;
  diedOnSpikes: boolean;
  hazardHit: boolean;
}

export interface ClimbWorldState {
  player: ClimbPlayerState;
  cameraY: number;
  cameraStrategy: CameraStrategy;
  viewportHeight: number;
  bestHeightPx: number;
  visitedPlatformIds: Set<string>;
  rise: RiseState;
  /** Elapsed simulation time driving moving platforms. */
  timeMs: number;
  /** Remaining invulnerability after a trap hit. */
  hazardImmuneMs: number;
  /** Coin multiplier from challenge modifiers (>= 1). */
  coinMult: number;
  /** Per-crumble-platform state: time stood on and remaining broken time. */
  crumble: Record<string, { standMs: number; brokenMs: number }>;
  /** Platforms at their current positions (moving offsets applied, broken ones removed). */
  live: readonly ClimbPlatform[];
  lastSafeX: number;
  lastSafeY: number;
  climbRecoverMult: number;
  accumulator: number;
  prevJumpHeld: boolean;
  /** Id of the platform touched by the most recent landing (set even for bounce pads). */
  lastLandedPlatformId: string | null;
}

export function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

/**
 * Smoothstep power curve from tapMs (100ms -> 0) to maxHoldMs (950ms -> 1).
 */
export function jumpPower(holdMs: number): number {
  const q = clamp(
    (holdMs - JUMP_CONFIG.tapMs) / (JUMP_CONFIG.maxHoldMs - JUMP_CONFIG.tapMs),
    0,
    1,
  );
  return q * q * (3 - 2 * q);
}

/**
 * Computes launch velocity & target apex height for a given charge duration and direction.
 */
export function launch(
  holdMs: number,
  dir: MoveDir,
): { power: number; height: number; vx: number; vy: number } {
  const power = jumpPower(holdMs);
  const height =
    JUMP_CONFIG.minHeight +
    (JUMP_CONFIG.maxHeight - JUMP_CONFIG.minHeight) * power;
  return {
    power,
    height,
    vx: dir * (100 + 100 * power),
    vy: -Math.sqrt(2 * JUMP_CONFIG.riseGravity * height),
  };
}

/**
 * KI bar color band per GDD Section 4.1:
 * 0-24% green, 25-49% yellow, 50-74% orange, 75-99% red, 100% max.
 */
export function getChargeBandColor(power: number): {
  band: 'green' | 'yellow' | 'orange' | 'red' | 'max';
  hex: string;
} {
  if (power >= 1) return { band: 'max', hex: '#ff3b5c' };
  if (power >= 0.75) return { band: 'red', hex: '#ef4444' };
  if (power >= 0.5) return { band: 'orange', hex: '#f97316' };
  if (power >= 0.25) return { band: 'yellow', hex: '#eab308' };
  return { band: 'green', hex: '#22c55e' };
}

export function chapterToClimbLevel(chapter: ChapterDefinition): ClimbLevelDef {
  return {
    id: chapter.id,
    floorY: chapter.groundY,
    spawnX: chapter.worldWidth / 2,
    spawnY: chapter.groundY,
    platforms: chapter.platforms.map((p) => ({
      id: p.id,
      x: p.x,
      y: p.y,
      width: p.width,
      height: p.height,
      solid: p.kind === 'solid',
      coins: p.coinReward,
      isGatePlatform: p.kind === 'checkpoint',
      type: p.kind === 'moving' || p.kind === 'crumble' || p.kind === 'bounce' || p.kind === 'ice' ? p.kind : undefined,
      motion: p.motion,
      risky: p.route === 'risky',
    })),
    hazards: chapter.hazards,
    zones: chapter.zones,
    gate: {
      x: chapter.gateX - 28,
      y: chapter.gateY - 64,
      width: 56,
      height: 64,
    },
  };
}

export function resolveMoveDir(input: ClimbInputState): MoveDir {
  if (input.left && !input.right) return -1;
  if (input.right && !input.left) return 1;
  if (input.left && input.right) return 0;
  return input.tiltDir ?? 0;
}

export function createInitialClimbState(
  level: ClimbLevelDef,
  options?: {
    viewportHeight?: number;
    climbRecoverMult?: number;
    visitedPlatformIds?: Iterable<string>;
    mode?: ClimbMode;
    riseSpeedMult?: number;
    coinMult?: number;
    restorePos?: { x: number; y: number } | null;
  },
): ClimbWorldState {
  const viewportHeight = options?.viewportHeight ?? 570;
  const startX = options?.restorePos?.x ?? level.spawnX;
  const startY = options?.restorePos?.y ?? level.spawnY;

  const player: ClimbPlayerState = {
    x: clamp(startX, PLAYER_HITBOX.halfWidth, JUMP_CONFIG.worldWidth - PLAYER_HITBOX.halfWidth),
    y: startY,
    vx: 0,
    vy: 0,
    facing: 1,
    grounded: true,
    groundedPlatformId: findSupportingPlatform(startX, startY, level)?.id ?? '__floor__',
    charging: false,
    chargeMs: 0,
    fallStartY: startY,
    fallDistance: 0,
    animState: 'IDLE',
    animTimerMs: 0,
    animFrame: 0,
    hardLandTimerMs: 0,
    recoverTimerMs: 0,
    softLandTimerMs: 0,
  };

  const visited = new Set<string>(options?.visitedPlatformIds ?? []);
  if (player.groundedPlatformId) {
    visited.add(player.groundedPlatformId);
  }

  const mode: ClimbMode = options?.mode ?? 'ASCENSION';
  const cameraStrategy = createCameraStrategy(mode);
  const initialCameraY = cameraStrategy.initialCameraY(startY, viewportHeight);
  const initialSpikeY = cameraStrategy.initialSpikeY(initialCameraY, viewportHeight);

  return {
    player,
    cameraY: initialCameraY,
    cameraStrategy,
    viewportHeight,
    bestHeightPx: Math.max(0, level.floorY - startY),
    visitedPlatformIds: visited,
    timeMs: 0,
    hazardImmuneMs: 0,
    coinMult: Math.max(1, options?.coinMult ?? 1),
    crumble: {},
    live: level.platforms,
    rise: createRiseState(
      mode,
      initialSpikeY,
      options?.riseSpeedMult ?? 1,
    ),
    lastSafeX: player.x,
    lastSafeY: player.y,
    climbRecoverMult: clamp(options?.climbRecoverMult ?? 1, 0.7, 1),
    accumulator: 0,
    prevJumpHeld: false,
    lastLandedPlatformId: null,
  };
}

/**
 * Updates viewport height and delegates camera/spike alignment to the active CameraStrategy.
 */
export function resizeClimbViewport(
  world: ClimbWorldState,
  newViewportHeight: number,
): void {
  if (newViewportHeight <= 0) return;
  world.viewportHeight = newViewportHeight;
  const adjusted = world.cameraStrategy.onViewportResize(
    world.cameraY,
    world.rise.spikeY,
    newViewportHeight,
  );
  world.cameraY = adjusted.cameraY;
  world.rise.spikeY = adjusted.spikeY;
}

/**
 * Cancels active charge and clears held jump without launching.
 */
export function cancelCharge(world: ClimbWorldState): void {
  world.player.charging = false;
  world.player.chargeMs = 0;
  world.prevJumpHeld = false;
}

function findSupportingPlatform(
  x: number,
  y: number,
  level: ClimbLevelDef,
): ClimbPlatform | null {
  const left = x - PLAYER_HITBOX.halfWidth;
  const right = x + PLAYER_HITBOX.halfWidth;
  const eps = 0.5;
  for (const plat of level.platforms) {
    if (Math.abs(y - plat.y) <= eps && right > plat.x && left < plat.x + plat.width) {
      return plat;
    }
  }
  return null;
}

function overlapsHorizontally(x: number, plat: ClimbPlatform): boolean {
  const left = x - PLAYER_HITBOX.halfWidth;
  const right = x + PLAYER_HITBOX.halfWidth;
  return right > plat.x && left < plat.x + plat.width;
}

function isPlayerAtGate(player: ClimbPlayerState, gate: ClimbGate): boolean {
  if (!player.grounded) return false;
  const pLeft = player.x - PLAYER_HITBOX.halfWidth;
  const pRight = player.x + PLAYER_HITBOX.halfWidth;
  const pTop = player.y - PLAYER_HITBOX.height;
  const pBottom = player.y;
  return (
    pRight > gate.x &&
    pLeft < gate.x + gate.width &&
    pBottom >= gate.y &&
    pTop <= gate.y + gate.height
  );
}

/**
 * Advances the simulation by a single fixed 120Hz tick (dt = 1/120).
 */
/**
 * Advances moving/crumbling platforms and returns a level whose platforms sit at their
 * current positions. Static levels are returned as-is (no allocation).
 */
function updateDynamicPlatforms(
  world: ClimbWorldState,
  level: ClimbLevelDef,
  dtMs: number,
): ClimbLevelDef {
  if (!level.platforms.some((pl) => pl.type)) return level;
  const p = world.player;
  const prevT = world.timeMs - dtMs;

  const offsetAt = (pl: ClimbPlatform, t: number): number =>
    pl.type === 'moving' && pl.motion
      ? pl.motion.amp * Math.sin((t / pl.motion.periodMs) * Math.PI * 2 + (pl.motion.phase ?? 0))
      : 0;

  // Carry the rider with a moving platform
  if (p.grounded && p.groundedPlatformId) {
    const ride = level.platforms.find((pl) => pl.id === p.groundedPlatformId);
    if (ride?.type === 'moving') {
      p.x = clamp(
        p.x + offsetAt(ride, world.timeMs) - offsetAt(ride, prevT),
        PLAYER_HITBOX.halfWidth,
        JUMP_CONFIG.worldWidth - PLAYER_HITBOX.halfWidth,
      );
    }
  }

  const live: ClimbPlatform[] = [];
  for (const pl of level.platforms) {
    if (pl.type === 'crumble') {
      const st = (world.crumble[pl.id] ??= { standMs: 0, brokenMs: 0 });
      if (st.brokenMs > 0) {
        st.brokenMs = Math.max(0, st.brokenMs - dtMs);
        if (st.brokenMs === 0) st.standMs = 0;
        else continue;
      } else if (p.grounded && p.groundedPlatformId === pl.id) {
        st.standMs += dtMs;
        if (st.standMs >= PLATFORM_CONFIG.crumbleStandMs) {
          st.brokenMs = PLATFORM_CONFIG.crumbleRespawnMs;
          continue;
        }
      } else if (st.standMs > 0) {
        st.standMs = Math.max(0, st.standMs - dtMs * 0.5);
      }
      live.push({ ...pl, crumbling: st.standMs > 0 });
    } else if (pl.type === 'moving') {
      live.push({ ...pl, x: pl.x + offsetAt(pl, world.timeMs) });
    } else {
      live.push(pl);
    }
  }
  world.live = live;
  return { ...level, platforms: live };
}

export function stepFixedTick(
  world: ClimbWorldState,
  baseLevel: ClimbLevelDef,
  input: ClimbInputState,
  dt: number = JUMP_CONFIG.fixedDt,
): ClimbStepEvents {
  const p = world.player;
  const dir = resolveMoveDir(input);
  const dtMs = dt * 1000;
  world.timeMs += dtMs;
  world.hazardImmuneMs = Math.max(0, world.hazardImmuneMs - dtMs);
  const level = updateDynamicPlatforms(world, baseLevel, dtMs);

  const events: ClimbStepEvents = {
    jumped: false,
    landed: false,
    hardLanded: false,
    coinsEarned: 0,
    newlyVisitedPlatformIds: [],
    atSummit: false,
    diedOnSpikes: false,
    hazardHit: false,
  };

  // Update facing when grounded and not locked in hard land / recover
  const isLocked = p.hardLandTimerMs > 0 || p.recoverTimerMs > 0;
  if (p.grounded && !isLocked && dir !== 0) {
    p.facing = dir;
  }

  // Handle hard land -> recover timers
  if (p.hardLandTimerMs > 0) {
    p.hardLandTimerMs = Math.max(0, p.hardLandTimerMs - dtMs);
    p.vx = 0;
    if (p.hardLandTimerMs === 0) {
      p.recoverTimerMs = FALL_THRESHOLDS.recoverDurationMs * world.climbRecoverMult;
    }
  } else if (p.recoverTimerMs > 0) {
    p.recoverTimerMs = Math.max(0, p.recoverTimerMs - dtMs);
    p.vx = 0;
  } else if (p.softLandTimerMs > 0) {
    p.softLandTimerMs = Math.max(0, p.softLandTimerMs - dtMs);
  }

  const canControlGround = p.grounded && p.hardLandTimerMs === 0 && p.recoverTimerMs === 0;

  // Charging & Jump Release
  if (canControlGround) {
    if (input.jumpHeld && !p.charging) {
      p.charging = true;
      p.chargeMs = 0;
      p.vx = 0;
    } else if (input.jumpHeld && p.charging) {
      p.chargeMs = Math.min(JUMP_CONFIG.maxHoldMs, p.chargeMs + dtMs);
      p.vx = 0;
    } else if (!input.jumpHeld && p.charging) {
      // Release -> Launch!
      const launched = launch(p.chargeMs, dir);
      p.charging = false;
      p.chargeMs = 0;
      p.grounded = false;
      p.groundedPlatformId = null;
      p.vx = launched.vx;
      p.vy = launched.vy;
      p.fallStartY = p.y;
      p.fallDistance = 0;
      p.softLandTimerMs = 0;
      events.jumped = true;
    } else {
      // Walking / Decelerating on ground (ice keeps momentum)
      const onIce = level.platforms.some((pl) => pl.id === p.groundedPlatformId && pl.type === 'ice');
      const accelMult = onIce ? ENV_CONFIG.iceAccelMult : 1;
      const decelMult = onIce ? ENV_CONFIG.iceDecelMult : 1;
      if (dir !== 0) {
        const targetVx = dir * JUMP_CONFIG.walkSpeed;
        const delta = JUMP_CONFIG.walkAccel * accelMult * dt;
        if (p.vx < targetVx) {
          p.vx = Math.min(targetVx, p.vx + delta);
        } else if (p.vx > targetVx) {
          p.vx = Math.max(targetVx, p.vx - delta);
        }
      } else {
        const decel = JUMP_CONFIG.walkDecel * decelMult * dt;
        if (Math.abs(p.vx) <= decel) {
          p.vx = 0;
        } else {
          p.vx -= Math.sign(p.vx) * decel;
        }
      }
    }
  } else if (!p.grounded) {
    // Airborne: if jump was somehow charging, cancel it
    p.charging = false;
    p.chargeMs = 0;

    // Mid-air horizontal steering & facing flip
    if (dir !== 0) {
      const airAccel = 420;
      const maxAirSpeed = JUMP_CONFIG.walkSpeed * 1.4;
      if (dir === 1 && p.vx < maxAirSpeed) {
        p.vx = Math.min(maxAirSpeed, p.vx + airAccel * dt);
      } else if (dir === -1 && p.vx > -maxAirSpeed) {
        p.vx = Math.max(-maxAirSpeed, p.vx - airAccel * dt);
      }
      p.facing = dir;
    }
  }

  world.prevJumpHeld = input.jumpHeld;

  // Horizontal Movement & Solid Wall Resolution
  const prevX = p.x;
  let nextX = prevX + p.vx * dt;
  const minX = PLAYER_HITBOX.halfWidth;
  const maxX = JUMP_CONFIG.worldWidth - PLAYER_HITBOX.halfWidth;

  if (nextX <= minX) {
    nextX = minX;
    if (p.vx < 0) p.vx = 0;
  } else if (nextX >= maxX) {
    nextX = maxX;
    if (p.vx > 0) p.vx = 0;
  }

  // Solid horizontal obstacle check
  for (const plat of level.platforms) {
    if (!plat.solid) continue;
    const platH = plat.height ?? 16;
    const pTop = p.y - PLAYER_HITBOX.height;
    const pBottom = p.y;
    // Vertical overlap with solid block (ignore if resting on top)
    if (pBottom > plat.y + 0.5 && pTop < plat.y + platH - 0.5) {
      if (prevX + PLAYER_HITBOX.halfWidth <= plat.x + 0.5 && nextX + PLAYER_HITBOX.halfWidth > plat.x) {
        nextX = plat.x - PLAYER_HITBOX.halfWidth;
        p.vx = 0;
      } else if (
        prevX - PLAYER_HITBOX.halfWidth >= plat.x + plat.width - 0.5 &&
        nextX - PLAYER_HITBOX.halfWidth < plat.x + plat.width
      ) {
        nextX = plat.x + plat.width + PLAYER_HITBOX.halfWidth;
        p.vx = 0;
      }
    }
  }
  p.x = nextX;

  // Grounded ledge walk-off check
  if (p.grounded) {
    if (p.groundedPlatformId && p.groundedPlatformId !== '__floor__') {
      const sup = level.platforms.find((pl) => pl.id === p.groundedPlatformId);
      if (!sup || !overlapsHorizontally(p.x, sup)) {
        // Walked off edge -> fall!
        const alt = findSupportingPlatform(p.x, p.y, level);
        if (alt) {
          p.groundedPlatformId = alt.id;
        } else if (Math.abs(p.y - level.floorY) <= 0.5) {
          p.groundedPlatformId = '__floor__';
        } else {
          p.grounded = false;
          p.groundedPlatformId = null;
          p.vy = 0;
          p.fallStartY = p.y;
          p.fallDistance = 0;
        }
      }
    }
  }

  // Vertical Physics (Airborne) with Apex Split & Swept AABB Landing
  if (!p.grounded) {
    const prevY = p.y;
    let nextY = prevY;

    if (p.vy < 0) {
      const timeToApex = -p.vy / JUMP_CONFIG.riseGravity;
      if (timeToApex < dt) {
        // Split tick exactly at apex (vy = 0)
        nextY = prevY + p.vy * timeToApex + 0.5 * JUMP_CONFIG.riseGravity * timeToApex * timeToApex;
        p.fallStartY = nextY;
        const rem = dt - timeToApex;
        p.vy = Math.min(JUMP_CONFIG.terminalVy, JUMP_CONFIG.fallGravity * rem);
        nextY += 0.5 * JUMP_CONFIG.fallGravity * rem * rem;
      } else {
        nextY = prevY + p.vy * dt + 0.5 * JUMP_CONFIG.riseGravity * dt * dt;
        p.vy += JUMP_CONFIG.riseGravity * dt;
        if (p.vy >= 0) {
          p.vy = 0;
          p.fallStartY = nextY;
        }
      }
    } else {
      const prevVy = p.vy;
      const nextVy = Math.min(JUMP_CONFIG.terminalVy, prevVy + JUMP_CONFIG.fallGravity * dt);
      // Integrate using average velocity or exact acceleration up to terminal
      if (nextVy >= JUMP_CONFIG.terminalVy && prevVy < JUMP_CONFIG.terminalVy) {
        const tToTerm = (JUMP_CONFIG.terminalVy - prevVy) / JUMP_CONFIG.fallGravity;
        nextY =
          prevY +
          prevVy * tToTerm +
          0.5 * JUMP_CONFIG.fallGravity * tToTerm * tToTerm +
          JUMP_CONFIG.terminalVy * (dt - tToTerm);
      } else if (prevVy >= JUMP_CONFIG.terminalVy) {
        nextY = prevY + JUMP_CONFIG.terminalVy * dt;
      } else {
        nextY = prevY + prevVy * dt + 0.5 * JUMP_CONFIG.fallGravity * dt * dt;
      }
      p.vy = nextVy;
    }

    // Solid ceiling collision when ascending
    if (p.vy < 0 || nextY < prevY) {
      const prevTop = prevY - PLAYER_HITBOX.height;
      const nextTop = nextY - PLAYER_HITBOX.height;
      let hitCeilingY: number | null = null;
      for (const plat of level.platforms) {
        if (!plat.solid) continue;
        if (!overlapsHorizontally(p.x, plat)) continue;
        const platBottom = plat.y + (plat.height ?? 16);
        if (prevTop >= platBottom - 0.5 && nextTop <= platBottom) {
          if (hitCeilingY === null || platBottom > hitCeilingY) {
            hitCeilingY = platBottom;
          }
        }
      }
      if (hitCeilingY !== null) {
        nextY = hitCeilingY + PLAYER_HITBOX.height;
        p.vy = 0;
        p.fallStartY = nextY;
      }
    }

    // Swept one-way & solid top landing when descending
    let landedY: number | null = null;
    let landedPlat: ClimbPlatform | null = null;

    if (p.vy >= 0 && nextY >= prevY) {
      for (const plat of level.platforms) {
        if (!overlapsHorizontally(p.x, plat)) continue;
        if (prevY <= plat.y + 0.5 && nextY >= plat.y) {
          if (landedY === null || plat.y < landedY) {
            landedY = plat.y;
            landedPlat = plat;
          }
        }
      }

      // Bottom safe floor
      if (prevY <= level.floorY + 0.5 && nextY >= level.floorY) {
        if (landedY === null || level.floorY < landedY) {
          landedY = level.floorY;
          landedPlat = null;
        }
      }
    }

    if (landedY !== null) {
      p.y = landedY;
      p.fallDistance = Math.max(0, p.y - p.fallStartY);
      p.vy = 0;
      p.vx = landedPlat?.type === 'ice' ? p.vx * ENV_CONFIG.iceLandingKeep : 0;
      p.grounded = true;
      p.groundedPlatformId = landedPlat ? landedPlat.id : '__floor__';
      events.landed = true;
      world.lastLandedPlatformId = landedPlat ? landedPlat.id : '__floor__';

      if (p.fallDistance >= FALL_THRESHOLDS.hardLandDistance) {
        p.hardLandTimerMs = FALL_THRESHOLDS.hardLandDurationMs * world.climbRecoverMult;
        events.hardLanded = true;
      } else if (p.fallDistance > 16) {
        p.softLandTimerMs = FALL_THRESHOLDS.softLandDurationMs;
      }

      // Bounce pad: spring straight back into the air
      if (landedPlat?.type === 'bounce') {
        p.grounded = false;
        p.groundedPlatformId = null;
        p.vy = -Math.sqrt(2 * JUMP_CONFIG.riseGravity * PLATFORM_CONFIG.bounceHeight);
        p.fallStartY = p.y;
        p.fallDistance = 0;
        p.hardLandTimerMs = 0;
        p.softLandTimerMs = 0;
      }

      // Safe checkpoint & first-time coin reward
      world.lastSafeX = p.x;
      world.lastSafeY = p.y;

      if (landedPlat && !world.visitedPlatformIds.has(landedPlat.id)) {
        world.visitedPlatformIds.add(landedPlat.id);
        events.newlyVisitedPlatformIds.push(landedPlat.id);
        events.coinsEarned += Math.round((landedPlat.coins ?? 5) * world.coinMult);
      }
    } else {
      p.y = nextY;
      if (p.vy > 0) {
        p.fallDistance = Math.max(0, p.y - p.fallStartY);
      } else {
        p.fallDistance = 0;
      }
    }
  } else {
    p.fallDistance = 0;
  }

  // Traps: wind drifts airborne players, contact knocks them back
  if (level.hazards && level.hazards.length > 0) {
    const res = stepHazards(level.hazards, p, world.timeMs, dtMs, world.hazardImmuneMs);
    if (res.hit) {
      const dirAway = p.x >= res.hitX ? 1 : -1;
      p.vx = dirAway * HAZARD_CONFIG.knockbackVx;
      p.vy = HAZARD_CONFIG.knockbackVy;
      p.grounded = false;
      p.groundedPlatformId = null;
      p.fallStartY = p.y;
      p.fallDistance = 0;
      cancelCharge(world);
      world.hazardImmuneMs = HAZARD_CONFIG.immuneMs;
      events.hazardHit = true;
    }
  }

  // Clamp player inside top of viewport if required by the active strategy (e.g., Rush Mode)
  if (world.cameraStrategy.clampPlayerTopY) {
    const clampedTop = world.cameraStrategy.clampPlayerTopY(
      p.y,
      PLAYER_HITBOX.height,
      world.cameraY,
    );
    if (clampedTop.vyClamped) {
      p.y = clampedTop.y;
      if (p.vy < 0) {
        p.vy = 0;
        p.fallStartY = p.y;
      }
    }
  }

  // Track best height
  const currentHeight = Math.max(0, level.floorY - p.y);
  if (currentHeight > world.bestHeightPx) {
    world.bestHeightPx = currentHeight;
  }

  // Summit check
  if (p.grounded && p.hardLandTimerMs === 0 && p.recoverTimerMs === 0) {
    events.atSummit = isPlayerAtGate(p, level.gate);
  }

  // Spike bar: advances by deltaTime (Rush) or remains anchored to camera bottom (Ascension)
  const wasDead = world.rise.dead;
  stepRise(world.rise, dt, p.y, world.cameraY + world.viewportHeight);

  // Update Camera Y via active strategy (RushCameraStrategy or AscensionCameraStrategy)
  world.cameraY = world.cameraStrategy.updateCameraY({
    playerY: p.y,
    playerHeight: PLAYER_HITBOX.height,
    cameraY: world.cameraY,
    viewportHeight: world.viewportHeight,
    spikeY: world.rise.spikeY,
    dt,
  });

  // Sync spike bar with camera bottom if strategy couples them (Ascension)
  world.rise.spikeY = world.cameraStrategy.syncSpikeY(
    world.cameraY,
    world.viewportHeight,
    world.rise.spikeY,
  );

  // Re-check spike & death-line collision after camera/spike sync
  if (!world.rise.dead && (p.y >= world.rise.spikeY || p.y >= world.cameraY + world.viewportHeight)) {
    world.rise.dead = true;
  }
  if (!wasDead && world.rise.dead) events.diedOnSpikes = true;

  // Update Animation FSM
  updateClimbAnimation(p, dtMs);

  return events;
}

function updateClimbAnimation(p: ClimbPlayerState, dtMs: number): void {
  let nextState: ClimbAnimState;

  if (!p.grounded) {
    if (p.vy < 0) {
      nextState = 'ASCEND';
    } else if (p.fallDistance >= FALL_THRESHOLDS.panicDistance) {
      nextState = 'FALL_PANIC';
    } else {
      nextState = 'FALL_NORMAL';
    }
  } else if (p.hardLandTimerMs > 0) {
    nextState = 'HARD_LAND';
  } else if (p.recoverTimerMs > 0) {
    nextState = 'RECOVER';
  } else if (p.charging) {
    nextState = 'CHARGE';
  } else if (p.softLandTimerMs > 0 && Math.abs(p.vx) < 5) {
    nextState = 'SOFT_LAND';
  } else if (Math.abs(p.vx) > 4) {
    nextState = 'WALK';
  } else {
    nextState = 'IDLE';
  }

  if (nextState !== p.animState) {
    p.animState = nextState;
    p.animTimerMs = 0;
  } else {
    p.animTimerMs += dtMs;
  }

  // Map state + timer to 0-based frame IDs (4x3 spritesheet, 0..11)
  switch (p.animState) {
    case 'IDLE':
      p.animFrame = 0;
      break;
    case 'WALK': {
      // 1 -> 2 -> 1 -> 3 at ~9 FPS (111ms/frame)
      const seq = [1, 2, 1, 3];
      const idx = Math.floor(p.animTimerMs / 111) % seq.length;
      p.animFrame = seq[idx];
      break;
    }
    case 'CHARGE':
      // 5 for first 120ms, then hold 6
      p.animFrame = p.animTimerMs < 120 ? 5 : 6;
      break;
    case 'ASCEND':
    case 'FALL_NORMAL':
      p.animFrame = 4;
      break;
    case 'FALL_PANIC': {
      // 7 -> 8 -> 9 -> 8 ping-pong loop at ~11 FPS (91ms/frame)
      const seq = [7, 8, 9, 8];
      const idx = Math.floor(p.animTimerMs / 91) % seq.length;
      p.animFrame = seq[idx];
      break;
    }
    case 'HARD_LAND':
      p.animFrame = 10;
      break;
    case 'RECOVER': {
      // 6 -> 5 -> 0 over ~220ms
      if (p.animTimerMs < 75) p.animFrame = 6;
      else if (p.animTimerMs < 150) p.animFrame = 5;
      else p.animFrame = 0;
      break;
    }
    case 'SOFT_LAND':
      p.animFrame = p.animTimerMs < 45 ? 5 : 0;
      break;
  }
}

/**
 * Fixed 120Hz accumulator driver. Caps rawDt <= 100ms and ticks <= 12.
 * Returns aggregated events from all fixed ticks in this frame.
 */
export function advanceClimbSimulation(
  world: ClimbWorldState,
  level: ClimbLevelDef,
  input: ClimbInputState,
  rawDtSeconds: number,
): ClimbStepEvents {
  const clampedDt = clamp(rawDtSeconds, 0, SIM_LIMITS.maxFrameDt);
  world.accumulator += clampedDt;

  const aggregated: ClimbStepEvents = {
    jumped: false,
    landed: false,
    hardLanded: false,
    coinsEarned: 0,
    newlyVisitedPlatformIds: [],
    atSummit: false,
    diedOnSpikes: false,
    hazardHit: false,
  };

  let ticks = 0;
  while (
    world.accumulator >= JUMP_CONFIG.fixedDt - 1e-9 &&
    ticks < SIM_LIMITS.maxTicksPerFrame
  ) {
    const ev = stepFixedTick(world, level, input, JUMP_CONFIG.fixedDt);
    if (ev.jumped) aggregated.jumped = true;
    if (ev.landed) aggregated.landed = true;
    if (ev.hardLanded) aggregated.hardLanded = true;
    aggregated.coinsEarned += ev.coinsEarned;
    for (const id of ev.newlyVisitedPlatformIds) {
      aggregated.newlyVisitedPlatformIds.push(id);
    }
    if (ev.diedOnSpikes) aggregated.diedOnSpikes = true;
    if (ev.hazardHit) aggregated.hazardHit = true;
    aggregated.atSummit = ev.atSummit;
    if (world.rise.dead) break;

    world.accumulator -= JUMP_CONFIG.fixedDt;
    if (world.accumulator < 0) world.accumulator = 0;
    ticks++;
  }

  // Drop excess accumulator if we hit the 12-tick cap (prevents spiral of death)
  if (ticks >= SIM_LIMITS.maxTicksPerFrame) {
    world.accumulator = 0;
  }

  // Always compute gate proximity from current player state so 0-tick frames (e.g. 144Hz+) never flicker false
  const p = world.player;
  aggregated.atSummit =
    p.grounded &&
    p.hardLandTimerMs === 0 &&
    p.recoverTimerMs === 0 &&
    isPlayerAtGate(p, level.gate);

  return aggregated;
}

```
 
### climbing/hazards.ts

```typescript file:climbing/hazards.ts
import type { HazardDef } from '../contracts/adventure.types.ts';
import type { ClimbPlayerState } from './physics.ts';

/** Player hitbox, mirrored from physics (kept local to avoid a runtime import cycle). */
const HALF_W = 13;
const BODY_H = 44;

export const HAZARD_CONFIG = {
  /** Invulnerability after being hit, so one trap cannot chain-hit. */
  immuneMs: 1000,
  knockbackVx: 150,
  knockbackVy: -130,
  maxWindVx: 320,
  defaultRockTelegraphMs: 700,
  defaultRockFallSpeed: 520,
} as const;

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export type RockPhase = 'idle' | 'warn' | 'fall';

export interface RockState {
  phase: RockPhase;
  /** Top-left rect of the rock while falling; undefined otherwise. */
  rect?: Rect;
  /** 0..1 progress of the warning telegraph. */
  warnProgress: number;
}

type RockDef = Extract<HazardDef, { type: 'falling_rock' }>;

/** Rocks are a pure function of time, so replays and tests are deterministic. */
export function rockStateAt(h: RockDef, timeMs: number): RockState {
  const telegraph = h.telegraphMs ?? HAZARD_CONFIG.defaultRockTelegraphMs;
  const speed = h.fallSpeed ?? HAZARD_CONFIG.defaultRockFallSpeed;
  const t = (((timeMs + (h.phaseMs ?? 0)) % h.periodMs) + h.periodMs) % h.periodMs;
  if (t < telegraph) return { phase: 'warn', warnProgress: t / telegraph };
  const y = h.topY + (speed * (t - telegraph)) / 1000;
  if (y > h.groundY) return { phase: 'idle', warnProgress: 0 };
  return {
    phase: 'fall',
    warnProgress: 1,
    rect: { x: h.x - h.size / 2, y, w: h.size, h: h.size },
  };
}

function overlaps(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

export interface HazardStepResult {
  hit: boolean;
  /** Horizontal center of the hazard that hit, for knockback direction. */
  hitX: number;
}

/**
 * Applies wind drift and detects trap contact. Pure with respect to the player:
 * the caller applies knockback so physics stays the single owner of movement.
 */
export function stepHazards(
  hazards: readonly HazardDef[],
  player: ClimbPlayerState,
  timeMs: number,
  dtMs: number,
  immuneMs: number,
): HazardStepResult {
  const body: Rect = { x: player.x - HALF_W, y: player.y - BODY_H, w: HALF_W * 2, h: BODY_H };
  let result: HazardStepResult = { hit: false, hitX: player.x };

  for (const h of hazards) {
    if (h.type === 'wind') {
      if (!player.grounded && player.y >= h.y && player.y <= h.y + h.height) {
        const next = player.vx + (h.force * dtMs) / 1000;
        player.vx = Math.max(-HAZARD_CONFIG.maxWindVx, Math.min(HAZARD_CONFIG.maxWindVx, next));
      }
      continue;
    }
    if (immuneMs > 0 || result.hit) continue;
    if (h.type === 'wall_spike') {
      if (overlaps(body, { x: h.x, y: h.y, w: h.width, h: h.height })) {
        result = { hit: true, hitX: h.x + h.width / 2 };
      }
    } else {
      const rock = rockStateAt(h, timeMs);
      if (rock.rect && overlaps(body, rock.rect)) {
        result = { hit: true, hitX: rock.rect.x + rock.rect.w / 2 };
      }
    }
  }
  return result;
}

```
 
### climbing/environment.ts

```typescript file:climbing/environment.ts
import type { EnvZoneDef } from '../contracts/adventure.types.ts';

export const ENV_CONFIG = {
  /** Distance over which a zone fades in/out at its edges. */
  featherPx: 80,
  /** Ice: fraction of ground accel/decel kept (lower = more slippery). */
  iceAccelMult: 0.3,
  iceDecelMult: 0.1,
  /** Ice: fraction of horizontal landing speed preserved. */
  iceLandingKeep: 0.6,
  /** Visual caps that keep platforms readable (accessibility). */
  maxFogAlpha: 0.45,
  maxDarkAlpha: 0.6,
  spotlightRadius: 150,
} as const;

export interface EnvIntensity {
  fog: number;
  dark: number;
}

/** 0..1 strength of a zone at world Y (1 inside, linear feather outside). */
export function zoneStrength(zone: EnvZoneDef, y: number): number {
  const top = zone.y;
  const bottom = zone.y + zone.height;
  if (y >= top && y <= bottom) return 1;
  const d = y < top ? top - y : y - bottom;
  return Math.max(0, 1 - d / ENV_CONFIG.featherPx);
}

export function environmentAt(zones: readonly EnvZoneDef[] | undefined, y: number): EnvIntensity {
  const out: EnvIntensity = { fog: 0, dark: 0 };
  if (!zones) return out;
  for (const z of zones) {
    const s = zoneStrength(z, y);
    if (z.type === 'fog') out.fog = Math.max(out.fog, s);
    else out.dark = Math.max(out.dark, s);
  }
  return out;
}

```
 
### climbing/hazard-rise.ts

```typescript file:climbing/hazard-rise.ts
import {
  getClimbModeSpec,
  sampleSpeedMult,
  type ClimbMode,
} from '../catalog/climb-modes';

/**
 * Headless spike-bar logic. No DOM / Canvas so it runs in vitest and the engine.
 * World space: Y+ points down; the spike surface rises by decreasing `spikeY`.
 * `spikeY` represents the lethal top edge (spike tips) in world coordinates.
 * The spike surface only ever moves up (never lowers), even when the player falls.
 */

export interface RiseState {
  mode: ClimbMode;
  /** World Y of the lethal top edge (spike tips) of the spike strip. */
  spikeY: number;
  elapsedMs: number;
  dead: boolean;
  /** Modifier: scales time rise speed (1 = normal). */
  speedMult: number;
}

export function createRiseState(
  mode: ClimbMode,
  initialSpikeY?: number,
  speedMult = 1,
): RiseState {
  const spec = getClimbModeSpec(mode);
  return {
    mode,
    spikeY: initialSpikeY ?? spec.startSpikeY,
    elapsedMs: 0,
    dead: false,
    speedMult: Math.max(0.5, speedMult),
  };
}

/**
 * Advances the spike bar by `dtSec` (strictly deltaTime-based, independent of player state)
 * and flags death when the player's feet (`feetY`, world Y) touch the spike surface
 * or cross the viewport death line (`deathLineY`).
 */
export function stepRise(
  state: RiseState,
  dtSec: number,
  feetY: number,
  deathLineY?: number,
): RiseState {
  if (state.dead) return state;
  const spec = getClimbModeSpec(state.mode);
  state.elapsedMs += dtSec * 1000;

  if (spec.timeRisePxPerSec > 0) {
    // Slow-to-fast ramp driven purely by elapsed time (independent of player position/state)
    const timeCurveCoord = (state.elapsedMs / 1000) * 32;
    const curveMult = sampleSpeedMult(spec.speedCurve, timeCurveCoord);
    state.spikeY -= spec.timeRisePxPerSec * curveMult * state.speedMult * dtSec;
  }

  if (feetY >= state.spikeY || (deathLineY !== undefined && feetY >= deathLineY)) {
    state.dead = true;
  }
  return state;
}

/** Gap in px between the player's feet and the spike surface (can be <= 0 when dead). */
export function spikeGapPx(state: RiseState, feetY: number): number {
  return state.spikeY - feetY;
}

```
 
### climbing/camera-strategy.ts

```typescript file:climbing/camera-strategy.ts
import type { ClimbMode } from '../catalog/climb-modes';

export const SPIKE_TEETH_HEIGHT = 24;
export const SPIKE_BOTTOM_OFFSET = 32;
export const PLAYER_FLOOR_BOTTOM_OFFSET = 200;
export const VIEWPORT_TOP_MARGIN = 12;
export const ASCENSION_FOLLOW_RATIO = 0.42;
export const ASCENSION_FOLLOW_SPEED = 10;

/** Converts a world-space Y coordinate to screen-space Y relative to the viewport top. */
export function worldToScreenY(worldY: number, cameraY: number): number {
  return worldY - cameraY;
}

/** Converts a screen-space Y coordinate to world-space Y. */
export function screenToWorldY(screenY: number, cameraY: number): number {
  return screenY + cameraY;
}

export interface CameraStrategyContext {
  playerY: number;
  playerHeight: number;
  cameraY: number;
  viewportHeight: number;
  spikeY: number;
  dt: number;
}

export interface CameraStrategy {
  readonly mode: ClimbMode;
  initialCameraY(startY: number, viewportHeight: number): number;
  initialSpikeY(cameraY: number, viewportHeight: number): number;
  updateCameraY(ctx: CameraStrategyContext): number;
  syncSpikeY(cameraY: number, viewportHeight: number, currentSpikeY: number): number;
  clampPlayerTopY?(
    playerY: number,
    playerHeight: number,
    cameraY: number,
  ): { y: number; vyClamped: boolean };
  onViewportResize(
    cameraY: number,
    spikeY: number,
    newViewportHeight: number,
  ): { cameraY: number; spikeY: number };
}

/**
 * Rush Mode ("Truy đuổi"):
 * - Spike bar rises continuously by deltaTime, independent of player state.
 * - Camera strictly follows the spike bar, keeping it flush at the bottom of the viewport.
 * - Fast-climbing players move toward the top of the viewport and are clamped so they never vanish off-screen.
 */
export class RushCameraStrategy implements CameraStrategy {
  public readonly mode: ClimbMode = 'RUSH';

  public initialCameraY(startY: number, viewportHeight: number): number {
    return startY - (viewportHeight - PLAYER_FLOOR_BOTTOM_OFFSET);
  }

  public initialSpikeY(cameraY: number, viewportHeight: number): number {
    return cameraY + viewportHeight - SPIKE_BOTTOM_OFFSET;
  }

  public updateCameraY(ctx: CameraStrategyContext): number {
    return ctx.spikeY + SPIKE_BOTTOM_OFFSET - ctx.viewportHeight;
  }

  public syncSpikeY(
    _cameraY: number,
    _viewportHeight: number,
    currentSpikeY: number,
  ): number {
    return currentSpikeY;
  }

  public clampPlayerTopY(
    playerY: number,
    playerHeight: number,
    cameraY: number,
  ): { y: number; vyClamped: boolean } {
    const minFeetY = cameraY + playerHeight + VIEWPORT_TOP_MARGIN;
    if (playerY < minFeetY) {
      return { y: minFeetY, vyClamped: true };
    }
    return { y: playerY, vyClamped: false };
  }

  public onViewportResize(
    _cameraY: number,
    spikeY: number,
    newViewportHeight: number,
  ): { cameraY: number; spikeY: number } {
    return {
      cameraY: spikeY + SPIKE_BOTTOM_OFFSET - newViewportHeight,
      spikeY,
    };
  }
}

/**
 * Ascension Mode ("Chinh phục"):
 * - Spike bar is always visible at the bottom of the viewport.
 * - Camera and spike bar advance upward ONLY when the player crosses the upper follow threshold.
 * - Standing still or falling never moves the camera or spike bar downward.
 */
export class AscensionCameraStrategy implements CameraStrategy {
  public readonly mode: ClimbMode = 'ASCENSION';

  public initialCameraY(startY: number, viewportHeight: number): number {
    return startY - (viewportHeight - PLAYER_FLOOR_BOTTOM_OFFSET);
  }

  public initialSpikeY(cameraY: number, viewportHeight: number): number {
    return cameraY + viewportHeight - SPIKE_BOTTOM_OFFSET;
  }

  public updateCameraY(ctx: CameraStrategyContext): number {
    const followLineY = ctx.cameraY + ctx.viewportHeight * ASCENSION_FOLLOW_RATIO;
    if (ctx.playerY >= followLineY) {
      return ctx.cameraY;
    }

    const targetCamY = ctx.playerY - ctx.viewportHeight * ASCENSION_FOLLOW_RATIO;
    const alpha = 1 - Math.exp(-ASCENSION_FOLLOW_SPEED * Math.max(0, ctx.dt));
    let nextCamY = ctx.cameraY + (targetCamY - ctx.cameraY) * alpha;

    // Hard-clamp so a high-velocity bounce/jump never pushes the player above the viewport
    const maxCamForPlayer = ctx.playerY - ctx.playerHeight - VIEWPORT_TOP_MARGIN;
    if (nextCamY > maxCamForPlayer) {
      nextCamY = maxCamForPlayer;
    }

    // Never move the camera downward
    return Math.min(ctx.cameraY, nextCamY);
  }

  public syncSpikeY(
    cameraY: number,
    viewportHeight: number,
    currentSpikeY: number,
  ): number {
    const targetSpikeY = cameraY + viewportHeight - SPIKE_BOTTOM_OFFSET;
    return Math.min(currentSpikeY, targetSpikeY);
  }

  public onViewportResize(
    cameraY: number,
    spikeY: number,
    newViewportHeight: number,
  ): { cameraY: number; spikeY: number } {
    const nextCamY = Math.min(cameraY, spikeY + SPIKE_BOTTOM_OFFSET - newViewportHeight);
    const nextSpikeY = Math.min(spikeY, nextCamY + newViewportHeight - SPIKE_BOTTOM_OFFSET);
    return { cameraY: nextCamY, spikeY: nextSpikeY };
  }
}

export function createCameraStrategy(mode: ClimbMode): CameraStrategy {
  return mode === 'RUSH' ? new RushCameraStrategy() : new AscensionCameraStrategy();
}

```
 
### climbing/map-validator.ts

```typescript file:climbing/map-validator.ts
/**
 * Physics-based reachability solver for TaekLink  Climbing chapters.
 *
 * Uses the real 120Hz `stepFixedTick` simulation (with `launch()`,
 * `riseGravity`/`fallGravity`, world X bounds, and solid wall/ceiling
 * resolution) to search `(holdMs, dir, launchX)` and prove every
 * platform and the summit gate are reachable from spawn.
 */

import type { ChapterDefinition } from '../contracts/adventure.types';
import { CHAPTER_LIST } from '../catalog/chapters';
import {
  JUMP_CONFIG,
  PLAYER_HITBOX,
  chapterToClimbLevel,
  clamp,
  createInitialClimbState,
  launch,
  stepFixedTick,
  type ClimbInputState,
  type ClimbLevelDef,
  type ClimbPlatform,
  type MoveDir,
} from './physics';

export interface ReachWitness {
  fromPlatformId: string;
  launchX: number;
  holdMs: number;
  dir: MoveDir;
}

export interface MapValidationResult {
  chapterId: string;
  valid: boolean;
  totalPlatforms: number;
  reachablePlatformIds: string[];
  unreachablePlatformIds: string[];
  gateReachable: boolean;
  witnesses: Record<string, ReachWitness>;
  issues: string[];
}

const DEFAULT_HOLD_SAMPLES = [
  100, 175, 250, 325, 400, 475, 550, 625, 700, 775, 850, 900, 950,
] as const;

const DIRECTIONS: readonly MoveDir[] = [-1, 0, 1];

const NO_INPUT: ClimbInputState = {
  left: false,
  right: false,
  jumpHeld: false,
};

function samplePlatformXs(plat: { x: number; width: number }, stepPx = 18): number[] {
  const minX = clamp(plat.x + 2, PLAYER_HITBOX.halfWidth, JUMP_CONFIG.worldWidth - PLAYER_HITBOX.halfWidth);
  const maxX = clamp(
    plat.x + plat.width - 2,
    PLAYER_HITBOX.halfWidth,
    JUMP_CONFIG.worldWidth - PLAYER_HITBOX.halfWidth,
  );
  if (maxX <= minX) return [minX];

  const xs: number[] = [minX];
  for (let x = minX + stepPx; x < maxX; x += stepPx) {
    xs.push(x);
  }
  const mid = (minX + maxX) / 2;
  if (!xs.some((v) => Math.abs(v - mid) < 4)) {
    xs.push(mid);
  }
  xs.push(maxX);
  return xs;
}

/**
 * Simulates a single jump from `(startX, startY)` using real `launch()` and `stepFixedTick()`.
 * Returns the platform ID (or `'__floor__'`) where the player lands, or `null` if timeout.
 */
export function simulateJumpLanding(
  level: ClimbLevelDef,
  startX: number,
  startY: number,
  holdMs: number,
  dir: MoveDir,
): { landedPlatformId: string | null; landedX: number; landedY: number } {
  const world = createInitialClimbState(level, {
    restorePos: { x: startX, y: startY },
  });

  const launched = launch(holdMs, dir);
  world.player.grounded = false;
  world.player.groundedPlatformId = null;
  world.player.vx = launched.vx;
  world.player.vy = launched.vy;
  world.player.fallStartY = startY;
  world.player.fallDistance = 0;

  // Max air time for 300px jump is ~1.34s; 300 ticks (2.5s) is plenty
  const maxTicks = 300;
  for (let i = 0; i < maxTicks; i++) {
    const ev = stepFixedTick(world, level, NO_INPUT, JUMP_CONFIG.fixedDt);
    if (ev.landed) {
      return {
        landedPlatformId: world.player.groundedPlatformId ?? world.lastLandedPlatformId,
        landedX: world.player.x,
        landedY: world.player.y,
      };
    }
  }

  return {
    landedPlatformId: null,
    landedX: world.player.x,
    landedY: world.player.y,
  };
}

function canWalkToGateOnPlatform(plat: ClimbPlatform, level: ClimbLevelDef): boolean {
  const minCenterX = clamp(
    plat.x - PLAYER_HITBOX.halfWidth + 1,
    PLAYER_HITBOX.halfWidth,
    JUMP_CONFIG.worldWidth - PLAYER_HITBOX.halfWidth,
  );
  const maxCenterX = clamp(
    plat.x + plat.width + PLAYER_HITBOX.halfWidth - 1,
    PLAYER_HITBOX.halfWidth,
    JUMP_CONFIG.worldWidth - PLAYER_HITBOX.halfWidth,
  );
  const pLeft = minCenterX - PLAYER_HITBOX.halfWidth;
  const pRight = maxCenterX + PLAYER_HITBOX.halfWidth;
  const pTop = plat.y - PLAYER_HITBOX.height;
  const pBottom = plat.y;

  return (
    pRight > level.gate.x &&
    pLeft < level.gate.x + level.gate.width &&
    pBottom >= level.gate.y &&
    pTop <= level.gate.y + level.gate.height
  );
}

/**
 * Validates that every platform and the summit gate in `level` are reachable
 * from `(level.spawnX, level.spawnY)` under real 120Hz climbing physics.
 */
export function validateClimbLevel(level: ClimbLevelDef): MapValidationResult {
  const issues: string[] = [];
  const witnesses: Record<string, ReachWitness> = {};
  const reachableIds = new Set<string>();
  const queue: Array<{ id: string; x: number; width: number; y: number }> = [];

  const platById = new Map<string, ClimbPlatform>();
  for (const p of level.platforms) {
    platById.set(p.id, p);
  }

  // Always seed the floor as a reachable surface
  const floorNode = {
    id: '__floor__',
    x: 0,
    width: JUMP_CONFIG.worldWidth,
    y: level.floorY,
  };

  // Determine starting surface
  const spawnWorld = createInitialClimbState(level);
  const startId = spawnWorld.player.groundedPlatformId ?? '__floor__';
  reachableIds.add(startId);

  if (startId === '__floor__') {
    queue.push(floorNode);
  } else {
    const startPlat = platById.get(startId);
    if (startPlat) {
      queue.push({ id: startPlat.id, x: startPlat.x, width: startPlat.width, y: startPlat.y });
    }
    // Also floor is reachable by dropping off
    reachableIds.add('__floor__');
    queue.push(floorNode);
  }

  while (queue.length > 0) {
    const current = queue.shift()!;
    const xs = samplePlatformXs(current);

    for (const launchX of xs) {
      for (const dir of DIRECTIONS) {
        for (const holdMs of DEFAULT_HOLD_SAMPLES) {
          const res = simulateJumpLanding(level, launchX, current.y, holdMs, dir);
          const targetId = res.landedPlatformId;
          if (!targetId || reachableIds.has(targetId)) continue;

          const targetPlat = platById.get(targetId);
          if (!targetPlat) continue;

          reachableIds.add(targetId);
          witnesses[targetId] = {
            fromPlatformId: current.id,
            launchX,
            holdMs,
            dir,
          };
          queue.push({
            id: targetPlat.id,
            x: targetPlat.x,
            width: targetPlat.width,
            y: targetPlat.y,
          });
        }
      }
    }
  }

  const reachablePlatformIds: string[] = [];
  const unreachablePlatformIds: string[] = [];

  for (const plat of level.platforms) {
    if (reachableIds.has(plat.id)) {
      reachablePlatformIds.push(plat.id);
    } else {
      unreachablePlatformIds.push(plat.id);
      issues.push(
        `Platform "${plat.id}" at (x=${plat.x}, y=${plat.y}, w=${plat.width}) is unreachable in chapter "${level.id}".`,
      );
    }
  }

  let gateReachable = false;
  for (const id of reachablePlatformIds) {
    const plat = platById.get(id);
    if (plat && canWalkToGateOnPlatform(plat, level)) {
      gateReachable = true;
      break;
    }
  }

  if (!gateReachable) {
    issues.push(`Summit gate in chapter "${level.id}" is not reachable from any reachable platform.`);
  }

  return {
    chapterId: level.id,
    valid: unreachablePlatformIds.length === 0 && gateReachable,
    totalPlatforms: level.platforms.length,
    reachablePlatformIds,
    unreachablePlatformIds,
    gateReachable,
    witnesses,
    issues,
  };
}

/**
 * Validates a ChapterDefinition from catalog/chapters.ts using the physics solver.
 */
export function validateChapter(chapter: ChapterDefinition): MapValidationResult {
  return validateClimbLevel(chapterToClimbLevel(chapter));
}

/**
 * Validates all chapters in CHAPTER_LIST.
 */
export function validateAllChapters(): MapValidationResult[] {
  return CHAPTER_LIST.map((ch) => validateChapter(ch));
}

```
 
### java/catalog.java

```java file:java/catalog.java
package com.dat.ai_receptionist_web.service.Game;

import com.dat.ai_receptionist_web.dto.Game.GameRunDtos.*;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.stereotype.Service;

import java.security.MessageDigest;
import java.util.*;

/**
 * Server-side catalog for the climbing tower: chapters (with the platforms the server accepts
 * checkpoints for) and cosmetic skins. Platform ids MUST match the frontend chapter catalog.
 */
@Service
public class GameAdventureCatalogService {
    public static final String CATALOG_VERSION = "adventure.2";
    public static final String DEFAULT_CHAPTER_ID = "ch1_dojo";
    public static final String DEFAULT_SKIN_ID = "tbot_classic";

    private final List<ChapterSpec> chapters;
    private final Map<String, ChapterSpec> chapterMap;
    private final List<SkinSpec> skins;
    private final Map<String, SkinSpec> skinMap;
    private final String catalogHash;

    public GameAdventureCatalogService(ObjectMapper objectMapper) {
        this.chapters = buildChapters();
        this.chapterMap = new LinkedHashMap<>();
        for (ChapterSpec c : chapters) chapterMap.put(c.id(), c);

        this.skins = buildSkins();
        this.skinMap = new LinkedHashMap<>();
        for (SkinSpec s : skins) skinMap.put(s.id(), s);

        this.catalogHash = computeHash(objectMapper);
    }

    public String getCatalogVersion() {
        return CATALOG_VERSION;
    }

    public String getCatalogHash() {
        return catalogHash;
    }

    public CatalogResponse getCatalogResponse() {
        return new CatalogResponse(CATALOG_VERSION, catalogHash, chapters, skins);
    }

    public Optional<ChapterSpec> findChapter(String chapterId) {
        return Optional.ofNullable(chapterMap.get(chapterId));
    }

    public String getNextChapterId(String chapterId) {
        for (int i = 0; i < chapters.size(); i++) {
            if (chapters.get(i).id().equals(chapterId) && i + 1 < chapters.size()) {
                return chapters.get(i + 1).id();
            }
        }
        return null;
    }

    public Optional<SkinSpec> findSkin(String id) {
        return Optional.ofNullable(skinMap.get(id));
    }

    private String computeHash(ObjectMapper objectMapper) {
        try {
            Map<String, Object> payload = new LinkedHashMap<>();
            payload.put("catalogVersion", CATALOG_VERSION);
            payload.put("chapters", chapters);
            payload.put("skins", skins);
            byte[] json = objectMapper.writeValueAsBytes(payload);
            byte[] digest = MessageDigest.getInstance("SHA-256").digest(json);
            StringBuilder sb = new StringBuilder(digest.length * 2);
            for (byte b : digest) sb.append(String.format("%02x", b));
            return sb.toString();
        } catch (Exception e) {
            throw new IllegalStateException("Failed to compute catalog hash", e);
        }
    }

    private List<ChapterSpec> buildChapters() {
        return List.of(
                new ChapterSpec(
                        "ch1_dojo", 1, "Sân Võ Đường", "Chương 1 • Khởi đầu bước nhảy Tolo", 1,
                        360.0, 0.0, -1240.0, 180.0, -1240.0,
                        List.of(
                        new PlatformSpec("ch1_p0", 0.0, 0.0, 360.0, 24.0, "floor", 0),
                        new PlatformSpec("ch1_p1", 185.0, -115.0, 135.0, 18.0, "one_way", 5),
                        new PlatformSpec("ch1_p2", 35.0, -240.0, 135.0, 18.0, "one_way", 5),
                        new PlatformSpec("ch1_r1", 290.0, -310.0, 60.0, 18.0, "one_way", 20),
                        new PlatformSpec("ch1_p3", 180.0, -375.0, 130.0, 18.0, "one_way", 8),
                        new PlatformSpec("ch1_p4", 40.0, -515.0, 125.0, 18.0, "one_way", 8),
                        new PlatformSpec("ch1_p5", 190.0, -660.0, 125.0, 18.0, "one_way", 10),
                        new PlatformSpec("ch1_p6", 45.0, -805.0, 120.0, 18.0, "one_way", 10),
                        new PlatformSpec("ch1_p7", 185.0, -955.0, 120.0, 18.0, "one_way", 12),
                        new PlatformSpec("ch1_p8", 45.0, -1100.0, 125.0, 18.0, "one_way", 12),
                        new PlatformSpec("ch1_p9", 80.0, -1240.0, 200.0, 22.0, "checkpoint", 20)
                        ),
                        60, 120),
                new ChapterSpec(
                        "ch2_bamboo", 2, "Rừng Tre", "Chương 2 • Thử thách thân pháp giữa rừng trúc", 1,
                        360.0, 0.0, -1720.0, 180.0, -1720.0,
                        List.of(
                        new PlatformSpec("ch2_p0", 0.0, 0.0, 360.0, 24.0, "floor", 0),
                        new PlatformSpec("ch2_p1", 30.0, -120.0, 125.0, 18.0, "one_way", 6),
                        new PlatformSpec("ch2_p2", 200.0, -255.0, 120.0, 18.0, "one_way", 6),
                        new PlatformSpec("ch2_p3", 40.0, -400.0, 115.0, 18.0, "moving", 8),
                        new PlatformSpec("ch2_r1", 300.0, -480.0, 50.0, 18.0, "one_way", 24),
                        new PlatformSpec("ch2_p4", 195.0, -555.0, 115.0, 18.0, "one_way", 8),
                        new PlatformSpec("ch2_p5", 35.0, -715.0, 110.0, 18.0, "ice", 10),
                        new PlatformSpec("ch2_p6", 205.0, -875.0, 110.0, 18.0, "crumble", 10),
                        new PlatformSpec("ch2_p7", 50.0, -1045.0, 105.0, 18.0, "one_way", 12),
                        new PlatformSpec("ch2_r2", 160.0, -1130.0, 50.0, 18.0, "one_way", 30),
                        new PlatformSpec("ch2_p8", 195.0, -1210.0, 105.0, 18.0, "moving", 12),
                        new PlatformSpec("ch2_p9", 40.0, -1385.0, 110.0, 18.0, "ice", 14),
                        new PlatformSpec("ch2_p10", 195.0, -1555.0, 110.0, 18.0, "one_way", 14),
                        new PlatformSpec("ch2_p11", 85.0, -1720.0, 190.0, 22.0, "checkpoint", 25)
                        ),
                        85, 170),
                new ChapterSpec(
                        "ch3_cliff", 3, "Vách Núi", "Chương 3 • Đỉnh Thạch Vương hiểm trở", 1,
                        360.0, 0.0, -2260.0, 180.0, -2260.0,
                        List.of(
                        new PlatformSpec("ch3_p0", 0.0, 0.0, 360.0, 24.0, "floor", 0),
                        new PlatformSpec("ch3_p1", 195.0, -130.0, 115.0, 18.0, "one_way", 8),
                        new PlatformSpec("ch3_p2", 35.0, -275.0, 110.0, 18.0, "moving", 8),
                        new PlatformSpec("ch3_p3", 200.0, -435.0, 105.0, 18.0, "ice", 10),
                        new PlatformSpec("ch3_p4", 40.0, -600.0, 105.0, 18.0, "crumble", 10),
                        new PlatformSpec("ch3_r1", 300.0, -690.0, 50.0, 18.0, "one_way", 26),
                        new PlatformSpec("ch3_p5", 205.0, -775.0, 100.0, 18.0, "one_way", 12),
                        new PlatformSpec("ch3_p6", 45.0, -955.0, 100.0, 18.0, "bounce", 12),
                        new PlatformSpec("ch3_p7", 205.0, -1140.0, 95.0, 18.0, "ice", 14),
                        new PlatformSpec("ch3_p8", 45.0, -1325.0, 95.0, 18.0, "moving", 14),
                        new PlatformSpec("ch3_p9", 200.0, -1515.0, 95.0, 18.0, "one_way", 16),
                        new PlatformSpec("ch3_r2", 150.0, -1610.0, 50.0, 18.0, "one_way", 36),
                        new PlatformSpec("ch3_p10", 50.0, -1705.0, 95.0, 18.0, "crumble", 16),
                        new PlatformSpec("ch3_p11", 200.0, -1895.0, 100.0, 18.0, "one_way", 18),
                        new PlatformSpec("ch3_p12", 55.0, -2080.0, 105.0, 18.0, "one_way", 18),
                        new PlatformSpec("ch3_p13", 90.0, -2260.0, 180.0, 22.0, "checkpoint", 30)
                        ),
                        120, 240),
                new ChapterSpec(
                        "ch4_glacier", 4, "Đỉnh Băng Giá", "Chương 4 • Băng trơn, gió rét và vách gai băng", 1,
                        360.0, 0.0, -3480.0, 180.0, -3480.0,
                        List.of(
                        new PlatformSpec("ch4_p0", 0.0, 0.0, 360.0, 24.0, "floor", 0),
                        new PlatformSpec("ch4_p1", 40.0, -135.0, 110.0, 18.0, "one_way", 10),
                        new PlatformSpec("ch4_p2", 205.0, -280.0, 105.0, 18.0, "ice", 10),
                        new PlatformSpec("ch4_p3", 45.0, -440.0, 100.0, 18.0, "moving", 12),
                        new PlatformSpec("ch4_p4", 205.0, -605.0, 95.0, 18.0, "ice", 12),
                        new PlatformSpec("ch4_r1", 300.0, -700.0, 50.0, 18.0, "one_way", 38),
                        new PlatformSpec("ch4_p5", 45.0, -780.0, 95.0, 18.0, "crumble", 14),
                        new PlatformSpec("ch4_p6", 200.0, -955.0, 95.0, 18.0, "bounce", 14),
                        new PlatformSpec("ch4_p7", 50.0, -1150.0, 95.0, 18.0, "ice", 14),
                        new PlatformSpec("ch4_p8", 205.0, -1330.0, 90.0, 18.0, "moving", 16),
                        new PlatformSpec("ch4_p9", 50.0, -1515.0, 90.0, 18.0, "crumble", 16),
                        new PlatformSpec("ch4_r2", 155.0, -1610.0, 48.0, 18.0, "ice", 42),
                        new PlatformSpec("ch4_p10", 205.0, -1700.0, 90.0, 18.0, "one_way", 16),
                        new PlatformSpec("ch4_p11", 50.0, -1885.0, 90.0, 18.0, "ice", 18),
                        new PlatformSpec("ch4_p12", 205.0, -2075.0, 90.0, 18.0, "moving", 18),
                        new PlatformSpec("ch4_p13", 45.0, -2265.0, 90.0, 18.0, "bounce", 18),
                        new PlatformSpec("ch4_p14", 205.0, -2465.0, 88.0, 18.0, "crumble", 20),
                        new PlatformSpec("ch4_p15", 55.0, -2660.0, 88.0, 18.0, "ice", 20),
                        new PlatformSpec("ch4_r3", 280.0, -2755.0, 48.0, 18.0, "one_way", 48),
                        new PlatformSpec("ch4_p16", 205.0, -2855.0, 90.0, 18.0, "moving", 20),
                        new PlatformSpec("ch4_p17", 55.0, -3055.0, 90.0, 18.0, "ice", 22),
                        new PlatformSpec("ch4_p18", 200.0, -3260.0, 92.0, 18.0, "one_way", 22),
                        new PlatformSpec("ch4_p19", 90.0, -3480.0, 180.0, 22.0, "checkpoint", 40)
                        ),
                        170, 340),
                new ChapterSpec(
                        "ch5_tempest", 5, "Tháp Bão Tố", "Chương 5 • Gió xoáy, đá rơi và trần đá cản lối", 1,
                        360.0, 0.0, -4560.0, 180.0, -4560.0,
                        List.of(
                        new PlatformSpec("ch5_p0", 0.0, 0.0, 360.0, 24.0, "floor", 0),
                        new PlatformSpec("ch5_p1", 195.0, -140.0, 105.0, 18.0, "one_way", 12),
                        new PlatformSpec("ch5_p2", 40.0, -295.0, 100.0, 18.0, "moving", 12),
                        new PlatformSpec("ch5_p3", 205.0, -460.0, 95.0, 18.0, "crumble", 14),
                        new PlatformSpec("ch5_p4", 45.0, -635.0, 95.0, 18.0, "ice", 14),
                        new PlatformSpec("ch5_p5", 205.0, -815.0, 90.0, 18.0, "one_way", 14),
                        new PlatformSpec("ch5_r1", 15.0, -910.0, 48.0, 18.0, "one_way", 46),
                        new PlatformSpec("ch5_p6", 50.0, -1005.0, 90.0, 18.0, "bounce", 16),
                        new PlatformSpec("ch5_p7", 205.0, -1205.0, 90.0, 18.0, "moving", 16),
                        new PlatformSpec("ch5_p8", 45.0, -1395.0, 88.0, 18.0, "crumble", 18),
                        new PlatformSpec("ch5_p9", 205.0, -1585.0, 88.0, 18.0, "ice", 18),
                        new PlatformSpec("ch5_p10", 50.0, -1780.0, 88.0, 18.0, "one_way", 18),
                        new PlatformSpec("ch5_p11", 200.0, -1975.0, 88.0, 18.0, "moving", 20),
                        new PlatformSpec("ch5_r2", 298.0, -2075.0, 46.0, 18.0, "ice", 52),
                        new PlatformSpec("ch5_p12", 45.0, -2170.0, 86.0, 18.0, "crumble", 20),
                        new PlatformSpec("ch5_p13", 205.0, -2370.0, 86.0, 18.0, "bounce", 20),
                        new PlatformSpec("ch5_p14", 50.0, -2575.0, 86.0, 18.0, "ice", 22),
                        new PlatformSpec("ch5_p15", 205.0, -2775.0, 86.0, 18.0, "crumble", 22),
                        new PlatformSpec("ch5_p16", 45.0, -2975.0, 86.0, 18.0, "moving", 22),
                        new PlatformSpec("ch5_p17", 205.0, -3175.0, 84.0, 18.0, "one_way", 24),
                        new PlatformSpec("ch5_r3", 150.0, -3275.0, 46.0, 18.0, "one_way", 58),
                        new PlatformSpec("ch5_p18", 50.0, -3375.0, 84.0, 18.0, "ice", 24),
                        new PlatformSpec("ch5_p19", 205.0, -3575.0, 84.0, 18.0, "crumble", 24),
                        new PlatformSpec("ch5_p20", 50.0, -3775.0, 84.0, 18.0, "bounce", 26),
                        new PlatformSpec("ch5_p21", 205.0, -3980.0, 84.0, 18.0, "moving", 26),
                        new PlatformSpec("ch5_p22", 50.0, -4180.0, 86.0, 18.0, "ice", 28),
                        new PlatformSpec("ch5_p23", 200.0, -4375.0, 90.0, 18.0, "one_way", 28),
                        new PlatformSpec("ch5_p24", 90.0, -4560.0, 180.0, 22.0, "checkpoint", 50)
                        ),
                        230, 460),
                new ChapterSpec(
                        "ch6_dragon_peak", 6, "Đỉnh Long Vương", "Chương 6 • Trường thành thử thách — chậm đầu, khốc liệt về sau", 1,
                        360.0, 0.0, -5920.0, 180.0, -5920.0,
                        List.of(
                        new PlatformSpec("ch6_p0", 0.0, 0.0, 360.0, 24.0, "floor", 0),
                        new PlatformSpec("ch6_p1", 40.0, -140.0, 108.0, 18.0, "one_way", 14),
                        new PlatformSpec("ch6_p2", 205.0, -290.0, 104.0, 18.0, "one_way", 14),
                        new PlatformSpec("ch6_p3", 45.0, -450.0, 100.0, 18.0, "ice", 16),
                        new PlatformSpec("ch6_p4", 205.0, -620.0, 98.0, 18.0, "moving", 16),
                        new PlatformSpec("ch6_p5", 45.0, -795.0, 96.0, 18.0, "crumble", 18),
                        new PlatformSpec("ch6_p6", 205.0, -975.0, 94.0, 18.0, "one_way", 18),
                        new PlatformSpec("ch6_r1", 300.0, -1070.0, 46.0, 18.0, "one_way", 60),
                        new PlatformSpec("ch6_p7", 50.0, -1165.0, 92.0, 18.0, "bounce", 18),
                        new PlatformSpec("ch6_p8", 205.0, -1370.0, 90.0, 18.0, "ice", 20),
                        new PlatformSpec("ch6_p9", 45.0, -1570.0, 88.0, 18.0, "moving", 20),
                        new PlatformSpec("ch6_p10", 205.0, -1770.0, 86.0, 18.0, "crumble", 22),
                        new PlatformSpec("ch6_p11", 45.0, -1975.0, 86.0, 18.0, "ice", 22),
                        new PlatformSpec("ch6_p12", 205.0, -2180.0, 86.0, 18.0, "moving", 22),
                        new PlatformSpec("ch6_r2", 15.0, -2280.0, 46.0, 18.0, "crumble", 66),
                        new PlatformSpec("ch6_p13", 45.0, -2385.0, 84.0, 18.0, "bounce", 24),
                        new PlatformSpec("ch6_p14", 205.0, -2595.0, 84.0, 18.0, "crumble", 24),
                        new PlatformSpec("ch6_p15", 45.0, -2805.0, 84.0, 18.0, "ice", 24),
                        new PlatformSpec("ch6_p16", 205.0, -3015.0, 82.0, 18.0, "moving", 26),
                        new PlatformSpec("ch6_p17", 50.0, -3225.0, 82.0, 18.0, "crumble", 26),
                        new PlatformSpec("ch6_p18", 205.0, -3435.0, 80.0, 18.0, "ice", 28),
                        new PlatformSpec("ch6_r3", 152.0, -3540.0, 44.0, 18.0, "one_way", 74),
                        new PlatformSpec("ch6_p19", 45.0, -3645.0, 80.0, 18.0, "moving", 28),
                        new PlatformSpec("ch6_p20", 205.0, -3855.0, 80.0, 18.0, "bounce", 28),
                        new PlatformSpec("ch6_p21", 45.0, -4070.0, 78.0, 18.0, "crumble", 30),
                        new PlatformSpec("ch6_p22", 205.0, -4285.0, 78.0, 18.0, "ice", 30),
                        new PlatformSpec("ch6_p23", 45.0, -4500.0, 78.0, 18.0, "moving", 30),
                        new PlatformSpec("ch6_p24", 205.0, -4715.0, 78.0, 18.0, "crumble", 32),
                        new PlatformSpec("ch6_r4", 300.0, -4820.0, 44.0, 18.0, "ice", 82),
                        new PlatformSpec("ch6_p25", 45.0, -4925.0, 78.0, 18.0, "ice", 32),
                        new PlatformSpec("ch6_p26", 205.0, -5140.0, 78.0, 18.0, "bounce", 32),
                        new PlatformSpec("ch6_p27", 50.0, -5355.0, 80.0, 18.0, "crumble", 34),
                        new PlatformSpec("ch6_p28", 205.0, -5565.0, 82.0, 18.0, "moving", 34),
                        new PlatformSpec("ch6_p29", 60.0, -5750.0, 88.0, 18.0, "one_way", 36),
                        new PlatformSpec("ch6_p30", 90.0, -5920.0, 180.0, 22.0, "checkpoint", 70)
                        ),
                        320, 650)
        );
    }

    private List<SkinSpec> buildSkins() {
        return List.of(
                new SkinSpec("tbot_classic", "TBot Võ Đường", "Trang phục võ sinh tiêu chuẩn (Mặc định)", 0, "Mặc định", "none"),
                new SkinSpec("tbot_gold", "TBot Kim Đai", "Phiên bản ánh kim kỷ niệm (Chỉ ngoại hình)", 120, "Kim Đai", "sepia(0.6) saturate(1.8) brightness(1.08)"),
                new SkinSpec("tbot_shadow", "TBot Ảnh Vệ", "Phiên bản tím huyền bí (Chỉ ngoại hình)", 180, "Ảnh Vệ", "hue-rotate(220deg) saturate(1.3)")
        );
    }
}

```
 
### java/dto.java

```java file:java/dto.java
package com.dat.ai_receptionist_web.dto.Game;

import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/** DTOs for the climbing-tower run API (/api/v1/game). */
public final class GameRunDtos {
    private GameRunDtos() {}

    // ---- Catalog ----
    public record CatalogResponse(
            String catalogVersion,
            String catalogHash,
            List<ChapterSpec> chapters,
            List<SkinSpec> skins
    ) {}

    public record PlatformSpec(
            String id,
            double x,
            double y,
            double width,
            double height,
            String kind,
            int coinReward
    ) {}

    public record ChapterSpec(
            String id,
            int order,
            String name,
            String subtitle,
            int version,
            double worldWidth,
            double groundY,
            double summitY,
            double gateX,
            double gateY,
            List<PlatformSpec> platforms,
            int victoryCoins,
            int victoryExp
    ) {}

    public record SkinSpec(
            String id,
            String name,
            String desc,
            int costG,
            String badge,
            String filter
    ) {}

    // ---- Responses ----
    public record RunResponse(
            UUID runId,
            String chapterId,
            String catalogVersion,
            String status,
            String scene,
            long seed,
            double lastSafeX,
            double lastSafeY,
            double bestHeight,
            List<String> visitedPlatformIds,
            int revision,
            Instant startedAt
    ) {}

    public record ProgressResponse(
            UUID playerId,
            UUID tenantId,
            String catalogVersion,
            int coins,
            int diamonds,
            int exp,
            int level,
            List<String> unlockedChapterIds,
            List<String> completedChapterIds,
            List<String> ownedSkinIds,
            String activeSkinId,
            Map<String, Boolean> tutorialFlags,
            RunResponse activeRun,
            int revision
    ) {}

    public record CheckpointResponse(
            RunResponse run,
            int coinsDelta,
            int totalCoins
    ) {}

    public record CompleteRunResponse(
            boolean completed,
            int rewardCoins,
            int rewardExp,
            boolean leveledUp,
            String unlockedChapterId,
            ProgressResponse progress
    ) {}

    public record AbandonResponse(boolean abandoned) {}

    // ---- Requests ----
    public record StartRunRequest(String chapterId, String catalogVersion) {}

    public record RunEventInput(Integer seq, String eventType, Map<String, Object> payload) {}

    public record CheckpointRequest(
            Integer expectedRevision,
            List<String> platformIds,
            Double lastSafeX,
            Double lastSafeY,
            Double bestHeight,
            List<RunEventInput> events
    ) {}

    /** Summit completion. The server only accepts it when the run visited the whole route to the gate platform. */
    public record CompleteRunRequest(Integer expectedRevision) {}

    public record EquipSkinRequest(String skinId) {}

    public record TutorialFlagsRequest(Map<String, Boolean> flags) {}
}

```
 
### measure.mjs

```javascript file:measure.mjs
import { registerHooks } from 'node:module';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve as pathResolve } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
registerHooks({resolve(spec, ctx, next) {
  if (ctx.parentURL && /^\.\.?\//.test(spec)) {
    const url = new URL(spec, ctx.parentURL);
    const ts = new URL(url.href + '.ts');
    if (existsSync(fileURLToPath(ts))) return next(ts.href, ctx);
  }
  return next(spec, ctx);
}});
const base = pathToFileURL(pathResolve(process.argv[2] ?? '.') + '/');
const { CHAPTER_LIST } = await import(new URL('catalog/chapters.ts',base));
const V = await import(new URL('climbing/map-validator.ts',base));
const P = await import(new URL('climbing/physics.ts',base));
const {stepRise,createRiseState} = await import(new URL('climbing/hazard-rise.ts',base));
const inputs = {left:false,right:false,jumpHeld:false};
const mk=(platforms=[])=>({id:'probe', spawnX:13, spawnY:0, floorY:0, platforms, gate:{x:0,y:-9999,width:56,height:64}});
const values=[50,100,125,150,175,200,225,240,250,275,300];
function measure(gap,hold,bounce=false) {
  const level=mk([{id:'target',x:0,y:-gap,width:360},{id:'pad',x:0,y:0,width:360,type:bounce?'bounce':undefined}]);
  const world=P.createInitialClimbState(level,{viewportHeight:800});
  let n=0;
  if(bounce) {
    Object.assign(world.player,{grounded:false,groundedPlatformId:null,y:-0.1,vy:20});
    P.stepFixedTick(world,level,inputs);
  } else {
    Object.assign(world.player,{chargeMs: hold, charging:true});
  }
  for(;n<300;n++){
    const ev=P.stepFixedTick(world,level,{...inputs,right:true});
    if(ev.landed) return world.lastLandedPlatformId==='target'? [(n+1)/120,world.player.x-13]:null;
  }
  return null;
}
const env=values.map(g=>[g,...[100,550,700,850,950].map(h=>measure(g,h)),measure(g,950,true)]);
const statsVal=(x)=>x.length?[Math.min(...x),Math.max(...x),x.reduce((a,b)=>a+b,0)/x.length]:[];
const ranges=(ps)=>({dy:statsVal(ps.slice(1).map((p,i)=>ps[i].y-p.y)),cx:statsVal(ps.slice(1).map((p,i)=>Math.abs(ps[i].x+ps[i].width/2-p.x-p.width/2))),edge:statsVal(ps.slice(1).map((p,i)=>Math.max(0,p.x-ps[i].x-ps[i].width,ps[i].x-p.x-p.width)))});
const kinds=(ps,k)=>ps.reduce((m,p)=>(m[p[k]]=(m[p[k]]??0)+1,m),{});
const stats=CHAPTER_LIST.map(c=>({id:c.id,n:c.platforms.length,height:c.groundY-c.summitY,all:ranges(c.platforms),main:ranges(c.platforms.filter(p=>!p.route)),width: statsVal(c.platforms.filter(p=>p.kind!=='floor').map(p=>p.width)),kinds:kinds(c.platforms,'kind'),hazards:kinds(c.hazards??[],'type'),zones:kinds(c.zones??[],'type'),risky:c.platforms.filter(p=>p.route).length,rewards:[c.platforms.reduce((a,p)=>a+p.coinReward,0),c.victoryCoins,c.victoryExp]}));
const rush=[1,1.4].map(m=>{const s=createRiseState('RUSH',64,m);let n=0;while(!s.dead&&n<12000){stepRise(s,1/120,0);n++}return [m,n,n/120,s.spikeY]});
const decel=[1800,180].map(d=>{let x=0,v=112,n=0;while(v>0){v=Math.max(0,v-d/120);x+=v/120;n++}return [d,x,n]});
const verdicts=CHAPTER_LIST.map(c=>{const all=V.validateChapter(c);const safe=V.validateChapter({...c,platforms:c.platforms.filter(p=>!p.route)});return {id:c.id, all, safe}});
const out={env,stats,rush,decel,verdicts};
if(process.argv[3]) writeFileSync(process.argv[3],JSON.stringify(out,null,2));
console.log(JSON.stringify({...out,verdicts:verdicts.map(x=>[x.id,x.all.valid,x.safe.valid,x.all.issues,x.safe.issues])},null,1));

```
