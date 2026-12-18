-- Allow labelled demo reviews without manufacturing stays. Real reviews still require a booking.
ALTER TABLE reviews
  MODIFY booking_id INT NULL,
  ADD CONSTRAINT chk_review_source CHECK (booking_id IS NOT NULL OR is_demo = 1);
