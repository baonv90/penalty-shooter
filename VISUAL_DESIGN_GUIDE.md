# Hướng dẫn thiết kế hình ảnh và kiến trúc cho mini game 3D

Tài liệu này rút ra từ đợt nâng cấp hình ảnh của Penalty Shootout (React + Three.js, chạy cả trên TV LG đời cũ).
Phần 1–6 dùng lại được cho dự án khác. Phần 7 là lộ trình học. Phần 8 là bản đồ mã nguồn của dự án này.

Xem thêm: `MINI_GAME_KNOWLEDGE.md` (vật lý, sân, nhân vật) và `CLAUDE.md` (kiến trúc).

## 1. Năm nguyên tắc

1. **Mỗi khoảnh khắc chỉ có một ngôi sao.** Lúc ngắm là bóng và khung thành, lúc ghi bàn là cầu thủ, lúc thắng là người thắng. Mọi thứ khác phải lùi lại.
2. **Độ tương phản là ngân sách.** Dùng nó ở nơi người chơi cần nhìn. Vùng sau khung thành ở đây tối và không có chữ, vì lưới, bóng và thủ môn đều nằm trước nó.
3. **Mỗi sự kiện cần một chuỗi phản ứng**, cách nhau 50–300 ms, không nổ ra cùng lúc.
4. **Một ngôn ngữ hình ảnh cho toàn bộ game.** Menu, tỉ số, hộp thoại và chuyển cảnh dùng chung màu, chữ, góc nghiêng và kiểu chuyển động.
5. **Ánh sáng và camera nâng chất lượng rẻ hơn thêm chi tiết.** Hãy sửa hai thứ này trước khi thêm đa giác hay texture.

## 2. Hệ thống thiết kế

Chọn một câu mô tả phong cách rồi dùng nó để quyết định mọi thứ. Ở đây là: *"truyền hình trực tiếp + low-poly điện ảnh"*.

| Thành phần | Giá trị | Dùng cho |
|---|---|---|
| Mực (nền) | `#07141c` | Panel, chuyển cảnh |
| Giấy | `#f4f8f5` | Chữ chính, panel đang chọn |
| Xanh bạc hà | `#5df2a5` | Tốt, đang chọn, nút chính |
| Hổ phách | `#ffc94d` | Gần đúng, điểm thưởng |
| San hô | `#ff6259` | Hỏng, trượt |
| Chữ tiêu đề | Barlow Condensed 800 nghiêng | Tỉ số, biển kết quả, nút |
| Chữ nội dung | Barlow 500/700 | Nhãn, mô tả |
| Góc nghiêng | −14° | Mọi panel, vạch và chuyển cảnh |

Quy tắc:

- **Một màu, một nghĩa.** Xanh bạc hà luôn là "tốt" hoặc "đang chọn", không bao giờ để trang trí.
- **Cỡ chữ cho TV:** nội dung có ích từ 18–20 px, lời nhắc 24 px ở độ phân giải 720p. Người xem ngồi cách 3 mét.
- **Không dùng emoji làm biểu tượng.** Mỗi thiết bị vẽ emoji một kiểu. Dùng một bộ icon phẳng (`KeeperIcon.tsx`).
- **Điều khiển phải hợp với remote.** Nút trái/phải (stepper) dễ bấm hơn danh sách thả xuống.
- Đặt giá trị vào biến CSS (`--good`, `--display`…), không viết mã màu rải rác.

## 3. Chuyển động

### Chuỗi phản ứng khi ghi bàn

| Thời điểm | Phản ứng |
|---|---|
| 0 ms | Bóng chạm lưới, lưới gợn sóng, camera rung nhẹ, âm thanh |
| 0–150 ms | Biển "GOAL!" trượt vào, pháo giấy, bảng LED đổi nội dung |
| 300 ms | Tỉ số và ô lượt sút đổi, con số nảy lên |
| 300–900 ms | Khán giả giơ tay từng hàng, thủ môn gục đầu |
| ~900 ms | Cầu thủ quay về phía camera ăn mừng, camera lượn sang bên |
| 1300 ms | Chuyển cảnh có nhãn sang quay chậm |

Nếu tất cả nổ ra ở 0 ms, người chơi chỉ thấy lộn xộn.

### Quy tắc

- **Camera dùng lò xo tắt dần tới hạn** (`springTowards`): đổi mục tiêu lúc nào cũng được, không giật và không vọt quá, ở mọi tốc độ khung hình. Đừng dùng `lerp(a, b, 0.1)` mỗi khung, vì tốc độ sẽ đổi theo fps.
- **Làm mượt theo thời gian:** `1 - Math.exp(-delta * k)`.
- **Tăng nhanh, giảm chậm.** Đám đông bùng lên trong khoảng 0,2 giây và lắng xuống trong vài giây.
- **Rung camera bằng tổng các sóng sin**, biên độ bình phương. Nhiễu ngẫu nhiên mỗi khung trông như lỗi.
- **Cắt cảnh phải được che và có nhãn** ("BAO TO SHOOT", "REPLAY"). Đổi trạng thái khi màn hình đã bị che kín.
- **Tôn trọng `prefers-reduced-motion`:** bỏ rung, bỏ lượn, giữ thông tin.

