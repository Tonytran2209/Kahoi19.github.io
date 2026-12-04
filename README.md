# Concept Library — F.Learning Studio

Thư viện concept riêng tư: tải file HTML qua giao diện và chia sẻ từng concept qua link. Frontend Vite + Supabase Auth/Postgres. Vercel chỉ phục vụ giao diện; nội dung HTML và metadata được bảo vệ bằng Row Level Security (RLS) trong database.

## Quyền sử dụng

- **Người có link:** xem đúng concept đang bật chia sẻ mà không cần tài khoản; không đọc được library.
- **Viewer:** không có quyền xem library hoặc mở concept qua ID; xem qua link chia sẻ giống người chưa đăng nhập.
- **Admin:** thêm concept, xem tất cả, bật/tắt link chia sẻ, nâng/hạ vai trò tài khoản khác. Không thể tự hạ quyền để tránh mất admin cuối cùng qua UI.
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

Library → bấm icon **Share** trên card concept → bật công tắc **Anyone with the link** trong popup → **Copy link**. Trang Admin chỉ còn form import concept HTML.

Người nhận mở `/?share=<token>` để xem đúng concept, không phải đăng nhập. Link dùng token ngẫu nhiên, khác ID concept. Library và danh sách link vẫn riêng tư, chỉ admin bật/tắt được chia sẻ. **Tắt chia sẻ bằng link** sẽ chặn các lần tải tiếp theo. Tắt rồi bật lại tạo token mới, link cũ mất hiệu lực. Nội dung đã tải về không thể thu hồi. Không đưa link vào danh mục công khai nếu muốn chỉ người nhận biết link.

Concept mới mặc định không có link chia sẻ. Không còn chức năng cấp quyền theo tài khoản, bảng grants hoặc giao diện phân quyền nâng cao.

Với database đang dùng bản cũ, chỉ chạy `supabase/link-sharing.sql` một lần; không chạy lại schema.sql. Migration cho project production đã được áp dụng khi triển khai tính năng.

## Sử dụng

### Thêm concept từ HTML

Admin → Quản trị → Thêm concept từ HTML → nhập tên/mô tả/ngành/trạng thái → chọn `.html` hoặc `.htm` (tối đa 2 MiB) → Thêm vào thư viện.

Metadata và nội dung được lưu nguyên tử: lỗi lưu HTML không tạo concept rỗng. Concept mới chỉ admin nhìn thấy cho đến khi bật chia sẻ bằng link.

File phải là HTML độc lập, có CSS/JS nhúng hoặc URL HTTPS tuyệt đối cho tài nguyên bên ngoài. Việc tải một HTML không tự tải các file ảnh/CSS/JS nằm cạnh nó. Base URL `about:srcdoc` giữ các link nội trang như `#discuss` trong demo, kể cả link được tạo bằng JavaScript. Các file ảnh/CSS/JS vẫn cần URL tuyệt đối để không phụ thuộc origin ứng dụng.

### Vai trò admin

Vai trò admin được quản lý trong Supabase, không còn giao diện quản lý tài khoản trong trang Admin. Admin có quyền với toàn bộ thư viện. Vai trò admin lưu ở database, không dùng localStorage làm nguồn phân quyền.

## Bảo vệ HTML

- Không có bucket công khai hay URL HTML tĩnh. Truy cập riêng tư dùng session và RLS; truy cập chia sẻ dùng RPC chỉ trả đúng concept của token đang hoạt động, không mở quyền SELECT anonymous trên thư viện.
- Viewer không thể tự sửa vai trò, thêm concept, liệt kê library hoặc đọc profile người khác.
- HTML hiển thị trong `iframe sandbox="allow-scripts allow-forms"`, không có `allow-same-origin`, popup hoặc top navigation. JavaScript concept vẫn chạy nhưng không đọc được DOM/localStorage/session của app. Điều này có thể hạn chế concept phụ thuộc cookie, popup, một số API hoặc CORS.
- Tắt JavaScript/ẩn giao diện không thể bỏ qua RLS.
- Chỉ `dist/` được deploy. Đường dẫn cũ `/clients/romaco/` mở màn hình ứng dụng; HTML gốc không còn được phục vụ từ đường dẫn cũ.
- `private/romaco.html` chỉ là mẫu đã từng công khai trong repo. Thư mục `private` không làm GitHub repo trở thành riêng tư. **Không commit concept bí mật vào repo công khai**; tải qua UI để lưu trong database. Lịch sử Git và các bản deploy cũ vẫn có bản ROMACO công khai, cần gỡ deployment cũ nếu muốn ngừng phục vụ bản đó.

## Triển khai Vercel

1. Import repo `Tonytran2209/Kahoi19.github.io`, Root Directory là gốc repo.
2. `vercel.json` dùng Vite, `npm run build`, Output Directory `dist`. Xóa override cũ `outputDirectory: .` và install/build command trống trong Project Settings nếu có.
3. Thêm `VITE_SUPABASE_URL` và `VITE_SUPABASE_PUBLISHABLE_KEY` trong Environment Variables, rồi build/deploy lại.
4. Cập nhật Authentication redirect URLs cho domain thực.
5. Kiểm tra với admin, viewer và tab ẩn danh qua link chia sẻ. Không phục vụ thư mục gốc bằng static server để dùng production.

Không dùng GitHub Pages để tự động xuất toàn bộ repo. Nếu tự triển khai static hosting khác, chỉ phát hành nội dung của `dist/` sau `npm run build`.

## Kiểm thử

```sh
npm ci
npm run build
npm test
npm run preview
```

Bộ test chạy PostgreSQL thực qua PGlite với schema giả lập tối thiểu `auth.users/auth.uid()`, áp dụng SQL của project và kiểm tra truy cập ẩn danh, chặn viewer đọc library, chặn tự nâng quyền, cấp/hạ admin, thu hồi link và rollback giao dịch. Đây không thay thế kiểm thử email/session trên project Supabase thực.

## Cấu trúc

- `src/app.js`: đăng nhập, khôi phục mật khẩu, thư viện, quản trị, viewer.
- `src/security.js`: kiểm tra file và chuẩn bị HTML cách ly.
- `src/style.css`: giao diện responsive theo màu F.Learning.
- `supabase/schema.sql`: bảng, policies và RPC.
- `private/romaco.html`: mẫu ROMACO để admin nhập lại bằng UI, không xuất bản trong build.
- `tests/access.test.js`: kiểm thử phân quyền và đầu ra.

## Nâng cấp từ phiên bản phân quyền theo tài khoản

Sau khi cập nhật frontend, chạy `supabase/remove-account-grants.sql` một lần. Script chuyển quyền SELECT nội bộ về admin và xóa bảng grants cũ; concept, HTML, tài khoản và link chia sẻ được giữ nguyên. Fresh install chỉ cần schema.sql và link-sharing.sql, không cần script nâng cấp này.

## Giao diện và preview

Giao diện ứng dụng sử dụng tiếng Anh. Link `/?share=<token>` hiển thị concept toàn màn hình trình duyệt, không có thanh điều hướng hoặc khung của Library; nội dung vẫn được cách ly để bảo vệ tài khoản quản trị.

Card trong Library tự hiển thị preview thu nhỏ từ HTML đã lưu. Preview được tải khi card gần xuất hiện trên màn hình, không cần bật chia sẻ hoặc tải lại concept. JavaScript và form bị tắt trong thumbnail; tài nguyên ngoài vẫn cần URL tuyệt đối. Preview dùng quyền đọc của admin và được xóa khỏi bộ nhớ ứng dụng khi đăng xuất.
