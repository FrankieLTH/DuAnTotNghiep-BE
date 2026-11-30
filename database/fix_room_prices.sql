-- Idempotent repair for obviously invalid room-type prices.
-- Child variants inherit the parent price when their stored price is clearly invalid.
-- Intentional variant prices such as 770000/800000 are preserved.

START TRANSACTION;

-- Fix parent prices that had test/seed placeholder values
UPDATE room_types SET base_price = 700000 WHERE id = 30 AND base_price < 10000;
UPDATE room_types SET base_price = 2500000 WHERE id = 33 AND base_price < 10000;
UPDATE room_types SET base_price = 1200000 WHERE id = 42 AND base_price < 10000;

UPDATE room_types AS child
JOIN room_types AS parent ON parent.id = child.parent_id
SET child.base_price = parent.base_price
WHERE child.base_price < 10000
   OR child.base_price > 100000000;

-- Known broken seed row in older local databases.
UPDATE room_types
SET base_price = 600000
WHERE id = 1
  AND base_price < 10000;

COMMIT;