## 4. Ánh sáng, màu và chất liệu

- **Mỗi bối cảnh một thời điểm trong ngày.** `src/constants/looks.ts` giữ trời, đèn chính, đèn phụ, viền sáng, sương, độ phơi sáng và màu cỏ ở một chỗ. Muốn đổi không khí thì chỉ sửa một dòng dữ liệu.
- **Ba loại đèn:** đèn chính tạo khối, đèn bán cầu cho bóng đổ có màu, đèn viền tách nhân vật khỏi nền.
- **Nền luôn tối hơn nhân vật.** Khán giả và khung cảnh được nhân với hệ số 0,4–0,8.
- **Bóng tiếp xúc dưới chân** là thứ rẻ nhất giúp nhân vật "đứng" trên mặt đất.
- **Thêm độ mòn có lý do:** cỏ mòn ở chấm phạt đền và trước khung thành, không rải nhiễu khắp nơi.
- **Texture lặp lại cần mipmap và tương phản thấp**, nếu không sẽ lấm tấm khi nhìn từ xa.

## 5. Kiến trúc

- **Tách luật chơi khỏi hình ảnh.** Luật và mô phỏng là hàm thuần, kiểm thử được bằng Node. Phần hình ảnh chỉ đọc trạng thái, không quyết định kết quả.
- **Một máy trạng thái cho mỗi lượt chơi:** `aiming → height → timing → shooting → result → (replay)`. Mọi chế độ chơi dùng chung `useShotCycle`.
- **React lo giao diện, Three.js lo vòng lặp khung hình.** Đừng gọi `setState` ở mỗi khung.
- **Mỗi hiệu ứng là một module nhỏ** với cùng hình dạng: `createX(...)` trả về `{ group, update(delta, …) }`. Thêm hay bỏ một hiệu ứng không làm hỏng phần khác.
- **"Đạo diễn" nhận tín hiệu, không nhận lệnh.** `cameraDirector` được báo chuyện gì đang xảy ra rồi tự chọn khung hình.
- **Tham số nghệ thuật là dữ liệu.** Người thiết kế sửa `looks.ts` mà không cần đọc mã dựng hình.
- **Hiện kết quả trước khi ghi sổ.** `liveShot` cho tỉ số đổi ngay, còn lượt sút được ghi khi cảnh kết thúc.

## 6. Hiệu năng và kiểm thử

### Ngân sách cho TV

- TV yếu thường nghẽn ở **số điểm ảnh phải tô**, không phải số tam giác. Đợt này số tam giác gần như không đổi nhưng thời gian khung hình ban đầu tăng hơn 50%.
- **Đo trước, cắt sau.** Tắt thử từng shader và đo lại. Ba thứ tốn nhất là:
  1. Lọc bất đẳng hướng (anisotropy) trên cỏ và bảng LED → đặt bằng 1 trên TV.
  2. Bầu trời vẽ kín màn hình rồi bị khán đài che → vẽ sau cùng, chỉ ở chỗ còn trống.
  3. Các lớp trong suốt lớn (tia đèn pha) → bỏ trên TV.
- Thay `exp()` bằng `1 / (1 + d + d²/2)` khi hình gần như giống nhau.
- **Để GPU làm chuyển động:** khán giả và lưới chạy trong vertex shader, CPU chỉ gửi vài con số.
- Hàng khán giả ở xa có thể là ảnh vẽ sẵn: một lệnh vẽ thay cho hàng trăm mô hình.

### Bẫy đã gặp

| Bẫy | Hậu quả | Cách tránh |
|---|---|---|
| `smoothstep(a, b, x)` với a > b | Không xác định trong GLSL, chữ biến mất | Dùng `1.0 - smoothstep(b, a, x)` |
| `abs(position.x)` trong vertex shader của mặt phẳng 4 đỉnh | Mọi điểm ảnh nhận cùng một giá trị | Tính `abs` trong fragment shader |
| Hiệu ứng hạt không được xóa khi quay chậm | Lửa rời khỏi bóng | Xóa khi vào cảnh mới |
| Chỉ kiểm tra bản máy tính | Menu TV mất mặt đất phía xa | Chụp cả hai chế độ |
| Đo hiệu năng khi máy đang chạy việc khác | Số liệu sai | Đo xen kẽ bản cũ và mới |

### Quy trình "chụp – phê bình – sửa"

