# Hướng dẫn Deploy lên VPS (OneDash / Node.js 24.0.1)

Thông số đích:
- **Máy chủ**: `162.4.177.151`
- **Đường dẫn**: `/home/onedash/doi_bong_gon_final/`
- **Runtime**: `Node.js (24.0.1)`
- **Định danh (slug)**: `doi_bong_gon_final`
- **Chế độ truy cập**: `Chỉ local (127.0.0.1)`

## 1. Upload và giải nén lên VPS

Upload file gói `doi_bong_gon_final.tar.gz` (hoặc `doi_bong_gon_final.zip`) lên máy chủ `162.4.177.151`, sau đó giải nén vào `/home/onedash/doi_bong_gon_final/`:

```bash
mkdir -p /home/onedash/doi_bong_gon_final
tar -xzf doi_bong_gon_final.tar.gz -C /home/onedash/doi_bong_gon_final
cd /home/onedash/doi_bong_gon_final
```

*(Nếu dùng file `.zip`: `unzip -o doi_bong_gon_final.zip -d /home/onedash/doi_bong_gon_final`)*

## 2. Cấu hình biến môi trường

```bash
cp backend/.env.production.example backend/.env
nano backend/.env
```

Cập nhật các thông số thật trên VPS:
- `HOST=127.0.0.1`
- `PORT=3000` (hoặc port mà OneDash cấp cho app `doi_bong_gon_final`)
- `FRONTEND_URL=https://ten-mien-cua-ban`
- `DB_HOST`, `DB_PORT`, `DB_USERNAME`, `DB_PASSWORD`, `DB_DATABASE`
- `JWT_SECRET`, `DUANMOI_SMTP_*`, `DUANMOI_PAYOS_*`

## 3. Khởi tạo Database MySQL

Tạo database `duanmoi` (utf8mb4) nếu chưa có, sau đó import schema hoặc chạy script setup:

- **Cách A (khuyên dùng nếu import SQL chuẩn):**
  ```bash
  mysql -u root -p -e "CREATE DATABASE IF NOT EXISTS duanmoi CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;"
  mysql -u root -p duanmoi < database/duanmoi_schema.sql
  mysql -u root -p duanmoi < database/duanmoi_reference_seed.sql
  ```
- **Cách B (chạy seed tự động từ backend):**
  Sau khi cài `node_modules` ở bước 4, chạy:
  ```bash
  npm run db:setup
  ```

## 4. Cài đặt dependencies & Build trên VPS

```bash
cd /home/onedash/doi_bong_gon_final
npm run install:all
npm run build
```

> Lưu ý: Không copy `node_modules` từ Windows sang Linux vì `bcrypt` có native binding theo hệ điều hành; chạy `npm run install:all` trên VPS để tương thích với Node.js 24.0.1 (Linux).

## 5. Khởi chạy (OneDash / PM2 / systemd)

- **Lệnh khởi động (Start command):**
  ```bash
  npm start
  ```
  Lệnh này chạy `node -r ./register-paths.cjs dist/backend/src/main.js` trong `backend/`, tự động:
  - Phục vụ API tại `/api/*`
  - Phục vụ WebSocket tại `/socket.io`
  - Phục vụ giao diện Frontend (`frontend/dist`) cho mọi route còn lại
  - Lắng nghe tại `127.0.0.1:<PORT>` theo đúng chế độ truy cập `Chỉ local (127.0.0.1)`.

- Nếu cấu hình trong OneDash:
  - **Root / Working Directory**: `/home/onedash/doi_bong_gon_final`
  - **Install Command**: `npm run install:all`
  - **Build Command**: `npm run build`
  - **Start Command**: `npm start`
