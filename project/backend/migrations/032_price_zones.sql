CREATE TABLE price_zones (
 id TINYINT UNSIGNED PRIMARY KEY,
 percent_change DECIMAL(7,2) NOT NULL,
 CONSTRAINT valid_zone_rate CHECK(percent_change > -100 AND id BETWEEN 1 AND 4)
);
INSERT INTO price_zones VALUES (1,20),(2,10),(3,0),(4,-10);
ALTER TABLE apartments ADD price_zone TINYINT UNSIGNED NOT NULL DEFAULT 3,
 ADD CONSTRAINT apartment_price_zone FOREIGN KEY(price_zone) REFERENCES price_zones(id);
CREATE OR REPLACE SQL SECURITY INVOKER VIEW room_types AS
 SELECT l.id,l.apartment_id,l.grade_id,l.parent_id,l.created_at,g.name,
 ROUND(g.base_price*(100+z.percent_change)/100,0) AS base_price,g.max_occupancy,
 g.child_capacity,g.max_extra_beds,g.extra_bed_price,g.child_surcharge,g.description,g.bed_config,g.area,g.is_active
 FROM room_type_links l JOIN room_grades g ON g.id=l.grade_id
 JOIN apartments a ON a.id=l.apartment_id JOIN price_zones z ON z.id=a.price_zone;
