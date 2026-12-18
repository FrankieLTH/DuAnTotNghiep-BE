-- MySQL 8, run once after 030.
CREATE TABLE floor_templates (
 id INT AUTO_INCREMENT PRIMARY KEY, apartment_id INT NOT NULL, name VARCHAR(100) NOT NULL,
 room_count SMALLINT UNSIGNED NOT NULL, revision INT NOT NULL DEFAULT 1,
 is_default BOOLEAN NOT NULL DEFAULT FALSE,
 default_branch INT GENERATED ALWAYS AS (IF(is_default, apartment_id, NULL)) STORED UNIQUE,
 UNIQUE KEY template_name(apartment_id,name),
 FOREIGN KEY(apartment_id) REFERENCES apartments(id)
);
CREATE TABLE floor_template_items (
 template_id INT NOT NULL, floor_position SMALLINT UNSIGNED NOT NULL, grade_id INT NOT NULL,
 feature_ids JSON NOT NULL, PRIMARY KEY(template_id,floor_position),
 FOREIGN KEY(template_id) REFERENCES floor_templates(id) ON DELETE CASCADE,
 FOREIGN KEY(grade_id) REFERENCES room_grades(id)
);
ALTER TABLE branch_floors ADD template_id INT NULL, ADD template_revision INT NULL,
 ADD FOREIGN KEY(template_id) REFERENCES floor_templates(id);
ALTER TABLE rooms ADD floor_position SMALLINT UNSIGNED NULL, ADD is_customized BOOLEAN NOT NULL DEFAULT FALSE,
 ADD UNIQUE KEY room_position(apartment_id,floor,floor_position);
-- Only backfill unambiguous codes. Keep retired positions reserved.
UPDATE rooms r JOIN (
 SELECT room_id, pos, COUNT(*) OVER(PARTITION BY apartment_id,floor,pos) matches_count
 FROM (
  SELECT r.room_id,r.apartment_id,r.floor,CAST(RIGHT(r.room_number,2) AS UNSIGNED) pos
  FROM rooms r JOIN apartments a ON a.id=r.apartment_id
  WHERE RIGHT(r.room_number,2) REGEXP '^[0-9]{2}$'
    AND (LEFT(r.room_number,CHAR_LENGTH(r.room_number)-2)=CONCAT(a.room_prefix,r.floor)
      OR REGEXP_REPLACE(LEFT(r.room_number,CHAR_LENGTH(r.room_number)-2),'^[A-Za-z]+','')=CAST(r.floor AS BINARY))
 ) codes
) p ON p.room_id=r.room_id SET r.floor_position=p.pos WHERE p.matches_count=1 AND p.pos>0;
