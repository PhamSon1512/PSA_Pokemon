-- Rebrand CardVault -> VCA TCG.
-- Only rows still holding the old default are updated, so values an admin already customised are kept.
UPDATE settings SET value = 'VCA TCG', updated_at = unixepoch()
WHERE key = 'site.name' AND value = 'CardVault';

UPDATE settings SET value = 'Mystery Card Club · Sưu tầm thẻ Pokémon TCG', updated_at = unixepoch()
WHERE key = 'site.tagline' AND value = 'Xác thực & giao dịch giá trị sưu tầm';

UPDATE settings SET value = 'VCA TCG — Xác thực giá trị. Nâng tầm bộ sưu tập.', updated_at = unixepoch()
WHERE key = 'site.heroTitle' AND value = 'CardVault — Xác thực giá trị. Nâng tầm bộ sưu tập.';
