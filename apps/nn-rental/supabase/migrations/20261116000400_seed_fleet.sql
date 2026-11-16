-- Starting fleet from the N&N "Available Units for Rent" poster.
-- Photos ship with the website (public/assets/fleet/). The owner can replace them,
-- set daily rates (left empty because the poster lists none) and adjust seats in Admin > Vehicles.
-- Seats are the standard capacity for each model; please confirm.
-- Runs only when there are no vehicles yet, so it never overwrites the owner's edits.
insert into public.vehicles (name, model, category, seats, transmission, daily_rate, photo_path, sort_order)
select * from (values
  ('Toyota Hiace Commuter Deluxe (Gray)',  '2025 · Gray',             'van',        15, null,        null::numeric, 'assets/fleet/hiace-gray.webp',       10),
  ('Toyota Hiace Commuter Deluxe (White)', '2025 · White',            'van',        15, null,        null,          'assets/fleet/hiace-white.webp',      20),
  ('Mitsubishi Xpander',                   '2025 · Metallic Silver',  'car',         7, 'automatic', null,          'assets/fleet/xpander-silver.webp',   30),
  ('Toyota Avanza',                        '2025 · Metallic Red',     'car',         7, 'automatic', null,          'assets/fleet/avanza-red.webp',       40),
  ('Toyota Hilux',                         '2026 · Metallic Silver',  'pickup',      5, null,        null,          'assets/fleet/hilux-silver.webp',     50),
  ('Nissan Navara',                        'White',                   'pickup',      5, 'automatic', null,          'assets/fleet/navara-white.webp',     60),
  ('Toyota Vios (Silver)',                 '2026 · Metallic Silver',  'car',         5, 'automatic', null,          'assets/fleet/vios-silver.webp',      70),
  ('Toyota Vios (Gray)',                   '2025 · Metallic Gray',    'car',         5, 'automatic', null,          'assets/fleet/vios-gray.webp',        80),
  ('Mitsubishi Mirage G4',                 '2025 · Metallic Silver',  'car',         5, 'automatic', null,          'assets/fleet/mirage-g4-silver.webp', 90),
  ('Toyota Wigo',                          '2026 · Metallic Gray',    'car',         5, 'automatic', null,          'assets/fleet/wigo-gray.webp',       100),
  ('Suzuki Dzire Hybrid',                  '2026 · Red',              'car',         5, 'automatic', null,          'assets/fleet/dzire-red.webp',       110),
  ('Yamaha Aerox',                         null,                      'motorcycle',  2, 'automatic', null,          'assets/fleet/aerox.webp',           120),
  ('Honda Click 160',                      '160cc',                   'motorcycle',  2, 'automatic', null,          'assets/fleet/click-160.webp',       130),
  ('Honda Beat',                           null,                      'motorcycle',  2, 'automatic', null,          'assets/fleet/beat.webp',            140),
  ('Yamaha Fazzio',                        null,                      'motorcycle',  2, 'automatic', null,          'assets/fleet/fazzio.webp',          150)
) as v(name, model, category, seats, transmission, daily_rate, photo_path, sort_order)
where not exists (select 1 from public.vehicles);
