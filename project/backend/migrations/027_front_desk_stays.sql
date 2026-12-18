-- Apply once after 026.
ALTER TABLE bookings MODIFY booking_type
  ENUM('overnight','daily','extended','hourly') NOT NULL DEFAULT 'overnight',
  ADD front_desk_key CHAR(36) NULL UNIQUE;
INSERT INTO roles(role_id,role_name) VALUES (3,'receptionist');

CREATE TABLE booking_room_assignments (
  id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  booking_room_id INT NOT NULL,
  room_id INT NOT NULL,
  started_at DATETIME(6) NOT NULL,
  ended_at DATETIME(6) NULL,
  staff_id INT NULL,
  reason VARCHAR(400) NULL,
  open_booking_room_id INT GENERATED ALWAYS AS (CASE WHEN ended_at IS NULL THEN booking_room_id END) STORED,
  open_room_id INT GENERATED ALWAYS AS (CASE WHEN ended_at IS NULL THEN room_id END) STORED,
  UNIQUE KEY uq_open_booking_room_assignment (open_booking_room_id),
  UNIQUE KEY uq_open_physical_room_assignment (open_room_id),
  KEY idx_assignment_room_history (room_id,started_at),
  KEY idx_assignment_line_history (booking_room_id,started_at),
  CONSTRAINT chk_assignment_period CHECK (ended_at IS NULL OR ended_at>=started_at),
  CONSTRAINT fk_assignment_line FOREIGN KEY (booking_room_id) REFERENCES booking_rooms(id),
  CONSTRAINT fk_assignment_room FOREIGN KEY (room_id) REFERENCES rooms(room_id),
  CONSTRAINT fk_assignment_staff FOREIGN KEY (staff_id) REFERENCES staff(staff_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO booking_room_assignments(booking_room_id,room_id,started_at,reason)
SELECT d.id,d.room_id,b.check_in_actual,'Chặng đang lưu trú khi cập nhật hệ thống'
FROM booking_rooms d JOIN bookings b ON b.id=d.bookings_id
WHERE d.room_id IS NOT NULL AND b.booking_status='checked_in' AND b.check_in_actual IS NOT NULL;