1. Điều khiển đồng hồ của game để chụp đúng từng khoảnh khắc: ngắm, sút, ghi bàn, cứu thua, quay chậm, thắng. Lệnh `npm run photos` làm việc này (xem `tools/photos/README.md`).
2. Xếp ảnh thành một bảng. Lỗi nhịp điệu và lỗi bố cục hiện ra ngay.
3. Nhờ một người **không viết mã** chấm theo tiêu chí cố định: bố cục, ánh sáng, chất liệu, chuyển động, phản hồi khi ngắm, HUD, menu, tổng thể. Điểm đạt là 8/10.
4. Tách góp ý thành **bắt buộc** và **nên có**. Sửa hết phần bắt buộc rồi chấm lại.
5. Dừng khi mọi tiêu chí đạt, không dừng khi hết ý tưởng.

Kết quả của dự án này: vòng 1 đạt 2/8, vòng 2 đạt 6/8, vòng 3 đạt 8/8.

### Danh sách kiểm tra trước khi phát hành

- [ ] Nheo mắt nhìn ảnh chụp: có thấy ngay ngôi sao của cảnh không?
- [ ] Đọc được mọi chữ từ khoảng cách 3 mét?
- [ ] Mỗi sự kiện có hình, tiếng và chuyển động, lệch nhịp nhau?
- [ ] Không có cú cắt cảnh nào trần trụi?
- [ ] Đã chụp máy tính, TV, điện thoại dọc và ngang?
- [ ] Đã thử chế độ giảm chuyển động?
- [ ] Đã đo khung hình trên thiết bị thật yếu nhất?

## 7. Mục tiêu học tập

| Bậc | Mục tiêu | Bài tập trên chính game này | Nguồn |
|---|---|---|---|
| 1. Cảm giác game | Hiểu vì sao phản hồi quan trọng hơn chi tiết | Đổi `SCORE_DELAY` thành 0 rồi 800 ms và so sánh | Sách *Game Feel* (Steve Swink); bài nói *Juice it or lose it* |
| 2. Chuyển động | Phân biệt lerp, easing và lò xo | Đổi `smoothTime` trong `cameraDirector.ts` và ghi lại cảm giác | 12 nguyên lý hoạt hình Disney; bài GDC *Juicing Your Cameras With Math* (Squirrel Eiserloh) |
| 3. Ánh sáng | Dựng một không khí chỉ bằng ba đèn | Tạo một "look" sân mưa đêm trong `looks.ts` | [Three.js manual](https://threejs.org/manual/) |
| 4. Bố cục, giao diện | Thứ bậc thị giác, một ngôn ngữ thiết kế | Thiết kế lại một panel mà không thêm màu mới | Sách *Refactoring UI* |
| 5. Kiến trúc | State machine, game loop, tách mô phỏng và hình ảnh | Thêm một hiệu ứng mới mà chỉ sửa một dòng ở nơi gọi | [Game Programming Patterns](https://gameprogrammingpatterns.com/); [Fix Your Timestep!](https://gafferongames.com/post/fix_your_timestep/) |
| 6. Shader | Viết chuyển động trên GPU | Đổi độ tắt dần của lưới trong `goalNet.ts` | [The Book of Shaders](https://thebookofshaders.com/) |
| 7. Hiệu năng | Đọc được ngân sách khung hình | Bật chi tiết khung hình trong Settings và tìm thứ tốn nhất | [WebGL best practices](https://developer.mozilla.org/en-US/docs/Web/API/WebGL_API/WebGL_best_practices) |

Thứ tự nên học: 1 → 2 → 4 → 3 → 5 → 7 → 6. Bốn bậc đầu thay đổi cảm nhận của người chơi nhiều nhất.

## 8. Bản đồ mã nguồn

| Muốn đổi | Sửa ở |
|---|---|
| Không khí của một sân | `src/constants/looks.ts` |
| Trời, đèn, bóng đổ | `src/visuals/atmosphere.ts`, `sky.ts` |
| Cỏ | `src/visuals/turf.ts` |
| Góc máy, rung, cảnh kết | `src/visuals/cameraDirector.ts` |
| Hướng dẫn ngắm | `src/visuals/aimGuide.ts` |
| Lưới, pháo giấy, vệt bóng | `src/visuals/goalNet.ts`, `particles.ts`, `ballTrail.ts` |
| Bảng LED, đèn pha | `src/visuals/venueLights.ts` |
| Khán giả | `src/utils/models.ts`, `src/visuals/crowdStrips.ts` |
| Nhịp của một lượt sút | `src/hooks/useShotCycle.ts` |
| Ăn mừng, thất vọng | `src/characters/player.js`, `src/utils/playerAnimation.ts` |
| HUD, hộp thoại, chuyển cảnh | `src/styles/hud.css`, `src/components/ShotOverlays.tsx` |
| Menu, cài đặt | `src/styles/menu.css`, `src/components/Settings.tsx` |
