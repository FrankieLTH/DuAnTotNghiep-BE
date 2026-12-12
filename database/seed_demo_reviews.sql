-- Link illustrative review text only to the project's existing non-login demo customers.
-- Leave populated review tables alone. No customer or booking is inserted by this seed.
INSERT INTO reviews (booking_id, customer_id, apartment_id, rating, comment, is_demo, created_at)
SELECT candidate.id, candidate.customer_id, candidate.apartment_id, 5,
  CASE candidate.position
    WHEN 1 THEN 'Phòng thoáng và yên tĩnh. Buổi sáng cả nhà cùng uống cà phê rồi đi dạo. Tối về, tụi mình tự vào phòng bằng mã PIN rất tiện.'
    WHEN 2 THEN 'Mình thích cách bài trí giản dị và nền nã. Trên website chọn ngày, xem phòng và tra cứu đơn đều dễ. Rất hợp cho một chuyến nghỉ ngắn.'
    WHEN 3 THEN 'Nhóm mình đi cuối tuần. Phòng đủ chỗ cho cả nhóm và khâu nhận phòng nhanh. Địa chỉ ghi trên đơn rõ ràng nên tụi mình tìm đến dễ.'
    WHEN 4 THEN 'Gia đình có bé nhỏ nên mình để ý nhất đến sự yên tĩnh. Phòng sạch, chỗ để đồ rộng và bé ngủ ngon cả đêm.'
    WHEN 5 THEN 'Mình đi hai người, muốn tìm một chỗ để nghỉ ngơi và đi dạo. Phòng gọn gàng, ánh sáng dịu, trả phòng cũng thuận tiện.'
  END,
  1, COALESCE(candidate.check_out_actual, candidate.booked_end_time)
FROM (
  SELECT booking.id, booking.customer_id, booking.apartment_id, booking.check_out_actual, booking.booked_end_time,
    ROW_NUMBER() OVER (
      ORDER BY COALESCE(booking.check_out_actual, booking.booked_end_time) DESC, booking.id DESC
    ) AS position
  FROM bookings booking
  JOIN customer ON customer.customer_id = booking.customer_id
  WHERE booking.booking_code REGEXP '^BK-MAU-[0-9]{6}-[0-9]{3}$'
    AND booking.booking_status = 'checked_out' AND booking.is_archived = 0 AND customer.is_hidden = 0
    AND customer.account_created_at IS NULL AND customer.email LIKE '%@example.invalid'
    AND NOT EXISTS (
      SELECT 1 FROM bookings other_booking
      WHERE other_booking.customer_id = customer.customer_id
        AND other_booking.booking_code NOT REGEXP '^BK-MAU-[0-9]{6}-[0-9]{3}$'
    )
  ORDER BY COALESCE(booking.check_out_actual, booking.booked_end_time) DESC, booking.id DESC
  LIMIT 5
) candidate
WHERE NOT EXISTS (SELECT 1 FROM reviews)
ON DUPLICATE KEY UPDATE id = reviews.id;
