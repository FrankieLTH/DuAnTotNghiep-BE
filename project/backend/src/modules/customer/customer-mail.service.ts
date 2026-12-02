import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as nodemailer from 'nodemailer';

@Injectable()
export class CustomerMailService {
  private readonly logger = new Logger(CustomerMailService.name);

  constructor(private config: ConfigService) {}

  async send(to: string, subject: string, text: string, html?: string): Promise<boolean> {
    const host = this.config.get<string>('SMTP_HOST', '127.0.0.1');
    const port = Number(this.config.get('SMTP_PORT', 1025));
    const secure = String(this.config.get('SMTP_SECURE', 'false')).toLowerCase() === 'true';
    const user = this.config.get<string>('SMTP_USER');
    const pass = this.config.get<string>('SMTP_PASS');

    this.logger.log(`[SMTP Mailer] Chuẩn bị gửi email tới: ${to} (Subject: ${subject})`);

    // In mã OTP ra log để hỗ trợ kiểm thử nếu mail có nội dung OTP
    const otpMatch = text.match(/\b\d{6}\b/);
    if (otpMatch) {
      console.log('====================================================');
      console.log(`🔑 [OTP SYSTEM] MÃ XÁC THỰC GỬI TỚI ${to}: [ ${otpMatch[0]} ]`);
      console.log('====================================================');
    }

    if (!Number.isInteger(port) || port < 1 || port > 65535 || Boolean(user) !== Boolean(pass) ||
        (this.config.get('NODE_ENV') === 'production' && (!user || !pass))) {
      this.logger.warn(`[SMTP Mailer] Cấu hình SMTP chưa hoàn chỉnh. Bỏ qua gửi mạng.`);
      return false;
    }

    const transport = nodemailer.createTransport({
      host,
      port,
      secure,
      requireTLS: !secure && Boolean(user),
      auth: user ? { user, pass } : undefined,
      connectionTimeout: 4000,
      socketTimeout: 6000,
    });

    try {
      const fromName = 'Đồi Bông Gòn Homestay';
      const fromAddress = user || 'no-reply@homestay.local';
      const info = await transport.sendMail({
        from: `"${fromName}" <${fromAddress}>`,
        to,
        subject,
        text,
        html,
      });

      if (info.rejected?.length || (info.accepted && !info.accepted.length)) {
        throw new Error('SMTP rejected recipient');
      }
      this.logger.log(`[SMTP Mailer] Gửi email thành công tới ${to}`);
      return true;
    } catch (err) {
      this.logger.warn(`[SMTP Mailer] Không thể gửi email tới ${to} qua SMTP (${(err as Error).message}). Đã kích hoạt cơ chế fallback.`);
      return false;
    } finally {
      try { transport.close(); } catch {}
    }
  }
}
