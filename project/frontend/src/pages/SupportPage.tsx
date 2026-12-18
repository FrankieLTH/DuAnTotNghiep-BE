import { useEffect, useState } from 'react';
import { getApartments, type ApartmentItem } from '../services/dataService';
import { bangkokDateString } from '../utils/bangkokDate';
import { branchNotice } from '../utils/branchAvailability';
import './SupportPage.css';

interface SupportPageProps {
  onGoHome: () => void;
  onLookup: () => void;
}

const topics = [
  { id: 'support-booking', title: 'Đặt phòng & thanh toán' },
  { id: 'support-arrival', title: 'Nhận & trả phòng' },
  { id: 'support-changes', title: 'Đổi, hủy & hoàn tiền' },
  { id: 'support-stay', title: 'Trong thời gian lưu trú' },
  { id: 'support-faq', title: 'Câu hỏi thường gặp' },
  { id: 'support-branches', title: 'Thông tin chi nhánh' },
];

const stayTimes = [
  { label: 'Qua ngày', arrival: '14:00', departure: '12:00 hôm sau' },
  { label: 'Qua đêm', arrival: '19:00', departure: '12:00 hôm sau' },
  { label: 'Trong ngày', arrival: '07:00', departure: '17:00 cùng ngày' },
];

const questions = [
  { question: 'Tôi chưa nhận được email xác nhận hoặc mã PIN thì sao?', answer: 'Kiểm tra lại email dùng khi đặt và thư mục thư rác. Sau đó vào Tra cứu đặt phòng, xác thực email và mở Chi tiết đơn. Nếu đã thanh toán mà mã PIN vẫn chưa có, hãy gửi yêu cầu hỗ trợ kèm mã booking.' },
  { question: 'Đơn hết thời gian giữ chỗ có tiếp tục được không?', answer: 'Vào Chi tiết đơn để kiểm tra. Khi hệ thống còn có thể giữ phòng và đơn đủ điều kiện, bạn sẽ thấy nút đặt lại hoặc tiếp tục. Nếu đã giao dịch mà đơn chưa cập nhật, gửi yêu cầu hỗ trợ trước khi thử thanh toán lần nữa.' },
  { question: 'Có thể nhận phòng sớm hoặc trả phòng trễ không?', answer: 'Giờ sử dụng phòng theo gói ghi trên đơn. Nếu cần đến sớm hoặc trả trễ, hãy liên hệ chi nhánh trước để kiểm tra khả năng đáp ứng và chi phí nếu có.' },
  { question: 'Một tiện ích như view biển có ở mọi phòng không?', answer: 'Tiện ích thay đổi theo biến thể và phòng. Hãy kiểm tra các đặc điểm ghi trên thẻ phòng hoặc trong chi tiết phương án trước khi chọn.' },
];

