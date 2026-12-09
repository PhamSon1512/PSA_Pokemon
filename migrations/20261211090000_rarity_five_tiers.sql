-- Five rarity tiers (Mythic, Legendary, Epic, Rare, Common). "Uncommon" is folded into Common,
-- in the pack cards and in the snapshots kept on pulls, owned cards and delivery items.
UPDATE mystery_pack_cards SET rarity = 'COMMON' WHERE rarity = 'UNCOMMON';
UPDATE mystery_pulls SET card_rarity = 'COMMON' WHERE card_rarity = 'UNCOMMON';
UPDATE user_mystery_cards SET card_rarity = 'COMMON' WHERE card_rarity = 'UNCOMMON';
UPDATE delivery_request_items SET card_rarity = 'COMMON' WHERE card_rarity = 'UNCOMMON';
