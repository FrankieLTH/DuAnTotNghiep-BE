import React, { useState, useEffect, useCallback } from 'react';
import { Badge, Button, formatDate } from '../AdminUI';
import { IconSearch, IconRefresh, IconEye, IconEyeOff } from '../AdminIcons';
import { AdminUser } from '../AdminLayout';
import { adminService } from '../../../services/adminService';

interface ReviewsScreenProps {
  currentUser: AdminUser;
  selectedBranchId: number;
  onShowToast: (msg: string, type?: 'success' | 'error' | 'warning' | 'info') => void;
}

export const ReviewsScreen: React.FC<ReviewsScreenProps> = ({
  currentUser,
  selectedBranchId,
  onShowToast,
}) => {
  const [loading, setLoading] = useState(false);
  const [items, setItems] = useState<any[]>([]);
  const [stats, setStats] = useState<any>({
    total_count: 0,
    avg_rating: 0,
    star_5: 0,
    star_4: 0,
    star_3: 0,
    star_2: 0,
    star_1: 0,
  });
  const [filterRating, setFilterRating] = useState<number>(0);
  const [searchQuery, setSearchQuery] = useState('');
  const [includeHidden, setIncludeHidden] = useState(true);
  const [replyTargetId, setReplyTargetId] = useState<number | null>(null);
  const [replyText, setReplyText] = useState('');
  const [savingReply, setSavingReply] = useState(false);

  const loadReviews = useCallback(async () => {
    setLoading(true);
    try {
      const res = await adminService.getReviews(
        {
          apartment_id: selectedBranchId > 0 ? selectedBranchId : undefined,
          rating: filterRating > 0 ? filterRating : undefined,
          search: searchQuery,
          include_hidden: includeHidden,
        },
        currentUser.role,
      );
      setItems(res?.items || []);
      if (res?.stats) setStats(res.stats);
    } catch (err: any) {
      onShowToast(err?.response?.data?.message || 'Không tải được danh sách đánh giá.', 'error');
    } finally {
      setLoading(false);
    }
  }, [selectedBranchId, filterRating, searchQuery, includeHidden, currentUser.role, onShowToast]);

  useEffect(() => {
    void loadReviews();
  }, [loadReviews]);

  const handleSaveReply = async (reviewId: number) => {
    if (!replyText.trim()) {
      onShowToast('Vui lòng nhập nội dung phản hồi.', 'warning');
      return;
    }
    setSavingReply(true);
    try {
      await adminService.replyReview(reviewId, replyText.trim(), currentUser.role);
      onShowToast('Đã gửi phản hồi đánh giá!', 'success');
      setReplyTargetId(null);
      setReplyText('');
      await loadReviews();
    } catch (err: any) {
      onShowToast(err?.response?.data?.message || 'Lỗi khi gửi phản hồi.', 'error');
    } finally {
      setSavingReply(false);
    }
  };

  const handleToggleVisibility = async (rv: any) => {
    try {
      await adminService.toggleReviewVisibility(rv.id, !rv.is_hidden, currentUser.role);
      onShowToast(rv.is_hidden ? 'Đã hiển thị lại đánh giá.' : 'Đã ẩn đánh giá.', 'info');
      await loadReviews();
    } catch (err: any) {
      onShowToast(err?.response?.data?.message || 'Lỗi khi cập nhật trạng thái đánh giá.', 'error');
    }
  };

  const renderStars = (rating: number) => {
    return (
      <span className="inline-flex items-center gap-0.5 text-[#D97706] font-bold">
        {'★'.repeat(Math.max(0, Math.min(5, rating)))}
        <span className="text-[#D6D0C7]">{'★'.repeat(Math.max(0, 5 - rating))}</span>
      </span>
    );
  };

  return (
    <div className="space-y-4">
      {/* Thống kê tổng quan */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <div className="bg-white border border-[#E5E0D8] rounded-[8px] p-4">
          <div className="text-xs text-[#78716C]">Điểm trung bình</div>
          <div className="text-2xl font-bold text-[#B4532A] mt-1 font-mono">
            {Number(stats.avg_rating || 0).toFixed(1)} <span className="text-base text-[#D97706]">★</span>
          </div>
        </div>
        <div className="bg-white border border-[#E5E0D8] rounded-[8px] p-4">
          <div className="text-xs text-[#78716C]">Tổng lượt đánh giá</div>
          <div className="text-2xl font-bold text-[#1C1917] mt-1 font-mono">{stats.total_count}</div>
        </div>
        <div className="bg-white border border-[#E5E0D8] rounded-[8px] p-4">
          <div className="text-xs text-[#78716C]">Đánh giá 5 sao</div>
          <div className="text-2xl font-bold text-[#2A694E] mt-1 font-mono">{stats.star_5}</div>
        </div>
        <div className="bg-white border border-[#E5E0D8] rounded-[8px] p-4">
          <div className="text-xs text-[#78716C]">Đánh giá 1–3 sao</div>
          <div className="text-2xl font-bold text-[#DC2626] mt-1 font-mono">
            {Number(stats.star_1 || 0) + Number(stats.star_2 || 0) + Number(stats.star_3 || 0)}
          </div>
        </div>
      </div>

      {/* Bộ lọc */}
      <div className="bg-white border border-[#E5E0D8] rounded-[8px] p-3 flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-[220px]">
          <IconSearch className="w-4 h-4 text-[#A8A29E] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Tìm theo tên khách, mã đơn, nội dung đánh giá..."
            className="w-full pl-9 pr-3 py-1.5 border border-[#E5E0D8] rounded-[6px] text-xs focus:outline-none focus:ring-1 focus:ring-[#B4532A]"
          />
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {[0, 5, 4, 3, 2, 1].map((star) => (
            <button
              key={star}
              type="button"
              onClick={() => setFilterRating(star)}
              className={`px-2.5 py-1 rounded-full text-xs font-semibold cursor-pointer transition-colors ${
                filterRating === star
                  ? 'bg-[#B4532A] text-white'
                  : 'bg-[#FAF8F5] border border-[#E5E0D8] text-[#44403C] hover:bg-[#F4F2EE]'
              }`}
            >
              {star === 0 ? 'Tất cả sao' : `${star} ★`}
            </button>
          ))}
        </div>

        <label className="flex items-center gap-1.5 text-xs text-[#78716C] cursor-pointer ml-auto">
          <input
            type="checkbox"
            checked={includeHidden}
            onChange={(e) => setIncludeHidden(e.target.checked)}
          />
          Hiện cả đánh giá đã ẩn
        </label>

        <Button variant="outline" size="sm" icon={<IconRefresh className="w-3.5 h-3.5" />} onClick={() => void loadReviews()}>
          Tải lại
        </Button>
      </div>

      {/* Danh sách đánh giá */}
      <div className="space-y-3">
        {loading ? (
          <div className="bg-white border border-[#E5E0D8] rounded-[8px] p-8 text-center text-xs text-[#78716C]">
            Đang tải đánh giá...
          </div>
        ) : items.length === 0 ? (
          <div className="bg-white border border-[#E5E0D8] rounded-[8px] p-8 text-center text-xs text-[#78716C]">
            Chưa có đánh giá nào phù hợp bộ lọc.
          </div>
        ) : (
          items.map((rv) => (
            <div
              key={rv.id}
              className={`bg-white border rounded-[8px] p-4 space-y-2.5 ${
                rv.is_hidden ? 'border-[#E5E0D8] opacity-65' : 'border-[#E5E0D8]'
              }`}
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-sm text-[#1C1917]">
                      {rv.customer_name || 'Khách lưu trú'}
                    </span>
                    {renderStars(rv.rating)}
                    {Boolean(rv.is_demo) && <Badge variant="neutral" size="sm">Nội dung minh họa</Badge>}
                    {rv.is_hidden && <Badge variant="neutral" size="sm">Đã ẩn</Badge>}
                  </div>
                  <div className="text-[11px] text-[#78716C] mt-0.5 flex flex-wrap gap-2">
                    {rv.booking_code && (
                      <span className="font-mono font-semibold text-[#B4532A]">Đơn {rv.booking_code}</span>
                    )}
                    {rv.apartment_name && <span>• {rv.apartment_name}</span>}
                    <span>• {formatDate(rv.created_at)}</span>
                  </div>
                </div>

                <div className="flex items-center gap-1.5">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setReplyTargetId(replyTargetId === rv.id ? null : rv.id);
                      setReplyText(rv.staff_reply || '');
                    }}
                  >
                    {rv.staff_reply ? 'Sửa phản hồi' : 'Phản hồi'}
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    icon={rv.is_hidden ? <IconEye className="w-3.5 h-3.5" /> : <IconEyeOff className="w-3.5 h-3.5" />}
                    onClick={() => void handleToggleVisibility(rv)}
                  >
                    {rv.is_hidden ? 'Hiện' : 'Ẩn'}
                  </Button>
                </div>
              </div>

              <div className="text-xs text-[#1C1917] leading-relaxed bg-[#FAF8F5] p-3 rounded-[6px] border border-[#EDE8E1]">
                {rv.comment || <span className="italic text-[#78716C]">Khách không để lại bình luận.</span>}
              </div>

              {rv.staff_reply && replyTargetId !== rv.id && (
                <div className="bg-[#EDF5F1] border border-[#CDE3D5] rounded-[6px] p-2.5 text-xs">
                  <div className="font-semibold text-[#2A694E]">
                    Phản hồi của Homestay {rv.replier_name ? `(${rv.replier_name})` : ''}:
                  </div>
                  <div className="text-[#1C1917] mt-0.5">{rv.staff_reply}</div>
                </div>
              )}

              {replyTargetId === rv.id && (
                <div className="bg-[#FAF8F5] border border-[#E5E0D8] rounded-[6px] p-3 space-y-2">
                  <textarea
                    rows={2}
                    value={replyText}
                    onChange={(e) => setReplyText(e.target.value)}
                    placeholder="Nhập phản hồi của homestay tới khách hàng..."
                    className="w-full border border-[#E5E0D8] rounded-[6px] px-3 py-1.5 text-xs bg-white focus:outline-none focus:ring-1 focus:ring-[#B4532A]"
                  />
                  <div className="flex justify-end gap-2">
                    <Button variant="ghost" size="sm" onClick={() => setReplyTargetId(null)}>Hủy</Button>
                    <Button
                      variant="primary"
                      size="sm"
                      disabled={savingReply}
                      onClick={() => void handleSaveReply(rv.id)}
                    >
                      {savingReply ? 'Đang gửi...' : 'Gửi phản hồi'}
                    </Button>
                  </div>
                </div>
              )}
            </div>
          ))
        )}
      </div>
    </div>
  );
};
