import { CustomerBooking, CustomerScope } from './services/customerService';
import { getCustomerToken } from './services/customerSession';
import { BookingDetailPage } from './pages/BookingDetailPage';
import React, { useState, useEffect } from 'react';
import { Navbar } from './components/home/Navbar';
import { HeroSection } from './components/home/HeroSection';
import { ArtIntroSection } from './components/home/ArtIntroSection';
import { PromoVoucherSection } from './components/home/PromoVoucherSection';
import { SpacesBentoSection } from './components/home/SpacesBentoSection';
import { HomeOpening } from './components/home/HomeOpening';
import { ServicesSection } from './components/home/ServicesSection';
import { HighlightPlacesSection } from './components/home/HighlightPlacesSection';
import { QuoteStatsSection } from './components/home/QuoteStatsSection';
import { RoomSelectionSection } from './components/home/RoomSelectionSection';
import { Footer } from './components/home/Footer';
import { ContactFloatingWidget } from './components/home/ContactFloatingWidget';
// [VIVI-LOCKED:START] Không chỉnh sửa/sử dụng nếu không làm theo docs/VIVI-PLAN.md
import { AIChatWidget } from './components/home/AIChatWidget';
// [VIVI-LOCKED:END]

// Client pages
import { RoomListPage } from './pages/RoomListPage';
import { SearchResultPage } from './pages/SearchResultPage';
import { RoomDetailPage } from './pages/RoomDetailPage';
import { CheckoutPage } from './pages/CheckoutPage';
import { CustomerAccountPage } from './pages/CustomerAccountPage';
import { SupportPage } from './pages/SupportPage';
import { LocationsPage } from './pages/LocationsPage';
import { VouchersPage } from './pages/VouchersPage';
import { AdminPage } from './pages/AdminPage';

import { SearchParams, BookingDraft, getCachedRoom } from './services/dataService';
import type { Basket } from '@shared/index';

export type ViewState =
  | 'home'
  | 'room-list'
  | 'search-results'
  | 'room-detail'
  | 'booking-detail'
  | 'checkout'
  | 'my-account'
  | 'support'
  | 'locations'
  | 'vouchers'
  | 'admin';

