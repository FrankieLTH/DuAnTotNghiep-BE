CREATE TABLE IF NOT EXISTS maintenance_cases (
  booking_id INT NOT NULL,
  room_id INT NOT NULL,
  apartment_id INT NOT NULL,
  starts_on DATE NOT NULL,
  ends_on DATE NULL,
  reason VARCHAR(400) NOT NULL,
  excluded_rooms JSON NOT NULL,
  reported_by INT NOT NULL,
  reported_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (booking_id,room_id),
  FOREIGN KEY (booking_id) REFERENCES bookings(id) ON DELETE CASCADE
) ENGINE=InnoDB;
