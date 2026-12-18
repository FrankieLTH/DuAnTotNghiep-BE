SET @ddl = IF(EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = 'room_blocks' AND column_name = 'retirement_state'), 'SELECT 1', 'ALTER TABLE room_blocks ADD retirement_state VARCHAR(16) NULL, ADD INDEX due_retirement(retirement_state,from_at)');
PREPARE retirement FROM @ddl;
EXECUTE retirement;
DEALLOCATE PREPARE retirement;
