# Hướng Dẫn Deploy Miễn Phí (1 Phút Có Link Gửi Khách)

Thư mục **`D:\PhotoBookingWeb\dist`** đã được đóng gói hoàn chỉnh thành website tĩnh (HTML/CSS/JS thuần + ảnh WebP nén nhẹ + file `data.json` + cấu hình route `/admin`), **không bị ngủ đông (sleep)** và tải cực nhanh trên điện thoại tại Việt Nam.

---

## Cách 1: Cloudflare Pages Direct Upload (Khuyên dùng — Nhanh nhất tại VN, không giới hạn băng thông)
1. Truy cập https://dash.cloudflare.com → đăng nhập tài khoản miễn phí.
2. Vào **Workers & Pages** → **Create** → chọn tab **Pages** → **Upload assets**.
3. Đặt tên dự án (ví dụ: `mauphim-studio`).
4. Kéo thả toàn bộ thư mục **`D:\PhotoBookingWeb\dist`** vào khung tải lên.
5. Bấm **Deploy site**. Bạn sẽ nhận ngay link `https://mauphim-studio.pages.dev` (hỗ trợ cả `/admin`).

---

## Cách 2: Netlify Drop (Siêu nhanh, không cần Git)
1. Truy cập https://app.netlify.com/drop
2. Kéo thả nguyên thư mục **`D:\PhotoBookingWeb\dist`** vào trình duyệt.
3. Sau 10–20 giây sẽ có link `https://...netlify.app`. Có thể đổi tên miền phụ miễn phí trong **Site settings**.

---

## Cách 3: Vercel (hoặc Firebase Hosting)
- **Vercel**: Cài `npm i -g vercel` (khi cần), chạy `vercel --prod` tại `D:\PhotoBookingWeb` (đã có sẵn `vercel.json` xử lý `/admin`).
- **Firebase Hosting** *(máy đã có sẵn `firebase-tools`)*:
  ```powershell
  cd D:\PhotoBookingWeb
  firebase login
  firebase init hosting   # chọn public: dist
  firebase deploy --only hosting
  ```

---

## Cách cập nhật bảng giá / màu ảnh sau khi đã deploy
1. **Cách nhanh nhất (local → deploy lại)**:
   - Chạy `start.bat` → vào `http://127.0.0.1:5050/admin` (tài khoản `admin` / `admin`).
   - Thêm/sửa/xóa gói chụp, phụ kiện, quyền lợi, màu ảnh (hệ thống tự lưu vào `D:\PhotoBookingWeb\data.json` và `dist\data.json`, ảnh upload tự nén WebP vào `dist\assets\images\uploads`).
   - Kéo thả lại thư mục `dist\` lên Cloudflare Pages / Netlify Drop để cập nhật toàn cầu.
2. **Cách Xuất / Nhập JSON trực tiếp trên web**:
   - Đăng nhập `/admin` trên web public → chỉnh sửa → bấm **Xuất data.json**.
   - Thay thế file `dist\data.json` rồi upload lại (hoặc cấu hình **Supabase Free Tier / Firebase Firestore Free Tier** trong tab **Liên Hệ & Đồng Bộ** nếu muốn sửa trên điện thoại đồng bộ real-time).

---

## Ghi chú về ảnh mẫu
- Ảnh hiện tại trong `dist\assets\images\` là ảnh mẫu miễn phí bản quyền (Creative Commons) đã nén `.webp` để kiểm thử và demo nhanh.
- Khi dùng thực tế, bạn chỉ cần vào trang Admin → **Màu Ảnh** → Upload ảnh thực tế của studio (server local sẽ tự resize cạnh dài 1600px và nén WebP chất lượng ~82%).
