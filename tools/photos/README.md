# Bộ công cụ chụp ảnh

Tự mở game, tự sút, rồi chụp đúng từng khoảnh khắc. Dùng để kiểm tra hình ảnh trước và sau khi sửa mà không cần ngồi chơi.

```bash
npm run photos
```

Ảnh nằm trong `photos/` (không đưa lên git). Mở các file `sheet-*.png` trước: mỗi file xếp mọi ảnh của một cảnh cạnh nhau.

## Tùy chọn

```bash
npm run photos -- goal save --device tv,phone --stadium san-siro --keeper charizard
```

| Tùy chọn | Giá trị | Mặc định |
|---|---|---|
| tên cảnh | `menu` `settings` `aim` `goal` `save` `solo` `training` | tất cả |
| `--device` | `desktop` `tv` `phone` `landscape` | `desktop,tv` |
| `--stadium` | `arena` `san-siro` `stamford-bridge` `home-ground` | `stamford-bridge` |
| `--keeper` | `human` `charizard` `gengar`… | `human` |
| `--out` | thư mục lưu ảnh | `photos` |

`--stadium` và `--keeper` chỉ áp dụng cho `aim`, `goal` và `save`.

## Cài lần đầu

Cần Playwright. Nó không nằm trong `package.json` vì khá nặng và game không dùng tới.

```bash
npm install --no-save --no-package-lock playwright
```

```bash
npx playwright install chromium
```

## Kết quả

- `ok`: chụp xong, không có lỗi trong trình duyệt.
- `FAIL`: có lỗi JavaScript hoặc shader, cảnh không chạy hết, hoặc cú sút không ra kết quả mong muốn. Lệnh kết thúc với mã lỗi 1.

"ok" không có nghĩa là hình đẹp. Vẫn phải có người, hoặc một agent phản biện, xem ảnh.

## Cách hoạt động

- `clock.mjs` thay đồng hồ của trang: thời gian chỉ trôi khi gọi `step(giây)`. Vì vậy ảnh luôn đúng khoảnh khắc, dù máy chậm.
- `scenes.mjs` mô tả từng cảnh. Muốn thêm cảnh mới thì thêm một mục ở đây.
- `run.mjs` mở máy chủ riêng, chụp ảnh và kiểm tra lỗi.

## Giới hạn

- Hình được dựng bằng phần mềm nên chậm. **Không dùng công cụ này để đo tốc độ khung hình.**
- Đây là Chromium mới, không phải trình duyệt của TV LG đời cũ. Vẫn phải thử trên TV thật.
- `save` đã thử với thủ môn người và Charizard. Thủ môn khác có thể cần thêm bộ số trong `DICE` (`run.mjs`).
