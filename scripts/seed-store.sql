-- Seed Categories
INSERT OR IGNORE INTO categories (id, name, slug, description, status, created_at) VALUES
  ('cat_pokemon_graded', 'Thẻ Pokémon Đã Thẩm Định', 'the-pokemon-da-tham-dinh', 'Thẻ Pokémon chính hãng đã qua kiểm định PSA / CardVault với chứng nhận độc bản.', 'ACTIVE', unixepoch()),
  ('cat_mystery_bag', 'Túi Mù Mystery Bag', 'tui-mu-mystery-bag', 'Túi mù sưu tầm đảm bảo giá trị, cơ hội mở ra thẻ hiếm PSA 10.', 'ACTIVE', unixepoch()),
  ('cat_booster_box', 'Booster Box & Pack', 'booster-box-pack', 'Hộp thẻ nguyên seal nhập khẩu chính ngạch từ Nhật Bản & US.', 'ACTIVE', unixepoch()),
  ('cat_accessories', 'Phụ Kiện Bảo Quản', 'phu-kien-bao-quan', 'Toploader, sleeve, hộp chống ẩm và case acrylic trưng bày thẻ.', 'ACTIVE', unixepoch());

-- Seed Badges
INSERT OR IGNORE INTO badges (id, name, color, status, created_at) VALUES
  ('bdg_hot', 'Hot', '#ea580c', 'ACTIVE', unixepoch()),
  ('bdg_limited', 'Giới hạn', '#7c3aed', 'ACTIVE', unixepoch()),
  ('bdg_authentic', 'Chính hãng 100%', '#059669', 'ACTIVE', unixepoch());

-- Seed Products
INSERT OR IGNORE INTO products (id, name, slug, description, price, compare_price, image, images, category_id, sold, type, stock, status, has_variants, created_at) VALUES
  (
    'prd_charizard_151_sar',
    'Charizard ex #201/165 — Pokémon 151 Special Illustration Rare (PSA 10)',
    'charizard-ex-201-pokemon-151-psa-10',
    '<p>Thẻ <strong>Charizard ex Special Illustration Rare</strong> thuộc bộ kỷ niệm <em>Scarlet &amp; Violet — 151</em>, đạt điểm tuyệt đối <strong>GEM MINT 10</strong>, vỏ bảo vệ nguyên seal chống tia UV.</p>',
    8900000,
    9800000,
    'https://images.pokemontcg.io/sv3pt5/199_hires.png',
    '["https://images.pokemontcg.io/sv3pt5/199_hires.png"]',
    'cat_pokemon_graded',
    12,
    'NORMAL',
    3,
    'ACTIVE',
    0,
    unixepoch()
  ),
  (
    'prd_umbreon_vmax_alt',
    'Umbreon VMAX #215/203 — Evolving Skies Alternate Art (PSA 10)',
    'umbreon-vmax-215-evolving-skies-psa-10',
    '<p>Siêu phẩm <strong>Moonbreon</strong> được săn đón bậc nhất kỷ nguyên Sword &amp; Shield. Tình trạng bề mặt, góc và centering đạt chuẩn hoàn hảo.</p>',
    28500000,
    31000000,
    'https://images.pokemontcg.io/swsh7/215_hires.png',
    '["https://images.pokemontcg.io/swsh7/215_hires.png"]',
    'cat_pokemon_graded',
    4,
    'NORMAL',
    1,
    'ACTIVE',
    0,
    unixepoch()
  ),
  (
    'prd_pikachu_van_gogh',
    'Pikachu with Grey Felt Hat #085 — Bảo tàng Van Gogh Promo (PSA 10)',
    'pikachu-grey-felt-hat-van-gogh-psa-10',
    '<p>Phiên bản giới hạn hợp tác giữa <strong>Pokémon Center</strong> và <strong>Van Gogh Museum Amsterdam</strong>, giá trị sưu tầm tăng trưởng ổn định.</p>',
    7200000,
    7900000,
    'https://images.pokemontcg.io/svp/85_hires.png',
    '["https://images.pokemontcg.io/svp/85_hires.png"]',
    'cat_pokemon_graded',
    19,
    'NORMAL',
    5,
    'ACTIVE',
    0,
    unixepoch()
  ),
  (
    'prd_mystery_vault_gold',
    'CardVault Gold Mystery Bag — Đảm bảo 1 Thẻ Graded PSA 9–10',
    'cardvault-gold-mystery-bag',
    '<p>Mỗi túi gồm <strong>1 thẻ đã thẩm định PSA 9 hoặc PSA 10</strong> cùng 2 Booster Pack chính hãng. Tỉ lệ trúng thẻ Chase Alt Art lên tới 15%.</p>',
    1950000,
    2400000,
    'https://images.pokemontcg.io/sv2pt5/228_hires.png',
    '["https://images.pokemontcg.io/sv2pt5/228_hires.png"]',
    'cat_mystery_bag',
    46,
    'MYSTERY_BAG',
    18,
    'ACTIVE',
    0,
    unixepoch()
  ),
  (
    'prd_sv2a_151_box_jp',
    'Booster Box Pokémon Card 151 (SV2a) — Tiếng Nhật Nguyên Seal',
    'booster-box-pokemon-151-sv2a-jp',
    '<p>Hộp 20 pack nguyên shrink seal trực tiếp từ Pokémon Center Japan. Cơ hội săn <strong>Master Ball Reverse Holo</strong> và <strong>God Pack</strong>.</p>',
    2650000,
    2900000,
    'https://images.pokemontcg.io/sv3pt5/186_hires.png',
    '["https://images.pokemontcg.io/sv3pt5/186_hires.png"]',
    'cat_booster_box',
    31,
    'NORMAL',
    14,
    'ACTIVE',
    0,
    unixepoch()
  ),
  (
    'prd_acrylic_slab_case',
    'Hộp Acrylic Nam Châm Chống UV Cho Slab PSA / CardVault',
    'hop-acrylic-nam-cham-chong-uv-slab',
    '<p>Chất liệu Acrylic trong suốt độ truyền sáng 98%, khóa nam châm Neodymium 4 góc, chống tia UV 99% bảo vệ màu thẻ dài lâu.</p>',
    290000,
    350000,
    'https://images.pokemontcg.io/swsh12pt5/160_hires.png',
    '["https://images.pokemontcg.io/swsh12pt5/160_hires.png"]',
    'cat_accessories',
    84,
    'NORMAL',
    50,
    'ACTIVE',
    0,
    unixepoch()
  );

-- Seed Product-Badge Assignments
INSERT OR IGNORE INTO product_badge_assignments (product_id, badge_id) VALUES
  ('prd_charizard_151_sar', 'bdg_hot'),
  ('prd_charizard_151_sar', 'bdg_authentic'),
  ('prd_umbreon_vmax_alt', 'bdg_limited'),
  ('prd_umbreon_vmax_alt', 'bdg_authentic'),
  ('prd_pikachu_van_gogh', 'bdg_limited'),
  ('prd_mystery_vault_gold', 'bdg_hot'),
  ('prd_sv2a_151_box_jp', 'bdg_authentic'),
  ('prd_acrylic_slab_case', 'bdg_authentic');
