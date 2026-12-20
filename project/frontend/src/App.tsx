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
import { CheckoutRoute } from './pages/CheckoutRoute';
import { CustomerAccountPage } from './pages/CustomerAccountPage';
import { SupportPage } from './pages/SupportPage';
import { LocationsPage } from './pages/LocationsPage';
import { VouchersPage } from './pages/VouchersPage';
import { AdminPage } from './pages/AdminPage';

import { SearchParams, BookingDraft, getCachedRoom } from './services/dataService';
import type { Basket } from '@shared/index';

import { bookingUrl, pages, readBookingRoute, saveCheckoutSession, type BookingHistory, type CheckoutStep } from './services/bookingNavigation';
import { followingDate, onlineStay } from './utils/onlineStay';

export type { ViewState } from './services/bookingNavigation';

import { useBookingClearance } from './hooks/useBookingClearance';
function App() {
  const [route, setRoute] = useState(readBookingRoute);
  const { view: currentView, filters: searchParams, bookingId, roomId: selectedRoomId } = route;
  useBookingClearance(currentView);
  const [showHomeOpening, setShowHomeOpening] = useState(() => route.view === 'home');
  const bookingScope = (route.state.customerScope || (bookingId ? sessionStorage.getItem('payment_scope_' + bookingId) : null)
    || (getCustomerToken('lookup') ? 'lookup' : getCustomerToken('account') ? 'account' : 'lookup')) as CustomerScope;
  const [checkoutSeed, setCheckoutSeed] = useState<{ id: string; draft: BookingDraft }>();
  // [VIVI-LOCKED:START] State điều phối AI Vivi (docs/VIVI-PLAN.md)
  const [viviEnabled, setViviEnabled] = useState(false);
  const [tripRequest, setTripRequest] = useState<{ request: number; id: number; scope: CustomerScope }>();
  // [VIVI-LOCKED:END]

  useEffect(() => {
    const restore = () => setRoute(readBookingRoute());
    window.addEventListener('popstate', restore);
    return () => window.removeEventListener('popstate', restore);
  }, []);

  function navigate(url: string, state: BookingHistory = {}, replace = false) {
    const current = window.location.pathname + window.location.search;
    if (replace || current === url) window.history.replaceState(state, '', url);
    else window.history.pushState(state, '', url);
    setRoute(readBookingRoute());
    if (!replace) window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function goBack(fallback: string) {
    if (route.state.returnTo) window.history.go(-1 - (route.state.returnDepth ?? 0));
    else navigate(fallback, {}, true);
  }

  const handleNavigate = (view: string) => {
    if (!Object.prototype.hasOwnProperty.call(pages, view)) return;
    const nextView = view as keyof typeof pages;
    const keepFilters = nextView === 'search-results';
    navigate(bookingUrl(pages[nextView], keepFilters ? searchParams : undefined),
      nextView === 'my-account' && currentView === 'booking-detail' ? { customerScope: bookingScope } : {});
  };

  const handleResumeCheckout = async (id: number, scope: CustomerScope) => {
    navigate('/tra-cuu/don/' + id, { customerScope: scope });
  };

  const handleAccountCreated = () => {
    navigate('/tra-cuu', { customerScope: 'account', accountSection: 'profile', accountWelcome: true });
  };

  const handleSelectRoom = (roomId: number, sourceBasket?: Basket, selectedSearch?: SearchParams) => {
    const filters = selectedSearch ?? searchParams;
    navigate(bookingUrl('/phong/' + roomId, filters), {
      returnTo: window.location.pathname + window.location.search,
      basket: sourceBasket, basketSearch: sourceBasket ? filters : undefined,
    });
  };

  const handleSearch = (params: SearchParams, replace = false) => {
    const url = bookingUrl(pages['search-results'], params);
    sessionStorage.setItem('lastRoomSearch', url);
    navigate(url, replace ? route.state : {}, replace);
  };

  const changeSort = (sort: NonNullable<SearchParams['sort']>, filters: SearchParams) => {
    handleSearch({ ...filters, sort }, true);
  };

  const persistRoomFilters = (filters: SearchParams, variant: string) => {
    const path = '/phong/' + selectedRoomId;
    if (window.location.pathname !== path) return;
    const url = bookingUrl(path, filters, variant ? { hang: variant } : {});
    // The detail form owns its live values. Update the URL without remounting the form.
    if (url !== window.location.pathname + window.location.search) {
      window.history.replaceState(window.history.state, '', url);
    }
  };

  const handleSelectRoomType = (draft: BookingDraft) => {
    const id = crypto.randomUUID();
    saveCheckoutSession(id, draft);
    setCheckoutSeed({ id, draft });
    navigate(bookingUrl('/thanh-toan/' + id, readBookingRoute().filters), {
      returnTo: window.location.pathname + window.location.search,
    });
  };

  const changeCheckoutStep = (step: CheckoutStep) => {
    if (!route.checkoutId || step === route.step) return;
    const steps: CheckoutStep[] = ['booker', 'guests', 'payment'];
    const goingBack = steps.indexOf(step) < steps.indexOf(route.step);
    const depth = route.state.returnDepth ?? 0;
    if (goingBack && depth > 0) {
      window.history.back();
      return;
    }
    const key = step === 'guests' ? 'khach' : step === 'payment' ? 'tra-tien' : '';
    navigate(bookingUrl('/thanh-toan/' + route.checkoutId, searchParams, key ? { buoc: key } : {}), {
      ...route.state,
      returnDepth: route.state.returnTo && !goingBack ? depth + 1 : depth,
    }, goingBack);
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
      childrenAges: [],
      childGroups: booking.child_groups,
      rooms: Math.max(1, booking.rooms?.length || 1),
      stayType: onlineStay(booking.stay_type),
    };
    if (nextParams.stayType === 'overnight' || nextParams.checkOut <= nextParams.checkIn)
      nextParams.checkOut = followingDate(nextParams.checkIn);

    const uniqueRoomTypeIds = Array.from(
      new Set(
        (booking.rooms || [])
          .map(r => r.room_type_id)
          .filter((id): id is number => typeof id === 'number' && id > 0),
      ),
    );

    if (uniqueRoomTypeIds.length === 1) {
      handleSelectRoom(uniqueRoomTypeIds[0], undefined, nextParams);
    } else if (uniqueRoomTypeIds.length > 1 || booking.apartment_id) {
      handleSearch(nextParams);
    } else {
      navigate(bookingUrl(pages['room-list'], nextParams));
    }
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
          <div className="pt-40 md:pt-20">
            <RoomListPage
              searchParams={searchParams}
              onGoHome={() => handleNavigate('home')}
              onSelectRoomDetail={handleSelectRoom}
              onViewVouchers={() => handleNavigate('vouchers')}
              onResumeSearch={() => {
                const url = sessionStorage.getItem('lastRoomSearch');
                if (url?.startsWith(pages['search-results'] + '?')) navigate(url);
              }}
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
              onSort={changeSort}
            />
          </div>
        )}

        {currentView === 'room-detail' && (
          <div className="pt-36 md:pt-20">
            <RoomDetailPage
              key={selectedRoomId}
              roomId={selectedRoomId}
              previewRoom={getCachedRoom(selectedRoomId)}
              initialVariant={route.variant}
              onFiltersChange={persistRoomFilters}
              searchParams={searchParams}
              sourceBasket={route.state.basket}
              basketSearch={route.state.basketSearch}
              onGoBack={() => goBack(bookingUrl(searchParams ? pages['search-results'] : pages['room-list'], searchParams))}
              onSearchAlternatives={handleSearch}
              onRelatedRoom={(id, filters) => handleSelectRoom(id, undefined, filters)}
               onProceedToCheckout={handleSelectRoomType}
            />
          </div>
        )}

        {currentView === 'checkout' && route.checkoutId && (
          <div className="pt-36 md:pt-20">
            <CheckoutRoute
              key={route.checkoutId}
              id={route.checkoutId}
              step={route.step}
              seed={checkoutSeed?.id === route.checkoutId ? checkoutSeed?.draft : undefined}
              onStep={changeCheckoutStep}
              onBack={() => goBack(bookingUrl(pages['search-results'], searchParams))}
              onComplete={() => handleNavigate('my-account')}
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
