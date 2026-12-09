-- Mystery packs: flexible price tiers + "only one pack on sale at a time".
--
-- price_tiers: JSON array [{"pulls":1,"price":39000},{"pulls":5,"price":185000},...]
--   * must contain pulls = 1; `price` stays = the 1-pull price (backward compatible)
--   * `max_per_open` is kept in sync with the largest tier by the service
--   * NULL = legacy pack: the service derives tiers ×1/×5/×10 (≤ max_per_open) at price × n
ALTER TABLE mystery_packs ADD COLUMN price_tiers TEXT;

-- Only one pack may be ACTIVE. Keep the one the homepage already shows
-- (featured first, then sort order, then newest) and pause the others.
UPDATE mystery_packs
SET status = 'INACTIVE', updated_at = unixepoch()
WHERE status = 'ACTIVE'
  AND deleted_at IS NULL
  AND id <> (
    SELECT id FROM mystery_packs
    WHERE status = 'ACTIVE' AND deleted_at IS NULL
    ORDER BY is_featured DESC, sort_order ASC, created_at DESC
    LIMIT 1
  );
