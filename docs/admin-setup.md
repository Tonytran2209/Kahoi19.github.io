# Tạo admin cho Concept Library

Website: https://preview.flearningstudio.com

Supabase project: `flearning-concept-library` — `ayowtxwbvaibqyynrbiu`, organization `tony@bon.cx's Org`, region Singapore.

Đã hoàn tất: database, RLS, RPC, dữ liệu mẫu ROMACO, hai biến môi trường production trên Vercel và redeploy. Chưa tạo tài khoản admin hoặc mật khẩu. Không cần chạy lại schema.

## 1. Cấu hình URL cho Auth

Công cụ Supabase hiện có không hỗ trợ sửa Auth URL Configuration. Bạn cần thiết lập một lần tại:

https://supabase.com/dashboard/project/ayowtxwbvaibqyynrbiu/auth/url-configuration

- Site URL: `https://preview.flearningstudio.com`
- Redirect URLs: thêm `https://preview.flearningstudio.com/` và `https://preview.flearningstudio.com/?recovery=1`.
- Lưu cấu hình.

Việc này giúp email xác nhận và liên kết quên mật khẩu trở lại đúng website. Không dùng wildcard cho domain không kiểm soát.

## 2. Tự tạo tài khoản và mật khẩu

Mở https://supabase.com/dashboard/project/ayowtxwbvaibqyynrbiu/auth/users

Chọn **Add user → Create new user**, nhập email bạn muốn dùng và tự đặt mật khẩu mạnh, riêng cho Concept Library. Bật **Auto Confirm User** nếu biểu mẫu có tùy chọn này rồi tạo tài khoản. Đây là email/password cho website, khác tài khoản đăng nhập dashboard Supabase và khác database password.

Nếu chọn tạo tài khoản qua nút **Tạo tài khoản** trên website thay vì dashboard, bạn cần xác nhận email trước bước tiếp theo. Với người dùng ngoài organization, hãy cấu hình SMTP để gửi email.

## 3. Cấp vai trò admin đầu tiên

Mở SQL Editor:

https://supabase.com/dashboard/project/ayowtxwbvaibqyynrbiu/sql/new

Thay `EMAIL_CUA_BAN` bằng đúng email vừa tạo rồi chạy:

```sql
update public.profiles p
set role = 'admin'
from auth.users u
where p.id = u.id
  and lower(u.email) = lower('EMAIL_CUA_BAN')
  and u.email_confirmed_at is not null
returning p.email, p.role;
```

Kết quả cần có đúng một dòng, email của bạn và `role = admin`. Nếu không có dòng nào, kiểm tra email và trạng thái xác nhận trong Authentication → Users. Không tạo lại bảng hoặc sửa policies để giải quyết việc này.

## 4. Đăng nhập và sử dụng

Mở https://preview.flearningstudio.com, đăng nhập bằng email/password vừa tạo. Nếu đang đăng nhập từ trước, đăng xuất rồi đăng nhập lại.

Bạn sẽ thấy nút **Quản trị**, concept ROMACO và các chức năng tải HTML, bật/tắt và sao chép link chia sẻ trực tiếp trên từng card trong Library. Trang Admin chỉ dùng để import HTML. Người nhận chỉ cần link, không cần tài khoản. Library chỉ dành cho admin.

## 5. Email xác nhận và quên mật khẩu

Để vận hành email cho khách hàng, cấu hình SMTP của tổ chức tại phần Authentication → Email/SMTP Settings trong project. Các công cụ đã kết nối chưa hỗ trợ cấu hình SMTP hoặc Auth URLs, nên hai phần này cần bạn nhập qua dashboard. Không gửi SMTP password, mật khẩu website hoặc service-role key vào chat.

Tài liệu Supabase: https://supabase.com/docs/guides/auth/auth-smtp

## Kết quả kiểm tra

- Database hosted: kiểm tra library chỉ dành cho admin, link chia sẻ công khai và anonymous và chặn tự nâng quyền/thêm concept trái phép đều đạt. Tài khoản kiểm thử được rollback, không để lại người dùng test.
- Supabase issues: security/performance/health kiểm tra đầy đủ, không còn issue mức warning trở lên.
- Vercel production deployment đã READY với hai biến `VITE_SUPABASE_URL` và `VITE_SUPABASE_PUBLISHABLE_KEY`.
- Chưa kiểm thử đăng nhập bằng tài khoản người dùng thật: bạn sẽ tự tạo mật khẩu theo các bước trên.
