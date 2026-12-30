# Tự Động Cập Nhật Web Qua GitHub Webhook (PythonAnywhere Free)

Chỉ cần **chỉnh code trên máy → chạy `deploy.bat`** → GitHub tự động báo về PythonAnywhere để **`git pull` + tự Reload web trong vài giây**.

> [!IMPORTANT]
> Toàn bộ dữ liệu sống (`data.json`, `dist/data.json`, ảnh upload trong `dist/assets/images/uploads/`) đã được khóa trong `.gitignore`. Khi Git tự cập nhật giao diện/code, **lịch chụp, bảng giá và ảnh upload của thợ trên server không bao giờ bị ghi đè hay mất**.

---

## Thiết lập 1 lần duy nhất (3 bước)

### Bước 1: Tạo repo GitHub & đẩy code từ máy tính
1. Tạo 1 repo mới trên https://github.com (nên chọn **Private**).
2. Mở PowerShell tại `D:\PhotoBookingWeb` và chạy:
   ```powershell
   git remote add origin https://github.com/<tai-khoan>/<ten-repo>.git
   git push -u origin main
   ```

### Bước 2: Kéo code & đặt mã bí mật trên PythonAnywhere
1. Vào **Consoles → Bash** trên PythonAnywhere:
   ```bash
   git clone https://github.com/<tai-khoan>/<ten-repo>.git ~/PhotoBookingWeb
   pip3 install --user flask pillow
   ```
   *(Nếu repo Private, dùng Personal Access Token thay mật khẩu khi Git hỏi lần đầu, và chạy `git config --global credential.helper store` để webhook tự `git pull` không bị hỏi mật khẩu.)*
2. Tạo 1 mã bí mật bất kỳ và lưu vào `deploy_secret.txt` (file này không nằm trong Git):
   ```bash
   python3 -c "import secrets; print(secrets.token_hex(24))" > ~/PhotoBookingWeb/deploy_secret.txt
   cat ~/PhotoBookingWeb/deploy_secret.txt
   ```
   *(Sao chép chuỗi vừa in ra để dán vào GitHub ở Bước 3.)*
3. Vào tab **Web → Add a new web app → Flask → Python 3.10**, sửa file **WSGI configuration file**:
   ```python
   import sys
   sys.path.insert(0, '/home/<username>/PhotoBookingWeb')
   from server import app as application
   ```
4. Bấm **Reload** 1 lần. Lần đầu chạy, `server.py` sẽ tự tạo `data.json` và `dist/data.json` từ `data.seed.json` (đã ẩn toàn bộ SĐT thật).

### Bước 3: Gắn GitHub Webhook
1. Vào repo GitHub → **Settings → Webhooks → Add webhook**:
   - **Payload URL**: `https://<username>.pythonanywhere.com/api/git-update`
   - **Content type**: `application/json`
   - **Secret**: dán đúng chuỗi từ `deploy_secret.txt` ở Bước 2
   - **Which events**: giữ `Just the push event`
2. Bấm **Add webhook** → GitHub gửi thử `ping`, hiện tích xanh là xong!

---

## Cách dùng hằng ngày (1 click)
- Sau khi sửa code HTML/CSS/JS/Python trên máy → bấm đúp **`D:\PhotoBookingWeb\deploy.bat`**!
- Code tự commit + push lên GitHub → PythonAnywhere tự `git pull` và reload ngay lập tức.
