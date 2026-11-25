# Concept Library — F.Learning Studio

Website tĩnh HTML/CSS/JavaScript, không cần cài dependency hay build.

## Các trang

- `/`: Concept Library (`index.html`), có tìm kiếm và lọc concept.
- `/clients/romaco/`: trang concept ROMACO (`clients/romaco/index.html`).

## Deploy lên Vercel

1. Chọn **Add New → Project** và import repo `Kahoi19/Kahoi19.github.io`.
2. Production Branch: `main`.
3. Giữ **Root Directory** ở gốc repo (`.`), **Framework Preset: Other**.
4. `vercel.json` đã đặt **Output Directory: .**, **Build Command** và **Install Command** trống. Không chọn riêng `clients/romaco`, vì sẽ mất trang thư viện.
5. Không cần biến môi trường. Bấm **Deploy**.

Sau khi deploy, kiểm tra cả `/` và `/clients/romaco/`. Không thêm rewrite tất cả URL về `index.html`: hai trang là các tài liệu HTML độc lập.

## Xem local

Tại gốc repo:

```sh
python3 -m http.server 8080 --bind 127.0.0.1
```

Mở http://127.0.0.1:8080/.

## Thêm concept

Thêm trang vào `clients/<ten-client>/index.html`, rồi thêm mục tương ứng vào mảng `CONCEPTS` trong `index.html`. Dùng đường dẫn từ gốc như `/clients/<ten-client>/`.

## Giới hạn

- Form ROMACO hiện là demo, chưa gửi dữ liệu tới email/API.
- Font, logo và ảnh từ nguồn bên ngoài cần Internet.
- Các trang là concept của F.Learning Studio, chưa phải website chính thức của khách hàng.
