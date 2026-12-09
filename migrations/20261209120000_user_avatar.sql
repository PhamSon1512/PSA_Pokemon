-- Self-service profile: optional avatar URL (http/https only, validated in the API).
ALTER TABLE users ADD COLUMN avatar text;