function App() {
  // Khởi tạo view từ URL: Nếu URL là /admin thì vào thẳng trang admin
  const getInitialView = (): ViewState => {
    if (typeof window !== 'undefined') {
      const pathname = window.location.pathname.toLowerCase();
      if (/^\/tra-cuu\/don\/\d+\/?$/.test(pathname)) return 'booking-detail';
      if (['/tra-cuu', '/account', '/booking-lookup'].includes(pathname)) return 'my-account';
      if (/^\/ho-tro\/?$/.test(pathname)) return 'support';
      if (pathname === '/admin' || pathname.startsWith('/admin')) {
        return 'admin';
      }
    }
    return 'home';
  };

  const [currentView, setCurrentView] = useState<ViewState>(getInitialView);
  const [showHomeOpening, setShowHomeOpening] = useState(() => getInitialView() === 'home');
  const [bookingId, setBookingId] = useState(() => Number(window.location.pathname.match(/\/tra-cuu\/don\/(\d+)/)?.[1] || 0));
  const [bookingScope, setBookingScope] = useState<CustomerScope>(() => {
    const id = window.location.pathname.match(/\/tra-cuu\/don\/(\d+)/)?.[1] || '';
    return (window.history.state?.customerScope || (id ? sessionStorage.getItem(`payment_scope_${id}`) : null) || (getCustomerToken('lookup') ? 'lookup' : (getCustomerToken('account') ? 'account' : 'lookup'))) as CustomerScope;
  });
  const [selectedRoomId, setSelectedRoomId] = useState<number>(1);
  const [selectedBasket, setSelectedBasket] = useState<Basket | null>(null);
  const [selectedRoomPreview, setSelectedRoomPreview] = useState<any>(null);
  const [previousView, setPreviousView] = useState<ViewState | null>(null);
  const [checkoutSourceView, setCheckoutSourceView] = useState<'room-detail' | 'search-results' | 'room-list'>('room-list');
  const [searchParams, setSearchParams] = useState<SearchParams | undefined>(undefined);
  const [bookingData, setBookingData] = useState<BookingDraft | any>(null);
  // [VIVI-LOCKED:START] State điều phối AI Vivi (docs/VIVI-PLAN.md)
  const [viviEnabled, setViviEnabled] = useState(false);
  const [tripRequest, setTripRequest] = useState<{ request: number; id: number; scope: CustomerScope }>();
  // [VIVI-LOCKED:END]

  // Lắng nghe thay đổi popstate trên trình duyệt (Back/Forward)
  useEffect(() => {
    const handlePopState = () => {
      const pathname = window.location.pathname.toLowerCase();
      const match = pathname.match(/^\/tra-cuu\/don\/(\d+)\/?$/);
      if (match) {
        const id = match[1];
        setBookingId(Number(id));
        setBookingScope((window.history.state?.customerScope || sessionStorage.getItem(`payment_scope_${id}`) || (getCustomerToken('lookup') ? 'lookup' : (getCustomerToken('account') ? 'account' : 'lookup'))) as CustomerScope);
        setCurrentView('booking-detail');
      } else if (['/tra-cuu', '/account', '/booking-lookup'].includes(pathname)) {
        setCurrentView('my-account');
      } else if (/^\/ho-tro\/?$/.test(pathname)) {
        setCurrentView('support');
      } else if (pathname === '/admin' || pathname.startsWith('/admin')) {
        setCurrentView('admin');
      } else {
        setCurrentView('home');
      }
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const handleNavigate = (view: string) => {
    const nextView = view as ViewState;
    setCurrentView(nextView);

    if (typeof window !== 'undefined') {
      const pagePaths: Partial<Record<ViewState, string>> = { admin: '/admin', 'my-account': '/tra-cuu', support: '/ho-tro' };
      const targetUrl = pagePaths[nextView] ?? '/';
      if (window.location.pathname !== targetUrl) {
        window.history.pushState(nextView === 'my-account' && currentView === 'booking-detail' ? { customerScope: bookingScope } : null, '', targetUrl);
      }
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleResumeCheckout = async (id: number, scope: CustomerScope) => {
    setBookingId(id); setBookingScope(scope); setCurrentView('booking-detail');
    window.history.pushState({ customerScope: scope }, '', `/tra-cuu/don/${id}`);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleAccountCreated = () => {
    setBookingScope('account');
    setCurrentView('my-account');
    window.history.pushState({ customerScope: 'account', accountSection: 'profile', accountWelcome: true }, '', '/tra-cuu');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSelectRoom = (roomId: number, sourceBasket?: Basket) => {
    setSelectedRoomId(roomId);
    setSelectedRoomPreview(getCachedRoom(roomId));
    setSelectedBasket(sourceBasket || null);
    setPreviousView(currentView);
    setCurrentView('room-detail');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSearch = (params: SearchParams) => {
    setSearchParams(params);
    setCurrentView('search-results');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSelectRoomType = (draft: BookingDraft) => {
    setBookingData(draft);
    setCheckoutSourceView('search-results');
    setCurrentView('checkout');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleProceedToCheckoutFromDetail = (data: any) => {
    setBookingData(data);
    setCheckoutSourceView('room-detail');
    setCurrentView('checkout');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleRebook = (booking: CustomerBooking) => {
    const toDateStr = (d: Date) => {
      const y = d.getFullYear();
      const m = String(d.getMonth() + 1).padStart(2, '0');
      const day = String(d.getDate()).padStart(2, '0');
      return `${y}-${m}-${day}`;
    };
    const now = new Date();
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const origStart = new Date(booking.booked_start_time);
    const origEnd = new Date(booking.booked_end_time);
    const origNights = Number.isFinite(origStart.getTime()) && Number.isFinite(origEnd.getTime())
      ? Math.max(1, Math.round((origEnd.getTime() - origStart.getTime()) / (24 * 60 * 60 * 1000)))
      : 1;

    let checkIn: string;
    let checkOut: string;
    if (Number.isFinite(origStart.getTime()) && origStart >= todayStart) {
      checkIn = toDateStr(origStart);
      checkOut = Number.isFinite(origEnd.getTime()) && origEnd > origStart
        ? toDateStr(origEnd)
        : toDateStr(new Date(origStart.getTime() + origNights * 24 * 60 * 60 * 1000));
    } else {
      const tomorrow = new Date(todayStart.getTime() + 24 * 60 * 60 * 1000);
      const end = new Date(tomorrow.getTime() + origNights * 24 * 60 * 60 * 1000);
      checkIn = toDateStr(tomorrow);
      checkOut = toDateStr(end);
    }

    const nextParams: SearchParams = {
      branchId: booking.apartment_id || 1,
      checkIn,
      checkOut,
      adults: booking.adults || 2,
      children: booking.children || 0,
      childrenAges: Array.from({ length: booking.children || 0 }, () => 8),
      rooms: Math.max(1, booking.rooms?.length || 1),
      stayType: (booking.stay_type as SearchParams['stayType']) || 'fullday',
    };
    setSearchParams(nextParams);

    const uniqueRoomTypeIds = Array.from(
      new Set(
        (booking.rooms || [])
          .map(r => r.room_type_id)
          .filter((id): id is number => typeof id === 'number' && id > 0),
      ),
    );

    if (uniqueRoomTypeIds.length === 1) {
      if (typeof window !== 'undefined' && window.location.pathname !== '/') {
        window.history.pushState(null, '', '/');
      }
      handleSelectRoom(uniqueRoomTypeIds[0]);
      return;
    }
    if (uniqueRoomTypeIds.length > 1 || booking.apartment_id) {
      setPreviousView('my-account');
      setCurrentView('search-results');
      if (typeof window !== 'undefined' && window.location.pathname !== '/') {
        window.history.pushState(null, '', '/');
      }
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    handleNavigate('room-list');
  };

  // NẾU LÀ CỔNG ADMIN (/admin): Hiển thị giao diện Admin Simulator riêng biệt
  if (currentView === 'admin') {
    return <AdminPage onGoHome={() => handleNavigate('home')} />;
  }

  return (
    <div className="min-h-screen bg-[#FAF6F0] text-[#241C18] font-sans antialiased flex flex-col justify-between">
      {currentView === 'home' && showHomeOpening && <HomeOpening onEnd={() => setShowHomeOpening(false)} />}
      <div>
        {/* Navbar */}
        <Navbar
          onOpenBookingModal={() => handleNavigate('room-list')}
          onNavigate={handleNavigate}
          currentView={currentView}
        />

        {/* View Router */}
        {currentView === 'home' && (
          <main>
            {/* 1. Hero & Floating Search Booking */}
            <HeroSection onSearch={handleSearch} />

            {/* 2. Giới thiệu về Homestay */}
            <ArtIntroSection onExploreRooms={() => handleNavigate('room-list')} />

            <PromoVoucherSection onViewVouchers={() => handleNavigate('vouchers')} />

            {/* 4. Danh Sách Phòng Nổi Bật */}
            <RoomSelectionSection onSelectRoom={handleSelectRoom} onBrowseRooms={() => handleNavigate('room-list')} />

            {/* 5. Bento Grid: Không Gian Lưu Trú & Cảm Hứng Kiến Trúc */}
            <SpacesBentoSection onSelectRoom={handleSelectRoom} onExplore={() => handleNavigate('room-list')} />

            <ServicesSection />

            {/* 7. Điểm Check-in & Danh Thắng */}
            <HighlightPlacesSection onExploreMore={() => handleNavigate('locations')} />

            {/* 8. Trích Dẫn & Triết Lý */}
            <QuoteStatsSection onExplore={() => handleNavigate('room-list')} />
          </main>
        )}

        {currentView === 'room-list' && (
          <div className="pt-36 md:pt-20">
            <RoomListPage
              searchParams={searchParams}
              onGoHome={() => handleNavigate('home')}
              onSelectRoomType={handleSelectRoomType}
              onSelectRoomDetail={handleSelectRoom}
              onUpdateSearchParams={(newParams) => setSearchParams(newParams)}
              onSearch={handleSearch}
            />
          </div>
        )}

        {currentView === 'search-results' && (
          <div className="pt-36 md:pt-20">
            <SearchResultPage
              searchParams={searchParams}
              onGoHome={() => handleNavigate('home')}
              onGoRoomList={() => handleNavigate('room-list')}
              onSelectRoomType={handleSelectRoomType}
              onSelectRoomDetail={handleSelectRoom}
              onSearchAgain={handleSearch}
            />
          </div>
        )}

        {currentView === 'room-detail' && (
          <div className="pt-36 md:pt-20">
            <RoomDetailPage
              roomId={selectedRoomId}
              previewRoom={selectedRoomPreview}
              searchParams={searchParams}
              sourceBasket={selectedBasket}
              onGoBack={() => handleNavigate(previousView || (searchParams ? 'search-results' : 'room-list'))}
              onSearchAlternatives={handleSearch}
              onProceedToCheckout={handleProceedToCheckoutFromDetail}
            />
          </div>
        )}

        {currentView === 'checkout' && (
          <div className="pt-36 md:pt-20">
            <CheckoutPage
              bookingData={bookingData}
              onDraftChange={setBookingData}
              onGoBack={() => {
                if (bookingData?.check_in_date && bookingData?.check_out_date) {
                  setSearchParams({
                    branchId: bookingData.apartment_id || searchParams?.branchId || 1,
                    checkIn: bookingData.check_in_date,
                    checkOut: bookingData.check_out_date,
                    adults: bookingData.num_adults || 1,
                    children: bookingData.num_children || 0,
                    childrenAges: bookingData.children_ages || [],
                    rooms: bookingData.num_rooms || 1,
                    stayType: bookingData.stay_type || searchParams?.stayType || 'fullday',
                  });
                }
                if (checkoutSourceView === 'room-detail' && selectedRoomId) {
                  handleNavigate('room-detail');
                } else if (checkoutSourceView === 'search-results' || searchParams) {
                  handleNavigate('search-results');
                } else {
                  handleNavigate('room-list');
                }
              }}
              onCompleteBooking={() => handleNavigate('my-account')}
            />
          </div>
        )}

        {currentView === 'booking-detail' && (
          <div className="pt-36 md:pt-24">
            <BookingDetailPage
              key={`${bookingScope}:${bookingId}`}
              id={bookingId}
              scope={bookingScope}
              onAccountCreated={handleAccountCreated}
              onBookRoom={() => handleNavigate('room-list')}
              onBack={() => handleNavigate('my-account')}
              // [VIVI-LOCKED:START] Hook mở lịch trình Vivi từ chi tiết đơn
              onPlanTrip={viviEnabled ? (id, scope) => setTripRequest(previous => ({
                request: (previous?.request || 0) + 1, id, scope,
              })) : undefined}
              // [VIVI-LOCKED:END]
            />
          </div>
        )}

        {currentView === 'my-account' && (
          <div className="pt-36 md:pt-24">
            <CustomerAccountPage
              initialMode={window.history.state?.customerScope}
              onResumeCheckout={handleResumeCheckout}
              onGoHome={() => handleNavigate('home')}
              onBookRoom={() => handleNavigate('room-list')}
              onRebook={handleRebook}
            />
          </div>
        )}

        {currentView === 'support' && (
          <div className="pt-36 md:pt-24">
            <SupportPage onGoHome={() => handleNavigate('home')} onLookup={() => handleNavigate('my-account')} />
          </div>
        )}

        {currentView === 'locations' && (
          <div className="pt-36 md:pt-24">
            <LocationsPage
              onGoHome={() => handleNavigate('home')}
              onSelectBranchRooms={() => handleNavigate('room-list')}
            />
          </div>
        )}

        {currentView === 'vouchers' && (
          <div className="pt-36 md:pt-24">
            <VouchersPage
              onGoHome={() => handleNavigate('home')}
              onBookNow={(code) => {
                if (code) sessionStorage.setItem('pending_voucher_code', code);
                handleNavigate('room-list');
              }}
            />
          </div>
        )}
      </div>

      {/* Footer & Contact Speed Dial */}
      <Footer onSupport={() => handleNavigate('support')} onLookup={() => handleNavigate('my-account')} />
      <ContactFloatingWidget />
      {/* [VIVI-LOCKED:START] Widget AI Vivi (docs/VIVI-PLAN.md) - Không sửa/xóa nếu không làm theo VIVI-PLAN.md */}
      <AIChatWidget
        onSearch={handleSearch}
        onBrowseRooms={() => handleNavigate('room-list')}
        onLookup={() => handleNavigate('my-account')}
        onAvailabilityChange={setViviEnabled}
        tripRequest={currentView === 'booking-detail' ? tripRequest : undefined}
      />
      {/* [VIVI-LOCKED:END] */}
    </div>
  );
}

export default App;
