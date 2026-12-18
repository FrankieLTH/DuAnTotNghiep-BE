SET NAMES utf8mb4;
-- Apply once to a backed up MySQL 8 schema after 024. Do not merge differently
-- priced products by name. Keep old type IDs as booking/inventory keys.
ALTER TABLE apartments ADD branch_code VARCHAR(32) NULL UNIQUE, ADD room_prefix VARCHAR(12) NOT NULL DEFAULT '';
UPDATE apartments SET branch_code=CONCAT('CN',id);
CREATE TABLE branch_floors (
  apartment_id INT NOT NULL, floor INT NOT NULL, label VARCHAR(80) NOT NULL,
  is_hidden BOOLEAN NOT NULL DEFAULT FALSE, PRIMARY KEY(apartment_id,floor),
  FOREIGN KEY (apartment_id) REFERENCES apartments(id)
);
INSERT INTO branch_floors(apartment_id,floor,label)
  SELECT DISTINCT apartment_id,floor,CONCAT('Tầng ',floor) FROM rooms;
ALTER TABLE rooms MODIFY room_type_id INT NULL, ADD hidden_direct BOOLEAN NOT NULL DEFAULT FALSE,
  ADD CONSTRAINT fk_physical_floor FOREIGN KEY(apartment_id,floor) REFERENCES branch_floors(apartment_id,floor);
UPDATE rooms SET hidden_direct=is_hidden;

CREATE TABLE room_grades (
  id INT AUTO_INCREMENT PRIMARY KEY, code VARCHAR(32) NOT NULL UNIQUE, name VARCHAR(255) NOT NULL,
  base_price DECIMAL(12,2) NOT NULL, max_occupancy INT NOT NULL, child_capacity INT NOT NULL,
  max_extra_beds INT NOT NULL, extra_bed_price DECIMAL(12,2) NOT NULL, child_surcharge DECIMAL(12,2) NOT NULL,
  description TEXT, bed_config VARCHAR(255) NOT NULL, area INT NOT NULL, is_active BOOLEAN NOT NULL,
  images JSON NOT NULL, amenity_ids JSON NOT NULL, revision INT NOT NULL DEFAULT 1
);
INSERT INTO room_grades
SELECT t.id,CONCAT('HP',t.id),t.name,t.base_price,t.max_occupancy,t.child_capacity,t.max_extra_beds,
 t.extra_bed_price,t.child_surcharge,t.description,t.bed_config,t.area,t.is_active,
 COALESCE((SELECT JSON_ARRAYAGG(i.image_url) FROM room_images i WHERE i.room_types_id=t.id AND i.room_id IS NULL),JSON_ARRAY()),
 COALESCE((SELECT JSON_ARRAYAGG(a.amenity_id) FROM room_amenities a WHERE a.room_types_id=t.id AND a.room_id IS NULL),JSON_ARRAY()),1
FROM room_types t;
RENAME TABLE room_types TO room_type_links;
ALTER TABLE room_type_links ADD grade_id INT NULL;
UPDATE room_type_links SET grade_id=id;
ALTER TABLE room_type_links MODIFY grade_id INT NOT NULL,
 ADD UNIQUE KEY uq_grade_link (apartment_id,grade_id), ADD FOREIGN KEY (grade_id) REFERENCES room_grades(id);
-- Existing FK references follow the rename. Old values are retained for audit.
CREATE SQL SECURITY INVOKER VIEW room_types AS
 SELECT l.id,l.apartment_id,l.grade_id,l.parent_id,l.created_at,g.name,g.base_price,g.max_occupancy,
 g.child_capacity,g.max_extra_beds,g.extra_bed_price,g.child_surcharge,g.description,g.bed_config,g.area,g.is_active
 FROM room_type_links l JOIN room_grades g ON g.id=l.grade_id;

RENAME TABLE room_feature_map TO physical_room_features;
ALTER TABLE physical_room_features ADD enabled BOOLEAN NOT NULL DEFAULT TRUE;
CREATE SQL SECURITY INVOKER VIEW room_feature_map AS
 SELECT room_id,feature_id FROM physical_room_features WHERE enabled=1;

CREATE TABLE closure_previews (
 token CHAR(48) PRIMARY KEY, actor INT NOT NULL, fingerprint CHAR(64) NOT NULL,
 expires_at DATETIME NOT NULL, used_at DATETIME NULL
);
CREATE TABLE closure_notices (
 id INT AUTO_INCREMENT PRIMARY KEY, event_key VARCHAR(150) NOT NULL UNIQUE, booking_id INT NOT NULL,
 recipient VARCHAR(255) NOT NULL, subject VARCHAR(255) NOT NULL, body TEXT NOT NULL,
 attempts INT NOT NULL DEFAULT 0, next_try DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
 sent_at DATETIME NULL, INDEX pending_notices(sent_at,next_try), FOREIGN KEY(booking_id) REFERENCES bookings(id)
);
