-- Keep staff IDs, branch assignments and audit references intact.
START TRANSACTION;
UPDATE staff SET role_id=2, is_blocked=IF(apartment_id IS NULL,1,is_blocked) WHERE role_id=3;
DELETE FROM roles WHERE role_id=3 AND role_name='receptionist' AND NOT EXISTS(SELECT 1 FROM staff WHERE role_id=3) AND NOT EXISTS(SELECT 1 FROM users WHERE role_id=3);
COMMIT;
