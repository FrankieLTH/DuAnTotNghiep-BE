# Final - DuAnTotNghiep

Hệ thống đặt phòng homestay và tự động hóa check-in/check-out, gồm:

- Backend NestJS, MySQL và Redis.
- Frontend React, TypeScript và Vite.
- Tích hợp PayOS, TTLock và gửi OTP qua SMTP.

Nhánh chính thức để bàn giao và clone: `lth`.

## Yêu cầu

- Node.js 20 trở lên.
- npm.
- Docker Desktop nếu chạy toàn bộ dự án bằng Docker.

## Clone dự án

```bash
git clone --branch lth https://github.com/FrankieLTH/DuAnTotNghiep-BE.git
cd DuAnTotNghiep-BE
```

## Chạy nhanh bằng Docker

Tại thư mục gốc của dự án, chạy:

```powershell
.\start-duanmoi.ps1
```

Script sẽ tự tạo `.env` và `project/backend/.env` từ file mẫu nếu chưa có, build image và khởi động toàn bộ hệ thống.

Sau khi chạy:

- Website: http://localhost:5174
- Quản trị: http://localhost:5174/admin
- API: http://localhost:3001/api
- MySQL: `127.0.0.1:3307`, database/user `duanmoi`, password `duanmoi_local`
- Redis: http://localhost:6380

Để gửi OTP và dùng PayOS thật, cập nhật thông tin trong `.env` và `project/backend/.env`. Không commit các file này lên Git.

## Chạy môi trường phát triển

Khởi động MySQL và Redis:

```bash
docker compose up -d mysql redis
```

Tạo file môi trường backend:

```powershell
Copy-Item project/backend/.env.example project/backend/.env
```

Cài dependency:

```powershell
cd project
npm install
npm run install:all
```

Khởi tạo dữ liệu lần đầu:

```powershell
npm run db:setup --prefix backend
```

Chạy đồng thời frontend và backend:

```powershell
npm run dev
```

Hoặc chạy riêng:

```powershell
npm run dev:be
npm run dev:fe
```

Frontend mặc định ở http://localhost:5173, backend ở http://localhost:3000.

## Cấu hình môi trường

- `project/backend/.env.example`: cấu hình backend khi chạy bằng npm.
- `.env.example`: cấu hình SMTP/PayOS cho Docker Compose.
- `.env` và `project/backend/.env`: thông tin thật của từng máy, đã được Git ignore.
- Các biến quan trọng: `DB_*`, `REDIS_URL`, `JWT_SECRET`, `PAYOS_*` và `SMTP_*`.

## Cấu trúc chính

```text
.
├── database/          # Schema và dữ liệu mẫu MySQL
├── docs/              # Tài liệu dự án và Postman
├── figma/             # Tài nguyên thiết kế
├── logo/              # Logo và nhận diện thương hiệu
├── project/
│   ├── backend/       # NestJS API
│   ├── frontend/      # React + Vite
│   └── shared/        # Kiểu dữ liệu và helper dùng chung
├── docker-compose.yml
└── start-duanmoi.ps1
```

## Lệnh Docker hữu ích

```powershell
docker compose -p duanmoi ps
docker compose -p duanmoi logs --tail 100 backend frontend
docker compose -p duanmoi stop
docker compose -p duanmoi up -d --no-build
```