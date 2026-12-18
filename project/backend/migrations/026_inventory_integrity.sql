-- Apply after 025. Rehearse with foreign_key_checks enabled on a restored backup.
-- Preserve booking, payment, staff and catalog history with the default RESTRICT actions.
ALTER TABLE payments
  ADD UNIQUE KEY uq_payments_id_booking (id, booking_id);

ALTER TABLE refunds
  ADD KEY idx_refunds_booking (booking_id),
  ADD KEY idx_refunds_payment_booking (payment_id, booking_id),
  ADD CONSTRAINT fk_refunds_booking FOREIGN KEY (booking_id) REFERENCES bookings(id),
  ADD CONSTRAINT fk_refunds_payment_booking FOREIGN KEY (payment_id, booking_id)
    REFERENCES payments(id, booking_id);

ALTER TABLE rooms
  ADD UNIQUE KEY uq_rooms_id_apartment (room_id, apartment_id);

ALTER TABLE bookings
  ADD KEY idx_bookings_room_apartment (room_id, apartment_id),
  ADD KEY idx_bookings_type_apartment (room_type_id, apartment_id),
  ADD CONSTRAINT fk_bookings_room_in_apartment FOREIGN KEY (room_id, apartment_id)
    REFERENCES rooms(room_id, apartment_id),
  ADD CONSTRAINT fk_bookings_type_in_apartment FOREIGN KEY (room_type_id, apartment_id)
    REFERENCES room_type_links(id, apartment_id);

-- The composite keys above also validate the optional room/type IDs.
ALTER TABLE bookings
  DROP FOREIGN KEY FK_0b0fc32fe6bd0119e281628df7a,
  DROP FOREIGN KEY FK_40f3a4371f8958e374448103eac;

-- InnoDB may discard the implicit indexes once the composite indexes exist.
-- A dump/restore recreates them as explicit indexes, so drop only those still present.
SET @old_booking_indexes = (
  SELECT GROUP_CONCAT(DISTINCT CONCAT('DROP INDEX `', INDEX_NAME, '`') ORDER BY INDEX_NAME SEPARATOR ', ')
  FROM information_schema.STATISTICS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'bookings'
    AND INDEX_NAME IN ('FK_0b0fc32fe6bd0119e281628df7a', 'FK_40f3a4371f8958e374448103eac')
);
SET @drop_booking_indexes = IFNULL(CONCAT('ALTER TABLE bookings ', @old_booking_indexes), 'DO 0');
PREPARE drop_booking_indexes FROM @drop_booking_indexes;
EXECUTE drop_booking_indexes;
DEALLOCATE PREPARE drop_booking_indexes;

ALTER TABLE closure_previews
  ADD KEY idx_closure_previews_actor (actor),
  ADD CONSTRAINT fk_closure_previews_staff FOREIGN KEY (actor) REFERENCES staff(staff_id);

ALTER TABLE room_images
  ADD KEY idx_room_images_type_room (room_types_id, room_id),
  ADD CONSTRAINT fk_room_images_type_link FOREIGN KEY (room_types_id) REFERENCES room_type_links(id);

ALTER TABLE room_amenities
  ADD KEY idx_room_amenities_type (room_types_id),
  ADD CONSTRAINT fk_room_amenities_type_link FOREIGN KEY (room_types_id) REFERENCES room_type_links(id);

-- The primary key already starts with room_id and supports the same FK and lookups.
ALTER TABLE physical_room_features
  DROP INDEX IDX_34945f95f8d8bf256721b5faaf;
