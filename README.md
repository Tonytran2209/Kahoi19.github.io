# Concept Library — F.Learning Studio

Thư viện concept riêng tư: tải file HTML qua giao diện và phân quyền xem theo từng tài khoản. Frontend Vite + Supabase Auth/Postgres. Vercel chỉ phục vụ giao diện; nội dung HTML và metadata được bảo vệ bằng Row Level Security (RLS) trong database.

## Quyền sử dụng

- **Chưa đăng nhập:** chỉ thấy màn hình đăng nhập/đăng ký, không đọc được danh sách hoặc HTML qua API.
- **Viewer:** chỉ thấy và mở concept được admin cấp quyền. Biết UUID hoặc URL không đủ để mở concept khác.
- **Admin:** thêm concept, xem tất cả, cấp/thu hồi quyền theo concept, nâng/hạ vai trò tài khoản khác. Không thể tự hạ quyền để tránh mất admin cuối cùng qua UI.
- Đăng ký mới luôn tạo vai trò `viewer`. Metadata người dùng không quyết định vai trò.

## Cấu hình lần đầu

1. Tạo project Supabase. Trong SQL Editor chạy **toàn bộ** `supabase/schema.sql`, sau đó `supabase/link-sharing.sql`, mỗi file một lần. File này tạo bảng, trigger tài khoản, policies và RPC giao dịch. Không chạy lại trên schema đã tồn tại.
2. Trong Authentication → URL Configuration, đặt Site URL là domain production, thêm các Redirect URL hợp lệ (domain production và `http://localhost:5173/`, `http://localhost:5173/?recovery=1` khi phát triển). Bật email/password và email signup; nên giữ xác nhận email. Thiết lập SMTP cho email xác nhận/khôi phục khi vận hành production.
3. Sao chép `.env.example` thành `.env`, điền Project URL và **publishable key** (hoặc legacy anon key). Không đưa secret/service-role key vào biến `VITE_*`: các biến này công khai trong bundle.
4. `npm ci` rồi `npm run dev`. Tạo tài khoản của bạn qua màn hình đăng ký và xác nhận email.
5. Tạo admin đầu tiên bằng SQL Editor, thay email sau bằng email thực của bạn:

   ```sql
   update public.profiles set role = 'admin'
   where id = (select id from auth.users where lower(email) = lower('your-admin@example.com'));
   ```

6. Đăng xuất/đăng nhập lại. Mở **Quản trị** để tải HTML lên và quản lý quyền.
7. Bản ROMACO cũ được giữ làm mẫu trong `private/romaco.html`. Chọn file này trong giao diện để nhập vào database; tên concept ROMACO, ngành Pharma & Industrial. File mẫu không được đưa vào `dist`.

Không cần service-role key hay backend Node riêng cho ứng dụng. Các quyền ghi admin được kiểm tra bên trong RPC/database, không phụ thuộc nút ẩn ở frontend.

## Chia sẻ bằng link (không cần tài khoản)

Admin → Quản trị → **Chia sẻ bằng link** → chọn concept → **Bật chia sẻ bằng link** → **Sao chép link**.

Người nhận mở `/?share=<token>` để xem đúng concept, không phải đăng nhập. Link dùng token ngẫu nhiên, khác ID concept. Library và danh sách link vẫn riêng tư, chỉ admin bật/tắt được chia sẻ. **Tắt chia sẻ bằng link** sẽ chặn các lần tải tiếp theo. Tắt rồi bật lại tạo token mới, link cũ mất hiệu lực. Nội dung đã tải về không thể thu hồi. Không đưa link vào danh mục công khai nếu muốn chỉ người nhận biết link.

Concept mới mặc định không có link chia sẻ. Quyền tài khoản cũ vẫn được giữ trong mục **Phân quyền tài khoản nâng cao**, không cần sử dụng khi chỉ muốn gửi demo bằng link.

Với database đang dùng bản cũ, chỉ chạy `supabase/link-sharing.sql` một lần; không chạy lại schema.sql. Migration cho project production đã được áp dụng khi triển khai tính năng.

## Sử dụng

### Thêm concept từ HTML

Admin → Quản trị → Thêm concept từ HTML → nhập tên/mô tả/ngành/trạng thái → chọn `.html` hoặc `.htm` (tối đa 2 MiB) → Thêm vào thư viện.

Metadata và nội dung được lưu nguyên tử: lỗi lưu HTML không tạo concept rỗng. Concept mới chỉ admin nhìn thấy cho đến khi cấp quyền.

