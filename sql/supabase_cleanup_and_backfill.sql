-- Comprehensive Data Audit Fix & Missing Value Backfill (URL-free core migration)
-- 1. Fix Kitamura Camera (id=97) -> Kitamura (Yokohama handbag brand)
-- 2. Standardize mixed Chinese/city names in public.stores.city to English prefectures
-- 3. Backfill missing public.stores.area from address (ward/municipality)
-- 4. Rebuild public.stores.search_text & ensure geom is populated
BEGIN;

UPDATE public.brands
SET name = 'Kitamura',
    name_ja = 'キタムラ',
    name_en = 'Kitamura',
    category = 'fashion',
    updated_at = now()
WHERE id = 97;

UPDATE public.stores AS s
SET city = v.new_city, updated_at = now()
FROM (VALUES
  ('東京', 'Tokyo'),
  ('Chiyoda', 'Tokyo'),
  ('大阪', 'Osaka'),
  ('Hirakata', 'Osaka'),
  ('Moriguchi', 'Osaka'),
  ('千葉', 'Chiba'),
  ('名古屋', 'Aichi'),
  ('Nagoya', 'Aichi'),
  ('札幌', 'Hokkaido'),
  ('Sapporo', 'Hokkaido'),
  ('Hakodate', 'Hokkaido'),
  ('京都', 'Kyoto'),
  ('香川', 'Kagawa'),
  ('Takamatsu', 'Kagawa'),
  ('福岡', 'Fukuoka'),
  ('Kurume', 'Fukuoka'),
  ('沖繩', 'Okinawa'),
  ('仙台', 'Miyagi'),
  ('Sendai', 'Miyagi'),
  ('廣島', 'Hiroshima'),
  ('Fukuyama', 'Hiroshima'),
  ('愛媛', 'Ehime'),
  ('Kashihara', 'Nara'),
  ('Kanazawa', 'Ishikawa'),
  ('Kofu', 'Yamanashi'),
  ('Yokkaichi', 'Mie'),
  ('Kawagoe', 'Saitama'),
  ('埼玉', 'Saitama'),
  ('Sasebo', 'Nagasaki'),
  ('Hamamatsu', 'Shizuoka'),
  ('山口', 'Yamaguchi'),
  ('神戶', 'Hyogo'),
  ('Kobe', 'Hyogo'),
  ('高知', 'Kochi'),
  ('岡山', 'Okayama'),
  ('橫濱', 'Kanagawa'),
  ('Yokohama', 'Kanagawa'),
  ('群馬', 'Gunma'),
  ('Yonago', 'Tottori')
) AS v(old_city, new_city)
WHERE s.city = v.old_city;

UPDATE public.stores
SET area = COALESCE(
      initcap(regexp_replace((regexp_match(address, '([A-Za-z]+[-\s]?ku)\y', 'i'))[1], '\s+', '-', 'g')),
      initcap(regexp_replace((regexp_match(address, '([A-Za-z]+[-\s]?shi)\y', 'i'))[1], '\s+', '-', 'g')),
      initcap(regexp_replace((regexp_match(address, '([A-Za-z]+[-\s]?gun)\y', 'i'))[1], '\s+', '-', 'g')),
      (regexp_match(address, '([一-龥ぁ-んァ-ヶ]{1,6}区)'))[1],
      (regexp_match(address, '([一-龥ぁ-んァ-ヶ]{1,6}市)'))[1]
    ),
    updated_at = now()
WHERE (area IS NULL OR area = '')
  AND address IS NOT NULL AND address <> '';

UPDATE public.stores
SET geom = ST_SetSRID(ST_MakePoint(lng, lat), 4326)::geography,
    updated_at = now()
WHERE geom IS NULL AND lat IS NOT NULL AND lng IS NOT NULL;

UPDATE public.stores AS s
SET search_text = concat_ws(' ', b.name, b.name_ja, b.name_en, s.name, s.city, s.area, s.address),
    updated_at = now()
FROM public.brands AS b
WHERE s.brand_id = b.id;

COMMIT;
