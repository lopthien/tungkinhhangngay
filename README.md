# Nhật Tụng & Thiền Tập (GitHub Pages + PWA)

Bộ mã nguồn này tách phần giao diện ra chạy trên **GitHub Pages** (hỗ trợ **PWA chuẩn 100%**: tự hiện hộp thoại cài app, có Service Worker và cache offline), còn dữ liệu vẫn nằm trên **Google Sheets + Google Drive** qua Google Apps Script API.

## Các file trong gói
- `index.html` — giao diện chính (upload lên GitHub)
- `manifest.json` — cấu hình ứng dụng PWA (upload lên GitHub)
- `sw.js` — Service Worker lưu đệm chạy offline (upload lên GitHub)
- `icon.svg`, `apple-touch-icon.png` (180×180 cho iOS), `icon-192.png`, `icon-512.png` — bộ biểu tượng ứng dụng (upload tất cả lên GitHub)
- `Code.gs` — backend API (**chỉ dán vào Google Apps Script**, không cần upload lên GitHub)

## Cách triển khai (khoảng 5 phút)

### Bước 1: Cập nhật Google Apps Script làm API
1. Mở dự án Apps Script gắn với Google Sheet **Danh sách link nhật tụng**.
2. Dán đè toàn bộ nội dung file `Code.gs` (trong gói này) vào tệp `Mã.gs` → nhấn **Lưu (Ctrl + S)**.
3. Chọn **Triển khai → Quản lý bản triển khai → ✏️ → Phiên bản mới → Triển khai** (giữ nguyên chế độ *Thực thi với tư cách: Tôi*, *Ai có quyền truy cập: Bất kỳ ai*).
4. Sao chép **URL Ứng dụng web** (dạng `https://script.google.com/macros/s/.../exec`).

### Bước 2: Gắn URL API vào `index.html`
Mở `index.html`, tìm dòng:
```js
const API_URL = 'DAN_LINK_APPS_SCRIPT_WEB_APP_VAO_DAY';
```
Thay phần trong ngoặc đơn bằng URL Web App vừa sao chép ở Bước 1, rồi lưu lại.

### Bước 3: Đưa lên GitHub Pages
1. Tạo 1 repository công khai (Public) mới trên GitHub (ví dụ `nhat-tung-thien-tap`).
2. Tải 7 file sau lên nhánh `main`: `index.html`, `manifest.json`, `sw.js`, `icon.svg`, `apple-touch-icon.png`, `icon-192.png`, `icon-512.png`.
3. Vào **Settings → Pages** → mục **Branch** chọn `main` / `/ (root)` → nhấn **Save**.
4. Chờ khoảng 1–2 phút, mở đường link `https://<ten-tai-khoan>.github.io/<ten-repo>/` trên điện thoại hoặc máy tính và bấm **📲 Cài app**!