File phải là HTML độc lập, có CSS/JS nhúng hoặc URL HTTPS tuyệt đối cho tài nguyên bên ngoài. Việc tải một HTML không tự tải các file ảnh/CSS/JS nằm cạnh nó. Các đường dẫn tương đối bị chuyển sang origin không tồn tại để tránh vô tình trỏ vào origin ứng dụng.

### Cấp quyền xem

Người nhận tạo tài khoản và xác nhận email trước. Admin chọn concept, chọn email → Cấp quyền xem. Dùng liên kết **Xem concept** (`/?concept=<uuid>`) để chia sẻ. Người chưa đăng nhập phải đăng nhập; tài khoản không có quyền sẽ thấy thông báo từ chối. Có thể cấp cùng concept cho nhiều người hoặc một người nhiều concept.

Thu hồi bằng nút **Thu hồi**. Các lần đọc tiếp theo bị từ chối ngay ở database. Nội dung đã tải về/đang mở không thể thu hồi từ bộ nhớ người nhận; quyền xem không phải chống sao chép. Tab được kiểm tra lại khi người dùng quay lại.

### Vai trò admin

Trong Quản trị → Tài khoản và vai trò, cấp quyền admin hoặc chuyển admin khác về viewer. Admin có quyền với toàn bộ thư viện. Vai trò và grants lưu ở database, không dùng localStorage làm nguồn phân quyền.

## Bảo vệ HTML

- Không có bucket công khai hay URL HTML tĩnh. Truy cập riêng tư dùng session và RLS; truy cập chia sẻ dùng RPC chỉ trả đúng concept của token đang hoạt động, không mở quyền SELECT anonymous trên thư viện.
- Viewer không thể tự cấp grants, sửa vai trò, thêm concept hoặc đọc profile người khác.
- HTML hiển thị trong `iframe sandbox="allow-scripts allow-forms"`, không có `allow-same-origin`, popup hoặc top navigation. JavaScript concept vẫn chạy nhưng không đọc được DOM/localStorage/session của app. Điều này có thể hạn chế concept phụ thuộc cookie, popup, một số API hoặc CORS.
- Tắt JavaScript/ẩn giao diện không thể bỏ qua RLS.
- Chỉ `dist/` được deploy. Đường dẫn cũ `/clients/romaco/` mở màn hình ứng dụng; HTML gốc không còn được phục vụ từ đường dẫn cũ.
- `private/romaco.html` chỉ là mẫu đã từng công khai trong repo. Thư mục `private` không làm GitHub repo trở thành riêng tư. **Không commit concept bí mật vào repo công khai**; tải qua UI để lưu trong database. Lịch sử Git và các bản deploy cũ vẫn có bản ROMACO công khai, cần gỡ deployment cũ nếu muốn ngừng phục vụ bản đó.

## Triển khai Vercel

1. Import repo `Tonytran2209/Kahoi19.github.io`, Root Directory là gốc repo.
2. `vercel.json` dùng Vite, `npm run build`, Output Directory `dist`. Xóa override cũ `outputDirectory: .` và install/build command trống trong Project Settings nếu có.
3. Thêm `VITE_SUPABASE_URL` và `VITE_SUPABASE_PUBLISHABLE_KEY` trong Environment Variables, rồi build/deploy lại.
4. Cập nhật Authentication redirect URLs cho domain thực.
5. Kiểm tra với admin, viewer được cấp quyền, viewer chưa được cấp quyền và tab ẩn danh. Không phục vụ thư mục gốc bằng static server để dùng production.

Không dùng GitHub Pages để tự động xuất toàn bộ repo. Nếu tự triển khai static hosting khác, chỉ phát hành nội dung của `dist/` sau `npm run build`.

## Kiểm thử

```sh
npm ci
npm run build
npm test
npm run preview
```

Bộ test chạy PostgreSQL thực qua PGlite với schema giả lập tối thiểu `auth.users/auth.uid()`, áp dụng SQL của project và kiểm tra truy cập ẩn danh, grants giữa hai viewer, chặn tự nâng quyền, cấp/hạ admin, thu hồi quyền và rollback giao dịch. Đây không thay thế kiểm thử email/session trên project Supabase thực.

## Cấu trúc

- `src/app.js`: đăng nhập, khôi phục mật khẩu, thư viện, quản trị, viewer.
- `src/security.js`: kiểm tra file và chuẩn bị HTML cách ly.
- `src/style.css`: giao diện responsive theo màu F.Learning.
- `supabase/schema.sql`: bảng, policies và RPC.
- `private/romaco.html`: mẫu ROMACO để admin nhập lại bằng UI, không xuất bản trong build.
- `tests/access.test.js`: kiểm thử phân quyền và đầu ra.
