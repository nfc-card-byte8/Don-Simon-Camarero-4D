-- Datos de ejemplo para desarrollo local (supabase db reset los carga).
-- NO ejecutar en producción.

insert into public.tables (number, label) values
  (1, null), (2, null), (3, null), (4, null), (5, 'Terraza 1'), (6, 'Terraza 2');

with c as (
  insert into public.categories (name_es, name_en, sort_order) values
    ('Bebidas', 'Drinks', 1),
    ('Tapas', 'Tapas', 2),
    ('Postres', 'Desserts', 3)
  returning id, name_es
)
insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, sort_order)
select c.id, p.name_es, p.name_en, p.d_es, p.d_en, p.price, p.ord
from c
join (values
  ('Bebidas', 'Caña',               'Small beer',       null, null, 200, 1),
  ('Bebidas', 'Agua mineral',       'Mineral water',    null, null, 150, 2),
  ('Tapas',   'Patatas bravas',     'Spicy potatoes',   'Con salsa brava casera', 'With homemade spicy sauce', 550, 1),
  ('Tapas',   'Croquetas de jamón', 'Ham croquettes',   '6 unidades', '6 pieces', 750, 2),
  ('Postres', 'Tarta de queso',     'Cheesecake',       null, null, 500, 1)
) as p(cat, name_es, name_en, d_es, d_en, price, ord) on p.cat = c.name_es;

insert into public.product_allergens (product_id, allergen_code)
select p.id, a.code
from public.products p
join (values
  ('Caña', 'gluten'),
  ('Croquetas de jamón', 'gluten'), ('Croquetas de jamón', 'milk'), ('Croquetas de jamón', 'eggs'),
  ('Tarta de queso', 'milk'), ('Tarta de queso', 'eggs'), ('Tarta de queso', 'gluten')
) as a(product, code) on a.product = p.name_es;
