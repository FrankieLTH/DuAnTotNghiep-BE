-- Upgrade only the untouched weekend setting from migration 036.
-- Never overwrite an administrator's saved pricing configuration.
UPDATE nightly_policy
SET config = JSON_SET(config, '$.weekend.days', JSON_ARRAY(6, 0), '$.weekend.value', 10),
    revision = revision + 1
WHERE id = 1 AND revision = 0
  AND config->'$.weekend' = CAST('{"days":[5,6],"mode":"percent","value":0}' AS JSON);
