-- The public layout now reads real settings. The phase-1 seed had both chat bubbles 'false', but the
-- site always showed them (settings were never wired). Keep that behaviour for rows nobody has edited.
UPDATE settings SET value = 'true'
WHERE key IN ('chat.zalo.enabled', 'chat.messenger.enabled') AND value = 'false' AND updated_at IS NULL;
