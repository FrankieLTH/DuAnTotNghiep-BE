# Đối chiếu mô hình công nghệ với mã nguồn

Cập nhật: 28/11/2026

## Kết luận

Mô hình đúng của dự án là kiến trúc ba lớp:

- Giao diện: React 18, TypeScript, Vite 5, Tailwind CSS và Axios.
- Máy chủ ứng dụng: NestJS 10, TypeORM, JWT, REST API; đồng bộ thời gian thực bằng SSE và polling dự phòng.
- Dữ liệu: MySQL 8 là cơ sở dữ liệu nghiệp vụ chính; Redis 7 lưu OTP, phiên đăng nhập và bộ đếm giới hạn tần suất.
- Dịch vụ ngoài: PayOS, Gmail SMTP và TTLock.
- Triển khai: Docker Compose cho frontend, backend, MySQL, Redis; cấu hình Vercel tách frontend và backend.

## Bằng chứng đã kiểm tra

- `project/frontend/package.json`: React 18, Vite 5, Tailwind CSS, Axios, TypeScript.
- `project/backend/package.json`: NestJS 10, TypeORM, MySQL driver, Redis client, JWT, PayOS, Nodemailer.
- `project/backend/src/app.module.ts`: cấu hình TypeORM dùng `type: 'mysql'`.
- `project/backend/src/modules/customer/customer-auth.service.ts`: Redis dùng cho OTP, phiên và rate limit.
- `project/backend/src/modules/payments/payos.gateway.ts`: tích hợp PayOS thật.
- `project/backend/src/modules/customer/customer-mail.service.ts`: gửi email qua SMTP.
- `project/backend/src/modules/locks/locks.service.ts`: luồng TTLock hiện dùng mã PIN mô phỏng, chưa gọi Cloud API thật.
- `project/backend/src/modules/ai/ai.service.ts`: trợ lý hội thoại dùng luật điều kiện, không gọi mô hình ngôn ngữ lớn.
- `docker-compose.yml`: MySQL 8, Redis 7, backend, frontend.
- `vercel.json`: cấu hình service frontend và backend.

## Điểm cần sửa trong tài liệu cũ

1. Không ghi PostgreSQL. Runtime đang dùng MySQL; gói `pg` còn trong dependency nhưng không phải cơ sở dữ liệu đang chạy.
2. Không ghi Next.js hoặc Laravel. Frontend là React + Vite; backend là NestJS.
3. Không ghi Google API cho đăng nhập. Dự án dùng OTP qua Gmail SMTP, không dùng Google OAuth.
4. Không ghi WebSocket là kênh đồng bộ chính. Frontend dùng SSE; polling là phương án dự phòng.
5. TTLock phải ghi rõ là prototype hoặc mô phỏng cho đến khi tích hợp TTLock Cloud API.
6. AI chat phải ghi là rule-based; chưa tích hợp LLM.
7. `README.md` ở thư mục gốc còn thông tin cũ về PostgreSQL và cổng 3000/5173; tài liệu Docker dùng MySQL và cổng 3001/5174.
8. `project/backend/.env.example` còn nhãn PostgreSQL và `DATABASE_URL`, trong khi mã nguồn đọc `DB_HOST`, `DB_PORT`, `DB_USERNAME`, `DB_PASSWORD`, `DB_DATABASE`.

## Tệp bàn giao

- `technology-architecture.png`: sơ đồ độ phân giải cao để chèn vào báo cáo hoặc slide.
- `technology-architecture.html`: nguồn chỉnh sửa của sơ đồ.
- `5.1_MO_HINH_CONG_NGHE.docx`: nội dung mục 5.1 đã được trình bày và kiểm tra bố cục.
- `build_technology_doc.py`: script tạo lại file DOCX từ sơ đồ.