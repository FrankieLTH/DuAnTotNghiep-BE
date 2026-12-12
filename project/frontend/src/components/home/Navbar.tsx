import React, { useState, useEffect, useLayoutEffect, useRef } from 'react';

interface NavbarProps {
  onOpenBookingModal?: () => void;
  onNavigate?: (view: string) => void;
  currentView?: string;
}

export const Navbar: React.FC<NavbarProps> = ({
  onOpenBookingModal,
  onNavigate,
  currentView = 'home',
}) => {
  const [menuOpen, setMenuOpen] = useState(false);
  const notice = useRef<HTMLParagraphElement>(null);
  const [noticeHeight, setNoticeHeight] = useState(28);

  useLayoutEffect(() => {
    const element = notice.current;
    if (!element) return;
    const measure = () => setNoticeHeight(Math.ceil(element.getBoundingClientRect().height));
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  // Khóa scroll khi mở menu
  useEffect(() => {
    if (menuOpen) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = 'unset';
    }
    return () => {
      document.body.style.overflow = 'unset';
    };
  }, [menuOpen]);

  const handleNav = (view: string) => {
    setMenuOpen(false);
    if (onNavigate) {
      onNavigate(view);
    }
  };

  return (
    <>
      {/* THANH MENU NAV NGANG LỚN HƠN, NỀN NÂU ĐEN ĐẶC KHÔNG BỊ CHÌM VÀO NỀN TRẮNG */}
      <header className="fixed top-0 left-0 right-0 z-40 bg-[#191412] text-white shadow-xl border-b border-[#33231B] font-sans">
        <p ref={notice} className="bg-[#f5eee4] px-4 py-1.5 text-center text-xs font-semibold leading-4 text-[#5a382a]">Website sinh viên - không phục vụ cho mục đích thương mại</p>
        <div className="max-w-7xl mx-auto px-4 py-4 sm:px-6 lg:px-8 relative flex flex-wrap items-center justify-between gap-y-3 min-h-[84px]">
          
          {/* 1. BÊN TRÁI: NÚT MENU TO RÕ RÀNG */}
          <div className="flex items-center">
            <button
              onClick={() => setMenuOpen(true)}
              className="flex items-center gap-3 px-4 py-2 rounded-xl border border-white/30 hover:border-white/70 bg-white/5 hover:bg-white/15 text-white transition-all cursor-pointer shadow-sm active:scale-95"
              aria-label="Mở menu"
              aria-expanded={menuOpen}
              aria-controls="main-menu-drawer"
            >
              <div className="flex flex-col gap-1.5 w-5">
                <span className="w-full h-0.5 bg-white rounded-full"></span>
                <span className="w-full h-0.5 bg-white rounded-full"></span>
                <span className="w-full h-0.5 bg-white rounded-full"></span>
              </div>
              <span className="text-xs uppercase tracking-widest font-bold text-white">
                MENU
              </span>
            </button>
          </div>

          {/* 2. CHÍNH GIỮA: LOGO ĐỒI BÔNG GÒN LỚN & ĐẲNG CẤP */}
          <div className="order-first w-full flex justify-center md:order-none md:w-auto md:absolute md:left-1/2 md:top-1/2 md:-translate-x-1/2 md:-translate-y-1/2 text-center pointer-events-auto">
            <button
              onClick={() => handleNav('home')}
              className="flex flex-col items-center justify-center cursor-pointer group"
            >
              <div className="flex items-center gap-3">
                <div className="w-14 h-14 rounded-full bg-[#F4F2E5] ring-2 ring-[#F4BE9B]/40 overflow-hidden flex items-center justify-center shrink-0 shadow-lg">
                  <img src="/logo-mark-cream.png" alt="Đồi Bông Gòn" className="w-full h-full object-cover scale-110" />
                </div>
                <span className="font-serif tracking-[0.22em] text-white font-bold text-xl sm:text-2xl uppercase whitespace-nowrap group-hover:text-[#F4BE9B] transition-colors">
                  ĐỒI BÔNG GÒN
                </span>
              </div>
              <span className="text-[10px] tracking-[0.3em] text-[#F4BE9B] uppercase font-mono font-medium block mt-1.5">
                HOMESTAY VŨNG TÀU
              </span>
            </button>
          </div>

          {/* 3. BÊN PHẢI: HOTLINE & NÚT ĐẶT PHÒNG NỔI BẬT */}
          <div className="flex items-center gap-2 sm:gap-3">
            <div className="hidden xl:flex flex-col items-end text-right">
              <span className="text-[10px] uppercase tracking-widest text-white/70 font-mono">
                HOTLINE 24/7
              </span>
              <a
                href="tel:0908888888"
                className="text-sm font-bold text-white hover:text-[#F4BE9B] transition-colors font-mono tracking-wide"
              >
                0908.888.888
              </a>
            </div>

            <button
              onClick={() => handleNav('my-account')}
              aria-current={currentView === 'my-account' ? 'page' : undefined}
              className="flex items-center gap-2 rounded-xl border border-white/40 px-3 sm:px-4 py-2.5 text-xs sm:text-sm font-semibold hover:bg-white/10 transition-colors"
            >
              <svg aria-hidden="true" className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/></svg>
              Tài khoản
            </button>
            <button
              onClick={onOpenBookingModal || (() => handleNav('room-list'))}
              className="bg-[#C4572E] hover:bg-[#b04a24] text-white text-xs sm:text-sm font-semibold px-5 sm:px-6 py-2.5 rounded-xl transition-all transform active:scale-95 cursor-pointer shadow-md border border-[#E07A5F]/40"
            >
              Đặt phòng
            </button>
          </div>

        </div>
      </header>
      <div aria-hidden="true" style={{ height: noticeHeight }} />

      {/* MENU DRAWER TRƯỢT MƯỢT MÀ */}
      <div
        id="main-menu-drawer"
        aria-hidden={!menuOpen}
        className={`fixed inset-0 z-50 transition-opacity duration-300 ease-out font-sans ${
          menuOpen ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
        }`}
      >
        <div
          className={`absolute inset-0 bg-black/60 backdrop-blur-sm transition-opacity duration-300 ${
            menuOpen ? 'opacity-100' : 'opacity-0'
          }`}
          onClick={() => setMenuOpen(false)}
        />

        <div
          className={`relative w-full max-w-sm sm:max-w-md h-full bg-[#FAF6F0] text-[#241C18] shadow-2xl flex flex-col justify-between p-6 sm:p-8 transform transition-transform duration-300 ease-out border-r border-[#E8E2D8] ${
            menuOpen ? 'translate-x-0' : '-translate-x-full'
          }`}
        >
          <div>
            {/* Header Menu Drawer */}
            <div className="flex items-center justify-between pb-5 border-b border-[#E8E2D8]">
              <div className="flex items-center gap-3">
                <div className="w-8 h-8 rounded-full bg-[#C4572E] flex items-center justify-center text-white shrink-0">
                  <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <path d="m3 9 9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
                  </svg>
                </div>
                <div>
                  <span className="font-serif tracking-wider text-base font-bold text-[#241C18] uppercase block">
                    Đồi Bông Gòn
                  </span>
                  <span className="text-[10px] tracking-widest text-[#C4572E] uppercase font-mono font-semibold">
                    HOMESTAY VŨNG TÀU
                  </span>
                </div>
              </div>

              <button
                onClick={() => setMenuOpen(false)}
                className="w-8 h-8 rounded-full border border-[#DCD6CC] flex items-center justify-center text-[#736B63] hover:text-[#241C18] hover:bg-white transition-colors cursor-pointer"
                aria-label="Đóng menu"
              >
                ✕
              </button>
            </div>

            {/* Danh mục điều hướng đầy đủ */}
            <nav className="mt-6 space-y-2">
              {[
                { id: 'home', label: 'Trang chủ', sub: 'Khởi đầu hành trình nghỉ dưỡng' },
                { id: 'room-list', label: 'Danh sách phòng & căn hộ', sub: 'Xem các loại phòng theo chi nhánh' },
                { id: 'vouchers', label: 'Ưu đãi & voucher', sub: 'Xem mã đang áp dụng' },
                { id: 'locations', label: 'Điểm tham quan lân cận', sub: 'Bản đồ du lịch khám phá Vũng Tàu' },
                { id: 'support', label: 'Hỗ trợ khách hàng', sub: 'Liên hệ và chính sách lưu trú' },
              ].map((item) => {
                const isActive = currentView === item.id;
                return (
                  <button
                    key={item.id}
                    onClick={() => handleNav(item.id)}
                    className={`group w-full text-left p-3 rounded-xl transition-all flex items-center justify-between cursor-pointer ${
                      isActive
                        ? 'bg-white shadow-xs border border-[#E8E2D8]'
                        : 'hover:bg-white/60'
                    }`}
                  >
                    <div>
                      <span
                        className={`text-sm block transition-transform group-hover:translate-x-1 ${
                          isActive
                            ? 'font-bold text-[#C4572E]'
                            : 'font-semibold text-[#241C18]'
                        }`}
                      >
                        {item.label}
                      </span>
                      <span className="text-[11px] text-[#73665C] block mt-0.5">
                        {item.sub}
                      </span>
                    </div>
                    <span className="text-xs text-[#73665C] group-hover:translate-x-1 transition-transform">
                      →
                    </span>
                  </button>
                );
              })}
            </nav>
          </div>

          {/* Chân menu */}
          <div className="pt-6 border-t border-[#E8E2D8] space-y-3">
            <div className="flex items-center justify-between text-xs text-[#73665C]">
              <span>Hotline tiếp đón 24/7:</span>
              <a href="tel:0908888888" className="font-semibold text-[#241C18] hover:text-[#C4572E]">
                0908.888.888
              </a>
            </div>
            <button
              onClick={() => {
                setMenuOpen(false);
                handleNav('room-list');
              }}
              className="w-full bg-[#C4572E] hover:bg-[#b04a24] text-white py-3 rounded-xl text-xs font-semibold uppercase tracking-wider transition-colors cursor-pointer shadow-xs"
            >
              Xem Danh Sách Phòng
            </button>
          </div>
        </div>
      </div>
    </>
  );
};
