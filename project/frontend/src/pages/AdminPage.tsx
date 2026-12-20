import React, { useState, useEffect } from 'react';
import { AdminLayout, AdminUser, AdminScreenKey } from '../components/admin/AdminLayout';
import { ArrivalReminder } from '../components/admin/screens/rooms/ArrivalReminder';
import { Toast } from '../components/admin/AdminUI';
import { LoginScreen } from '../components/admin/screens/LoginScreen';
import { DashboardScreen } from '../components/admin/screens/DashboardScreen';
import { BookingsScreen } from '../components/admin/screens/BookingsScreen';
import { RoomsScreen } from '../components/admin/screens/RoomsScreen';
import { BranchesScreen } from '../components/admin/screens/BranchesScreen';
import { CustomersScreen } from '../components/admin/screens/CustomersScreen';
import { ReviewsScreen } from '../components/admin/screens/ReviewsScreen';
import { Campaigns } from '../components/Campaigns';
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
      if (stored) {const u=JSON.parse(stored);if(['manager','admin'].includes(u.role))return u;sessionStorage.removeItem('homestay_admin_token');sessionStorage.removeItem('homestay_admin_session');}
    } catch (e) {
      // ignore
    }
    return null;
  });

  // Navigation and active branch
  const [activeScreen, setActiveScreen] = useState<AdminScreenKey>(() => currentUser?.role === 'manager' ? 'rooms' : 'dashboard');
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
    if (user.role === 'manager') setActiveScreen('rooms');
    if (user.role !== 'admin' && user.branchId) {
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
          title: currentUser?.role === 'admin' ? 'Giám sát booking' : 'Quản lý booking',
          subtitle: currentUser?.role === 'admin' ? 'Tra cứu và đối chiếu đơn đặt phòng theo chi nhánh' : 'Đặt tại quầy và xử lý đơn tại chi nhánh',
          isViewOnly: currentUser?.role === 'admin',
        };
      case 'rooms':
        return {
          title: currentUser?.role === 'admin' ? 'Thiết lập phòng' : 'Sơ đồ vận hành',
          subtitle: currentUser?.role !== 'admin' ? 'Vận hành phòng tại chi nhánh được giao' : 'Hạng phòng toàn hệ thống và thiết lập phòng theo chi nhánh',
          isViewOnly: false,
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
      case 'campaigns': return {title:'Chiến dịch tăng giá',subtitle:'Quản lý giá theo đêm lưu trú',isViewOnly:false};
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
  const reminderBranch = currentUser.role==='manager' ? currentUser.branchId : undefined;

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
            onBranchChange={setSelectedBranchId}
            onBooking={code=>{setSearchTargetBooking(code);setActiveScreen('bookings')}}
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
        {activeScreen === 'campaigns' && currentUser.role==='admin' && <Campaigns/>}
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
      {reminderBranch ? <ArrivalReminder key={reminderBranch} branch={reminderBranch} onBooking={handleQuickSearch}/> : null}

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