export function SupportPage({ onGoHome, onLookup }: SupportPageProps) {
  const [branches, setBranches] = useState<ApartmentItem[] | null>();
  const today = bangkokDateString();

  useEffect(() => {
    let active = true;
    getApartments().then(rows => { if (active) setBranches(rows); })
      .catch(() => { if (active) setBranches(null); });
    return () => { active = false; };
  }, []);

  function jumpToTopic(id: string) {
    const topic = document.getElementById(id);
    if (!topic) return;
    topic.focus({ preventScroll: true });
    topic.scrollIntoView({ block: 'start' });
  }

  return (
    <main className="customer-support">
      <header className="support-header">
        <div className="support-wrap">
          <button type="button" onClick={onGoHome} className="support-back">← Trang chủ</button>
          <h1>Hỗ trợ khách hàng</h1>
          <p>Tìm hướng dẫn đặt chỗ, nhận phòng và gửi yêu cầu cho đơn của bạn.</p>
          <p className="support-demo">Website sinh viên – các chính sách dưới đây áp dụng cho luồng đặt phòng mô phỏng.</p>
          <button type="button" onClick={onLookup} className="support-lookup">Tra cứu đặt phòng →</button>
        </div>
      </header>
      <div className="support-wrap support-layout">
        <nav className="support-topics" aria-label="Mục lục chính sách">
          {topics.map(topic => <button key={topic.id} type="button" onClick={() => jumpToTopic(topic.id)}>{topic.title}</button>)}
        </nav>
        <div className="support-articles">
          <section id="support-booking" tabIndex={-1} aria-labelledby="support-booking-title">
            <h2 id="support-booking-title">Đặt phòng & thanh toán</h2>
            <ul>
              <li>Tìm theo ngày, chi nhánh và số người ở. Nhập đúng tuổi trẻ em để hệ thống tính sức chứa và phụ thu nếu có.</li>
              <li>Đơn nháp giữ phòng 15 phút. Điền email người đặt, xác thực khi được yêu cầu và hoàn tất các bước trước thời điểm hiển thị trên màn hình.</li>
              <li>Kiểm tra giá phòng, dịch vụ đặt thêm, ưu đãi và số tiền cần trả tại bước thanh toán. Điều kiện của từng voucher được hiển thị theo mã.</li>
              <li>Sau khi thanh toán, vào <button type="button" className="support-inline" onClick={onLookup}>Tra cứu đặt phòng</button> để kiểm tra trạng thái thực tế của đơn.</li>
            </ul>
          </section>
          <section id="support-arrival" tabIndex={-1} aria-labelledby="support-arrival-title">
            <h2 id="support-arrival-title">Nhận & trả phòng</h2>
            <div className="support-table">
              <table>
                <thead><tr><th scope="col">Gói lưu trú</th><th scope="col">Nhận phòng</th><th scope="col">Trả phòng</th></tr></thead>
                <tbody>{stayTimes.map(stay => <tr key={stay.label}><th scope="row">{stay.label}</th><td>{stay.arrival}</td><td>{stay.departure}</td></tr>)}</tbody>
              </table>
            </div>
            <ul>
              <li>Giờ Việt Nam. Với kỳ nghỉ nhiều ngày, hãy theo ngày và giờ ghi trong Chi tiết đơn.</li>
              <li>Khai báo đúng thông tin người ở. Nếu đã chọn bổ sung thông tin tại lễ tân, chuẩn bị giấy tờ theo hướng dẫn trong đơn.</li>
              <li>Khi đơn đủ điều kiện và được cấp mã, mở Chi tiết đơn để xem mã PIN 6 số và thời gian hiệu lực. Kiểm tra thêm email dùng để đặt phòng nếu được thông báo gửi mã.</li>
              <li>Giữ riêng mã PIN. Trả phòng đúng giờ ghi trên đơn hoặc gửi yêu cầu gia hạn trước khi hết hạn.</li>
            </ul>
          </section>
          <section id="support-changes" tabIndex={-1} aria-labelledby="support-changes-title">
            <h2 id="support-changes-title">Đổi, hủy & hoàn tiền</h2>
            <ul>
              <li>Mở Chi tiết đơn để xem những yêu cầu còn khả dụng theo trạng thái booking, như hủy đơn, hoàn tiền, đổi phòng hoặc gia hạn.</li>
              <li>Gửi lý do và ngày hoặc loại phòng mong muốn nếu có. Thay đổi chỉ được xác nhận sau khi nhân viên phản hồi, tùy tình trạng phòng và chi phí phát sinh.</li>
              <li><strong>Đồi Bông Gòn chủ động hủy do bảo trì hoặc tạm đóng cửa.</strong> Chúng tôi gửi email xin lỗi đến tài khoản đặt phòng và tự động hoàn 100% số tiền đã thanh toán cho đơn bị hủy vào Ví hoàn tiền. Nếu bạn đã nhận một phần, ví được cộng phần còn lại. Bạn không cần gửi yêu cầu. Xem giao dịch trong lịch sử ví và dùng số dư cho lần đặt sau.</li>
              <li><strong>Khi bạn chủ động hủy.</strong> Yêu cầu hủy và yêu cầu hoàn tiền được xét riêng. Với yêu cầu hoàn tiền được duyệt, hệ thống cộng 50% số tiền thanh toán đủ điều kiện vào số dư tài khoản demo để dùng cho đơn sau.</li>
              <li>Theo dõi quyết định và phản hồi trong lịch sử yêu cầu của đơn.</li>
            </ul>
          </section>
          <section id="support-stay" tabIndex={-1} aria-labelledby="support-stay-title">
            <h2 id="support-stay-title">Trong thời gian lưu trú</h2>
            <ul>
              <li>Ở đúng số khách đã khai báo, giữ yên tĩnh và giữ gìn thiết bị, tài sản trong phòng. Báo cho chi nhánh khi cần thêm người, sử dụng dịch vụ hay phát hiện sự cố.</li>
              <li>Hỏi trước chi nhánh nếu có nhu cầu mang thú cưng, hút thuốc, giữ hành lý hoặc yêu cầu đặc biệt về tiếp cận.</li>
              <li>Khi liên hệ hỗ trợ, cung cấp mã booking và mô tả vấn đề. Giữ riêng OTP, PIN, thông tin thanh toán và giấy tờ tùy thân. Chỉ nhập thông tin mà biểu mẫu đặt phòng hoặc khai báo khách yêu cầu.</li>
            </ul>
          </section>
          <section id="support-faq" tabIndex={-1} aria-labelledby="support-faq-title">
            <h2 id="support-faq-title">Câu hỏi thường gặp</h2>
            {questions.map(item => <details key={item.question}><summary>{item.question}</summary><p>{item.answer}</p></details>)}
          </section>
          <section id="support-branches" tabIndex={-1} aria-labelledby="support-branches-title">
            <h2 id="support-branches-title">Thông tin chi nhánh</h2>
            <p>Đối chiếu tên chi nhánh và địa chỉ với thông tin ghi trên đơn.</p>
            {branches?.length ? <ul className="support-branches">
              {branches.map(branch => {
                const unavailable = branchNotice(branch, today, today);
                return <li key={branch.id}>
                  <h3>{branch.name}</h3>
                  <p>{branch.address}</p>
                  <p>{unavailable || 'Đang hoạt động'}</p>
                  {branch.hotline && <span>Hotline demo {branch.hotline}</span>}
                </li>;
              })}
            </ul> : <p role="status">{branches === null ? 'Chưa tải được danh sách chi nhánh.' : branches ? 'Chưa có chi nhánh.' : 'Đang tải chi nhánh…'}</p>}
          </section>
        </div>
      </div>
    </main>
  );
}
