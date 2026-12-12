import React, { useState, useEffect } from 'react';
import { AdminLayout, AdminUser, AdminScreenKey } from '../components/admin/AdminLayout';
import { Toast } from '../components/admin/AdminUI';
import { LoginScreen } from '../components/admin/screens/LoginScreen';
import { DashboardScreen } from '../components/admin/screens/DashboardScreen';
import { BookingsScreen } from '../components/admin/screens/BookingsScreen';
import { RoomsScreen } from '../components/admin/screens/RoomsScreen';
import { BranchesScreen } from '../components/admin/screens/BranchesScreen';
import { CustomersScreen } from '../components/admin/screens/CustomersScreen';
import { ReviewsScreen } from '../components/admin/screens/ReviewsScreen';
import { VouchersScreen } from '../components/admin/screens/VouchersScreen';
import { StaffScreen } from '../components/admin/screens/StaffScreen';
import { AuditLogsScreen } from '../components/admin/screens/AuditLogsScreen';

interface AdminPageProps {
  onGoHome: () => void;
}

export const AdminPage: React.FC<AdminPageProps> = ({ onGoHome }) => {
  // Authentication state
  const [currentUser, setCurrentUser] = useState<AdminUser | null>(() => {
    try {
      if (!sessionStorage.getItem('homestay_admin_token')) return null;
      const stored = sessionStorage.getItem('homestay_admin_session');
      if (stored) return JSON.parse(stored);
    } catch (e) {
      // ignore
    }
    return null;
  });

  // Navigation and active branch
  const [activeScreen, setActiveScreen] = useState<AdminScreenKey>('dashboard');
  const [selectedBranchId, setSelectedBranchId] = useState<number>(0); // 0 = all branches
  const [roomTab, setRoomTab] = useState<'rooms' | 'types'>('rooms');
  const [searchTargetBooking, setSearchTargetBooking] = useState<string>('');

  // Toast notifications
  const [toast, setToast] = useState<{
    message: string;
    type?: 'success' | 'error' | 'warning' | 'info';
  } | null>(null);

  const showToast = (
    message: string,
    type: 'success' | 'error' | 'warning' | 'info' = 'success'
  ) => {
    setToast({ message, type });
  };

  const handleLoginSuccess = (user: AdminUser, token: string) => {
    setCurrentUser(user);
    try {
      sessionStorage.setItem('homestay_admin_session', JSON.stringify(user));
      sessionStorage.setItem('homestay_admin_token', token);
    } catch (e) {
      // ignore
    }
    // Set default branch for Quản lý
    if (user.role === 'manager' && user.branchId) {
      setSelectedBranchId(user.branchId);
    } else {
      setSelectedBranchId(0);
    }
    showToast(`Đăng nhập thành công với vai trò ${user.role.toUpperCase()}`, 'success');
  };

  const handleLogout = () => {
    setCurrentUser(null);
    try {
      sessionStorage.removeItem('homestay_admin_session');
      sessionStorage.removeItem('homestay_admin_token');
    } catch (e) {
      // ignore
    }
    showToast('Đã đăng xuất khỏi phiên làm việc quản trị.', 'info');
  };

  // Quick search handler from topbar
  const handleQuickSearch = (query: string) => {
    setSearchTargetBooking(query);
    setActiveScreen('bookings');
  };

  // Title and subtitle helper
  const getScreenMeta = (screenKey: AdminScreenKey) => {
    switch (screenKey) {
      case 'dashboard':
        return {
          title: 'Thống kê tổng quan',
          subtitle: 'Hiệu suất vận hành, doanh thu và các cảnh báo cần xử lý theo chi nhánh',
          isViewOnly: false,
        };
      case 'bookings':
        return {
          title: 'Quản lý booking',
          subtitle: 'Theo dõi đơn đặt phòng, tự động gán phòng, giữ chỗ 30 phút và sức chứa khách',
          isViewOnly: false,
        };
      case 'rooms':
        return {
          title: 'Quản lý phòng',
          subtitle: 'Danh mục loại phòng, phòng cụ thể, biểu phí và tình trạng vận hành',
          isViewOnly: currentUser?.role === 'manager',
        };
      case 'branches':
        return {
          title: 'Quản lý chi nhánh',
          subtitle: 'Cấu hình thông tin cơ sở homestay, hotline và phòng vận hành',
          isViewOnly: false,
        };
      case 'customers':
        return {
          title: 'Quản lý khách hàng',
          subtitle: 'Hồ sơ khách hàng, phân loại tài khoản tự động và lịch sử booking theo chi nhánh',
          isViewOnly: false,
        };
      case 'reviews':
        return {
          title: 'Đánh giá từ khách hàng',
          subtitle: 'Xem nhận xét, điểm đánh giá theo chi nhánh và phản hồi khách hàng',
          isViewOnly: false,
        };
      case 'vouchers':
        return {
          title: 'Mã giảm giá & Khuyến mãi',
          subtitle: 'Quản lý voucher, mức giảm giá và thời gian hiệu lực',
          isViewOnly: currentUser?.role === 'manager',
        };
      case 'staff':
        return {
          title: 'Nhân viên & Phân quyền',
          subtitle: 'Quản trị vai trò ADMIN và QUẢN LÝ gắn với từng cơ sở',
          isViewOnly: false,
        };
      case 'audit-logs':
        return {
          title: 'Nhật ký thao tác hệ thống',
          subtitle: 'Ghi vết thao tác quản trị, thay đổi dữ liệu và xử lý nghiệp vụ',
          isViewOnly: false,
        };
      default:
        return { title: 'Quản trị hệ thống', subtitle: '', isViewOnly: false };
    }
  };

  // 1. If not authenticated, render Login Screen
  if (!currentUser) {
    return <LoginScreen onLoginSuccess={handleLoginSuccess} onGoHome={onGoHome} />;
  }

  // 2. Render Main Admin Layout
  const screenMeta = getScreenMeta(activeScreen);

  return (
    <>
      <AdminLayout
        currentUser={currentUser}
        activeScreen={activeScreen}
        onNavigate={(screen) => {
          setActiveScreen(screen);
          setSearchTargetBooking('');
        }}
        selectedBranchId={selectedBranchId}
        onBranchChange={setSelectedBranchId}
        onLogout={handleLogout}
        pageTitle={screenMeta.title}
        pageSubtitle={screenMeta.subtitle}
        isViewOnly={screenMeta.isViewOnly}
        onQuickSearch={handleQuickSearch}
      >
        {/* Screen 2: Thống kê */}
        {activeScreen === 'dashboard' && (
          <DashboardScreen
            currentUser={currentUser}
            selectedBranchId={selectedBranchId}
            onNavigateToBooking={(code) => {
              if (code) setSearchTargetBooking(code);
              setActiveScreen('bookings');
            }}
            onShowToast={showToast}
          />
        )}

        {/* Screen 3: Quản lý booking */}
        {activeScreen === 'bookings' && (
          <BookingsScreen
            currentUser={currentUser}
            selectedBranchId={selectedBranchId}
            onShowToast={showToast}
            initialBookingCode={searchTargetBooking}
          />
        )}

        {/* Screen 4: Quản lý phòng */}
        {activeScreen === 'rooms' && (
          <RoomsScreen
            currentUser={currentUser}
            selectedBranchId={selectedBranchId}
            initialTab={roomTab}
            onShowToast={showToast}
          />
        )}

        {/* Screen 5: Quản lý chi nhánh (Admin only) */}
        {activeScreen === 'branches' && (
          <BranchesScreen currentUser={currentUser} onShowToast={showToast} onManageRooms={(id, tab) => {
            setSelectedBranchId(id);
            setRoomTab(tab);
            setActiveScreen('rooms');
          }} />
        )}

        {/* Screen 6: Quản lý khách hàng */}
        {activeScreen === 'customers' && (
          <CustomersScreen currentUser={currentUser} onShowToast={showToast} />
        )}

        {/* Screen 6b: Đánh giá khách hàng */}
        {activeScreen === 'reviews' && (
          <ReviewsScreen
            currentUser={currentUser}
            selectedBranchId={selectedBranchId}
            onShowToast={showToast}
          />
        )}

        {/* Screen 7: Mã giảm giá */}
        {activeScreen === 'vouchers' && (
          <VouchersScreen currentUser={currentUser} onShowToast={showToast} />
        )}

        {/* Screen 8: Quản lý nhân viên (Admin only) */}
        {activeScreen === 'staff' && (
          <StaffScreen currentUser={currentUser} onShowToast={showToast} />
        )}

        {/* Screen 10: Nhật ký thao tác (Admin only) */}
        {activeScreen === 'audit-logs' && (
          <AuditLogsScreen
            currentUser={currentUser}
            onShowToast={showToast}
          />
        )}
      </AdminLayout>

      {/* Toast Notification */}
      {toast && (
        <Toast
          message={toast.message}
          type={toast.type}
          onClose={() => setToast(null)}
        />
      )}
    </>
  );
};
