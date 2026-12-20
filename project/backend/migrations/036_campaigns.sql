-- MySQL 8. Apply once before starting the updated API.
ALTER TABLE price_zones DROP CHECK valid_zone_rate,
 ADD CONSTRAINT valid_zone_rate_dynamic CHECK(percent_change > -100 AND id >= 1);
CREATE TABLE nightly_policy (
 id TINYINT UNSIGNED PRIMARY KEY,
 revision INT UNSIGNED NOT NULL DEFAULT 0,
 config JSON NOT NULL
);
INSERT INTO nightly_policy (id,config) VALUES (1,'{"campaigns":[],"weekend":{"days":[6,0],"mode":"percent","value":10},"round":1000}');
