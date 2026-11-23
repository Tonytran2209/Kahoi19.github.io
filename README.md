# ROMACO concept website

Website tĩnh HTML/CSS/JavaScript, mã nguồn tại `clients/romaco/index.html`.

## Deploy lên Vercel

1. Trong Vercel, chọn **Add New → Project** và import `Tonytran2209/Kahoi19.github.io`.
2. Chọn nhánh production `main`, giữ **Root Directory** ở gốc repo (`.`).
3. Framework Preset: **Other**. File `vercel.json` đã cấu hình không chạy install/build và dùng Output Directory `clients/romaco`.
4. Chọn **Deploy**. Không cần biến môi trường.

Trang chính được phục vụ tại `/`. Đường dẫn `/clients/romaco/` và các đường dẫn bên trong được chuyển hướng về đường dẫn tương ứng tại gốc.

## Xem trên máy

```sh
python3 -m http.server 8000 --directory clients/romaco
```

Mở http://localhost:8000.

## Giới hạn hiện tại

- Form liên hệ là demo, chưa kết nối email/API và không gửi dữ liệu.
- Ảnh sản phẩm tải từ website ROMACO, cần kết nối Internet và phụ thuộc nguồn bên ngoài.
- Đây là concept mockup của F.Learning Studio, chưa được ROMACO phê duyệt; thông tin này đã có trên trang.
