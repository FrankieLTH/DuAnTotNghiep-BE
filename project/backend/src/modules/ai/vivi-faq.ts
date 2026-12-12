// [VIVI-LOCKED] Câu trả lời nghiệp vụ của Vivi (xem docs/VIVI-PLAN.md).

import type { VoucherService } from '../customer/voucher.service';

export const VOUCHER_QUESTION = /\b(?:vouchers?|vocher|vourcher|vouhcer|vaucher|coupon|ma (?:giam (?:gia|tien)|uu dai|khuyen mai)|uu dai|khuyen mai)\b/;

const answers: { question: RegExp; answer: string; serious?: boolean }[] = [
  {
    question: /\b(?:hoan (?:tien|coc|lai)|hoang tien|hon tien|refund|tra lai tien|lay lai tien|huy.{0,35}(?:mat tien|mat coc|co tien|duoc tien))\b/,
    serious: true,
    answer: 'Nếu bạn gửi yêu cầu hoàn tiền trước giờ nhận phòng ít nhất 48 giờ, đúng 48 giờ cũng được tính, khoản hoàn là 50% số tiền đã thanh toán. Sau khi nhân viên duyệt, tiền được cộng vào ví tài khoản của bạn trên website. Gửi yêu cầu khi còn dưới 48 giờ tới giờ nhận phòng thì không được hoàn tiền. Bạn có thể gửi và theo dõi yêu cầu trong mục Chi tiết đơn.',
  },
  {
    question: /\b(?:pin|passcode|ma (?:khoa|mo|vao) cua|mat khau (?:cua|phong)|ma nhan phong)\b/,
    serious: true,
    answer: 'Mã PIN nhận phòng được gửi về email đăng ký nhận mã. Bạn cũng có thể xác thực ở mục Tra cứu đơn rồi mở Chi tiết đơn để xem mã PIN. Nếu chưa thấy email, hãy kiểm tra cả thư rác.',
  },
  {
    question: /\b(?:can (?:tai khoan|dang ky|dang nhap)|chua co tai khoan|khong (?:co tai khoan|dang ky|dang nhap)|dat phong.{0,30}(?:khong tai khoan|can tai khoan)|dang (?:ky|nhap) (?:the nao|nhu the nao|o dau)|cach dang (?:ky|nhap))\b/,
    answer: 'Bạn có thể đặt phòng bằng email và xác thực qua mã OTP. Nếu đã có tài khoản, hãy vào mục Tra cứu đơn để đăng nhập và xem các đơn gắn với tài khoản.',
  },
  {
    question: /\b(?:doi (?:phong|gio tra phong)|gia han|tra phong muon)\b/,
    answer: 'Nếu đơn đã xác nhận hoặc bạn đang lưu trú, hãy mở Chi tiết đơn để gửi yêu cầu đổi phòng hoặc gia hạn. Nhân viên sẽ kiểm tra lịch phòng, xác nhận khả năng đáp ứng và báo chi phí nếu có.',
  },
  {
    question: /\b(?:huy (?:don|booking|lich (?:dat|luu tru)|phong)|cancel)\b/,
    answer: 'Bạn vào Tra cứu đơn, xác thực bằng email đặt phòng rồi mở Chi tiết đơn để gửi yêu cầu hủy và theo dõi phản hồi. Nếu đã nhận phòng, hãy liên hệ lễ tân. Hủy đơn và yêu cầu hoàn tiền là hai thao tác riêng.',
  },
  {
    question: /\b(?:kiem tra thanh toan|trang thai (?:thanh toan|don)|da thanh toan chua|chuyen khoan roi|quet (?:vietqr|qr) roi)\b/,
    serious: true,
    answer: 'Để kiểm tra giao dịch, bạn mở Tra cứu đơn và vào Chi tiết đơn để xem trạng thái thanh toán. Nếu vừa chuyển khoản, hãy kiểm tra lại trạng thái của đúng mã đơn trước khi thử thanh toán lần nữa.',
  },
  {
    question: /\b(?:payos|viet ?qr|phuong thuc thanh toan|thanh toan (?:the nao|nhu the nao|bang gi|bang vi|o dau)|cach thanh toan|dung (?:so du|vi)|vi (?:tai khoan|hoan tien))\b/,
    serious: true,
    answer: 'Ở bước Thanh toán, bạn có thể quét VietQR qua PayOS hoặc dùng số dư ví tài khoản nếu có. Nếu ví chỉ đủ trả một phần, bạn có thể dùng số dư và trả phần còn lại qua PayOS.',
  },
  {
    question: /\b(?:tra cuu (?:don|booking)|xem (?:don|booking)|tim (?:don|booking)|lich su (?:booking|luu tru|dat phong)|quan ly (?:don|booking)|ma (?:dat phong|don) o dau)\b/,
    answer: 'Mở mục Tra cứu đơn, đăng nhập hoặc xác thực bằng mã OTP gửi tới email đã dùng đặt phòng. Từ danh sách đơn, chọn Chi tiết đơn để xem giờ lưu trú, trạng thái thanh toán và các yêu cầu liên quan.',
  },
  {
    question: /\b(?:check[ -]?in|check[ -]?out|nhan phong|tra phong) (?:luc may gio|may gio|luc nao|khi nao|o dau)|\b(?:xem|kiem tra) gio (?:check[ -]?in|check[ -]?out|nhan phong|tra phong)\b/,
    answer: 'Bạn xem giờ nhận và trả phòng chính xác trong Chi tiết đơn. Giờ lưu trú phụ thuộc cơ sở và lựa chọn đặt phòng. Nếu muốn Vivi dùng giờ trên đơn để lên lịch đi chơi, bạn có thể chọn “Lên lịch đi chơi với Vivi” trong Chi tiết đơn.',
  },
  {
    question: /\b(?:dat phong (?:can|the nao|nhu the nao)|cach dat phong|quy trinh dat phong|thong tin (?:dat phong|nguoi dat)|thu tuc dat phong)\b/,
    answer: 'Bạn chọn ngày ở, số khách và phòng phù hợp, rồi nhập họ tên, email và số điện thoại người đặt. Xác thực email, bổ sung thông tin khách lưu trú theo biểu mẫu và kiểm tra lại đơn trước khi thanh toán.',
  },
  {
    question: /\b(?:xem (?:anh|hinh|tien nghi|gia) phong|chi tiet phong|phong (?:co anh|co tien nghi gi|co hinh)|gia (?:tung|moi) phong)\b/,
    answer: 'Mở danh sách phòng rồi chọn một phòng để xem ảnh, tiện nghi và thông tin giá. Giá của kỳ lưu trú và tình trạng còn phòng được xác nhận sau khi bạn chọn ngày ở và số khách.',
  },
  {
    question: /\b(?:dat|thue|o) (?:phong )?(?:theo gio|ban ngay|qua dem) (?:duoc khong|nhu the nao|the nao|o dau)|\b(?:co|ho tro) (?:cho )?(?:dat|thue|o) (?:phong )?(?:theo gio|ban ngay|qua dem)\b/,
    answer: 'Bạn chọn loại lưu trú trong bộ lọc Tìm phòng. Website có lựa chọn theo ngày, qua đêm và ở trong ngày. Bạn xem lựa chọn và giờ cụ thể ở cơ sở mình muốn đặt.',
  },
  {
    question: /\b(?:otp|ma xac thuc)\b/,
    serious: true,
    answer: 'Mã OTP được gửi về email bạn nhập ở bước xác thực. Nếu chưa thấy, hãy kiểm tra địa chỉ email và thư rác, sau đó dùng nút gửi lại nếu cần. Chỉ nhập mã tại ô xác thực trên website.',
  },
];

export function viviFaqAnswer(normalized: string) {
  return answers.find(({ question }) => question.test(normalized));
}

const currency = new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' });

export function formatViviVouchers(vouchers: Awaited<ReturnType<VoucherService['listPublic']>>): string {
  if (!vouchers.length) return 'Hiện chưa có voucher công khai còn hiệu lực. Bạn có thể xem lại mục Voucher khi có đợt ưu đãi mới.';
  const lines = vouchers.map(voucher => {
    const saving = voucher.discount_type === 'percentage'
      ? `${voucher.discount_value}%` : currency.format(voucher.discount_value);
    const limit = voucher.max_discount_amount > 0 ? `, tối đa ${currency.format(voucher.max_discount_amount)}` : '';
    const minimum = voucher.min_order_value > 0 ? `, đơn từ ${currency.format(voucher.min_order_value)}` : '';
    const label = voucher.title === voucher.code ? voucher.code : `${voucher.code} (${voucher.title})`;
    return `• ${label} — giảm ${saving}${limit}${minimum}.`;
  });
  return `Voucher công khai đang có hiệu lực\n${lines.join('\n')}\n\nBạn có thể nhập mã phù hợp ở bước thanh toán.`;
}
