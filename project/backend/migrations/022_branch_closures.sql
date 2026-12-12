ALTER TABLE apartments
  ADD COLUMN closure_start DATE NULL,
  ADD COLUMN closure_end DATE NULL,
  ADD CONSTRAINT chk_apartment_closure_dates CHECK (
    closure_end IS NULL OR (closure_start IS NOT NULL AND closure_end >= closure_start)
  );

ALTER TABLE room_types ADD UNIQUE KEY uq_room_type_branch (id, apartment_id);

ALTER TABLE rooms ADD CONSTRAINT fk_room_type_in_same_branch
  FOREIGN KEY (room_type_id, apartment_id) REFERENCES room_types (id, apartment_id);
