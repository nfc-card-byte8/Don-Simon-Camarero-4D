-- Carta real de Don Simón para Supabase (producción o local).
-- Generada desde la carta NFC (repo nfc-card-byte8/Don-Simon-): 17 categorías, 121 productos.
-- Uso: SQL Editor de Supabase → pegar y ejecutar UNA vez con la carta vacía.
--   Si ya hay categorías, no hace nada (aviso). Para recargar, borra antes productos y categorías.
-- Precios en céntimos con IVA incluido. Productos sin precio en la carta original («Consultar»)
-- se crean ocultos (active=false) con precio 0: ponles precio y actívalos en Panel → Carta.
-- Alérgenos ORIENTATIVOS (asignados sin receta): el restaurante debe revisarlos.
-- Las fotos se sirven desde la web (/carta/*.webp, carpeta web/public/carta).

do $$
declare
  c uuid;
  p uuid;
begin
  if exists (select 1 from public.categories) then
    raise notice 'La carta ya tiene categorías: no se carga nada.';
    return;
  end if;

  -- Nuestras Empanadas
  insert into public.categories (name_es, name_en, description_es, description_en, sort_order)
  values ('Nuestras Empanadas', 'Our Empanadas', 'De elaboración propia', 'Made in-house', 1) returning id into c;
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Salteña Mixta', 'Mixed Salteña', 'Empanada al horno rellena de ternera y pollo con aceituna y especias. Muy jugosa y semipicante.', 'Oven-baked empanada filled with beef and chicken, olive and spices. Very juicy and medium-spicy.', 310, '/carta/saltenas.webp', true, 1) returning id into p;
  insert into public.product_allergens (product_id, allergen_code) values (p, 'gluten');
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Salteña de Pollo', 'Chicken Salteña', 'Empanada al horno rellena de pollo, especias y aceituna. Muy jugosa y semipicante.', 'Oven-baked empanada filled with chicken, spices and olive. Very juicy and medium-spicy.', 310, '/carta/saltenas.webp', true, 2) returning id into p;
  insert into public.product_allergens (product_id, allergen_code) values (p, 'gluten');
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Empanada de Pollo', 'Chicken Empanada', 'Empanada frita rellena de mucho pollo, especias, patatas y guisantes.', 'Fried empanada packed with chicken, spices, potato and peas.', 310, '/carta/emp-pollo.webp', true, 3) returning id into p;
  insert into public.product_allergens (product_id, allergen_code) values (p, 'gluten');
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Empanada de Ternera', 'Beef Empanada', 'Empanada frita rellena de ternera, huevo, cebolleta y especias.', 'Fried empanada filled with beef, egg, spring onion and spices.', 310, '/carta/emp-ternera.webp', true, 4) returning id into p;
  insert into public.product_allergens (product_id, allergen_code) values (p, 'gluten'), (p, 'eggs');
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Empanada Colombiana', 'Colombian Empanada', 'Empanada de maíz rellena de ternera, patata y especias.', 'Corn-flour empanada filled with beef, potato and spices.', 280, 'https://thumb.wikimedia.org/wikipedia/commons/thumb/5/5d/Empanada_colombiana.jpg/500px-Empanada_colombiana.jpg', true, 5);
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Empanada de Queso Frita', 'Fried Cheese Empanada', 'Empanada de 4 quesos, frita.', 'Four-cheese empanada, fried.', 290, 'https://thumb.wikimedia.org/wikipedia/commons/thumb/2/2a/Empanada_de_queso_El_Bosque_Yokohama_02.jpg/500px-Empanada_de_queso_El_Bosque_Yokohama_02.jpg', true, 6) returning id into p;
  insert into public.product_allergens (product_id, allergen_code) values (p, 'gluten'), (p, 'milk'), (p, 'eggs');
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Empanada de Queso al Horno', 'Baked Cheese Empanada', 'Empanada de 4 quesos, horneada.', 'Four-cheese empanada, oven-baked.', 290, 'https://thumb.wikimedia.org/wikipedia/commons/thumb/c/cf/Empanada_de_queso_El_Bosque_Yokohama_01.jpg/500px-Empanada_de_queso_El_Bosque_Yokohama_01.jpg', true, 7) returning id into p;
  insert into public.product_allergens (product_id, allergen_code) values (p, 'gluten'), (p, 'milk'), (p, 'eggs');
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Empanada de Jamón York y Queso', 'Ham & Cheese Empanada', 'Empanada de jamón York y queso.', 'Ham and cheese empanada.', 280, 'https://thumb.wikimedia.org/wikipedia/commons/thumb/9/9d/Empanadas_argentinas_fritas_de_jam%C3%B3n_y_queso_%28Argentina%29.jpg/500px-Empanadas_argentinas_fritas_de_jam%C3%B3n_y_queso_%28Argentina%29.jpg', true, 8) returning id into p;
  insert into public.product_allergens (product_id, allergen_code) values (p, 'gluten'), (p, 'milk');
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Empanada Caprese', 'Caprese Empanada', 'Empanada de queso, tomate cherry y albahaca.', 'Cheese, cherry tomato and basil empanada.', 280, 'https://thumb.wikimedia.org/wikipedia/commons/thumb/7/77/Empanadas_de_carne_%28al_horno%29.jpg/500px-Empanadas_de_carne_%28al_horno%29.jpg', true, 9) returning id into p;
  insert into public.product_allergens (product_id, allergen_code) values (p, 'gluten'), (p, 'milk');
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Pan de Queso (chipa, cuñapé, pan de bono)', 'Cheese Bread (chipa, cuñapé, pan de bono)', 'Pan elaborado con harina de mandioca y queso, asado al horno.', 'Bread made with cassava flour and cheese, oven-baked.', 190, '/carta/cunape.webp', true, 10) returning id into p;
  insert into public.product_allergens (product_id, allergen_code) values (p, 'milk');

  -- Humitas y carimañolas
  insert into public.categories (name_es, name_en, description_es, description_en, sort_order)
  values ('Humitas y carimañolas', 'Humitas & Carimañolas', 'Maíz y yuca', 'Corn & cassava', 2) returning id into c;
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Humita', 'Humita (sweet corn cake)', 'Elaborada con maíz y queso, envuelta en hoja de maíz.', 'Made with corn and cheese, wrapped in a corn husk.', 450, '/carta/humita.webp', true, 1) returning id into p;
  insert into public.product_allergens (product_id, allergen_code) values (p, 'milk');
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Carimañola de Queso', 'Cheese Carimañola', 'Bollito de yuca (mandioca) relleno de queso mozzarella.', 'Cassava (yuca) dough ball filled with mozzarella cheese.', 350, '/carta/carimanola.webp', true, 2) returning id into p;
  insert into public.product_allergens (product_id, allergen_code) values (p, 'milk');
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Carimañola de Ternera', 'Beef Carimañola', 'Yuca (mandioca) rellena de ternera y uvas pasas.', 'Cassava (yuca) filled with beef and raisins.', 580, 'https://thumb.wikimedia.org/wikipedia/commons/thumb/6/66/Carima%C3%B1olas_por_dentro.jpg/500px-Carima%C3%B1olas_por_dentro.jpg', true, 3);
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Papas Rellenas', 'Stuffed Potatoes (papas rellenas)', 'Patata rellena de ternera, aceituna, uvas pasas y huevo.', 'Potato stuffed with beef, olive, raisins and egg.', 580, 'https://thumb.wikimedia.org/wikipedia/commons/thumb/6/69/Papa_rellena_de_Puerto_Rico.jpg/500px-Papa_rellena_de_Puerto_Rico.jpg', true, 4) returning id into p;
  insert into public.product_allergens (product_id, allergen_code) values (p, 'eggs');

  -- Combos
  insert into public.categories (name_es, name_en, description_es, description_en, sort_order)
  values ('Combos', 'Combos', null, null, 3) returning id into c;
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Combo 1', 'Combo 1', 'Pollo 2 piezas, patatas fritas, arroz frito tres delicias (guisante, zanahoria y huevo) y bebida a elegir.', '2 pieces of chicken, fries, "three delights" fried rice (peas, carrot and egg) and a drink of your choice.', 1390, '/carta/combo1.webp', true, 1) returning id into p;
  insert into public.product_allergens (product_id, allergen_code) values (p, 'gluten'), (p, 'eggs'), (p, 'soy');
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Combo 2', 'Combo 2', 'Pollo 2 piezas, patatas fritas, arroz frito tres delicias (guisante, zanahoria y huevo), plátano frito y bebida a elegir.', '2 pieces of chicken, fries, "three delights" fried rice (peas, carrot and egg), fried plantain and a drink of your choice.', 1490, '/carta/combo2.webp', true, 2) returning id into p;
  insert into public.product_allergens (product_id, allergen_code) values (p, 'gluten'), (p, 'eggs'), (p, 'soy');
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Combo 3', 'Combo 3', 'Pollo 2 piezas, yuca frita, arroz frito tres delicias (guisante, zanahoria y huevo), plátano frito y bebida a elegir.', '2 pieces of chicken, fried cassava, "three delights" fried rice (peas, carrot and egg), fried plantain and a drink of your choice.', 1590, 'https://thumb.wikimedia.org/wikipedia/commons/thumb/3/34/Pollo_cinco_sabores_-_Cajamarca.JPG/500px-Pollo_cinco_sabores_-_Cajamarca.JPG', true, 3) returning id into p;
  insert into public.product_allergens (product_id, allergen_code) values (p, 'gluten'), (p, 'eggs'), (p, 'soy');

  -- Menú de Pollo Frito
  insert into public.categories (name_es, name_en, description_es, description_en, sort_order)
  values ('Menú de Pollo Frito', 'Fried Chicken Menus', null, null, 4) returning id into c;
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Menú 2 Piezas', '2-Piece Chicken Menu', 'Pollo 2 piezas, patatas fritas y bebida a elegir.', '2 pieces of chicken, fries and a drink of your choice.', 990, 'https://thumb.wikimedia.org/wikipedia/commons/thumb/4/46/Fried_chicken333.jpg/500px-Fried_chicken333.jpg', true, 1) returning id into p;
  insert into public.product_allergens (product_id, allergen_code) values (p, 'gluten');
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Menú Alitas Broaster 5 Piezas', 'Broaster Wings Menu, 5 Pieces', '5 alitas broaster, patatas fritas y bebida a elegir.', '5 broaster wings, fries and a drink of your choice.', 800, 'https://thumb.wikimedia.org/wikipedia/commons/thumb/d/d5/Fried_Chicken_Wings_%2854282490120%29.jpg/500px-Fried_Chicken_Wings_%2854282490120%29.jpg', true, 2) returning id into p;
  insert into public.product_allergens (product_id, allergen_code) values (p, 'gluten');
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Menú Alitas BBQ 5 Piezas', 'BBQ Wings Menu, 5 Pieces', '5 alitas a la barbacoa, patatas fritas y bebida a elegir.', '5 BBQ wings, fries and a drink of your choice.', 800, 'https://upload.wikimedia.org/wikipedia/commons/1/18/Wings-fries-basket.jpg', true, 3);
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Menú 3 Piezas', '3-Piece Chicken Menu', 'Pollo 3 piezas, patatas fritas y bebida a elegir.', '3 pieces of chicken, fries and a drink of your choice.', 1290, 'https://thumb.wikimedia.org/wikipedia/commons/thumb/a/aa/Korean_fried_chicken_240206.jpg/500px-Korean_fried_chicken_240206.jpg', true, 4) returning id into p;
  insert into public.product_allergens (product_id, allergen_code) values (p, 'gluten');
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Menú Alitas Broaster 10 Piezas', 'Broaster Wings Menu, 10 Pieces', '10 alitas broaster, patatas fritas y bebida a elegir.', '10 broaster wings, fries and a drink of your choice.', 1350, 'https://thumb.wikimedia.org/wikipedia/commons/thumb/f/f7/French_fries_and_fried_chicken_wings%2C_Everything_with_Fries%2C_Holland_Village%2C_Singapore_-_20121021.jpg/500px-French_fries_and_fried_chicken_wings%2C_Everything_with_Fries%2C_Holland_Village%2C_Singapore_-_20121021.jpg', true, 5) returning id into p;
  insert into public.product_allergens (product_id, allergen_code) values (p, 'gluten');
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Menú Alitas BBQ 10 Piezas', 'BBQ Wings Menu, 10 Pieces', '10 alitas a la barbacoa, patatas fritas y bebida a elegir.', '10 BBQ wings, fries and a drink of your choice.', 1350, '/carta/bbq10.webp', true, 6);
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Menú 6 Piezas', '6-Piece Chicken Menu', 'Pollo 6 piezas, patatas fritas y 2 bebidas a elegir.', '6 pieces of chicken, fries and 2 drinks of your choice.', 2400, '/carta/pollo6.webp', true, 7) returning id into p;
  insert into public.product_allergens (product_id, allergen_code) values (p, 'gluten');

  -- Pollo Asado
  insert into public.categories (name_es, name_en, description_es, description_en, sort_order)
  values ('Pollo Asado', 'Roast Chicken', null, null, 5) returning id into c;
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Pollo Asado', 'Roast Chicken', '2 piezas de pollo, patatas fritas y fideos fritos.', '2 pieces of chicken, fries and fried noodles.', 1450, '/carta/pollo-asado.webp', true, 1) returning id into p;
  insert into public.product_allergens (product_id, allergen_code) values (p, 'gluten'), (p, 'eggs'), (p, 'soy');
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Pollo Asado con Plátano', 'Roast Chicken with Plantain', '2 piezas de pollo, patatas fritas, plátano frito y fideos fritos.', '2 pieces of chicken, fries, fried plantain and fried noodles.', 1550, '/carta/pollo-asado2.webp', true, 2) returning id into p;
  insert into public.product_allergens (product_id, allergen_code) values (p, 'gluten'), (p, 'eggs'), (p, 'soy');

  -- Menú Milanesa
  insert into public.categories (name_es, name_en, description_es, description_en, sort_order)
  values ('Menú Milanesa', 'Milanesa Menu', null, null, 6) returning id into c;
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Milanesa de Ternera', 'Beef Milanesa (breaded cutlet)', 'Filete de ternera empanado, ensalada, patatas fritas y bebida a elegir.', 'Breaded beef cutlet, salad, fries and a drink of your choice.', 1390, '/carta/milanesa.webp', true, 1) returning id into p;
  insert into public.product_allergens (product_id, allergen_code) values (p, 'gluten'), (p, 'eggs');
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Milanesa de Pollo', 'Chicken Milanesa (breaded cutlet)', 'Filete de pollo empanado, ensalada, patatas fritas y bebida a elegir.', 'Breaded chicken cutlet, salad, fries and a drink of your choice.', 1390, '/carta/milanesa.webp', true, 2) returning id into p;
  insert into public.product_allergens (product_id, allergen_code) values (p, 'gluten'), (p, 'eggs');

  -- Salchipapa
  insert into public.categories (name_es, name_en, description_es, description_en, sort_order)
  values ('Salchipapa', 'Salchipapa (sausage & fries)', null, null, 7) returning id into c;
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Salchipapa', 'Salchipapa (sausage & fries)', 'Salchichas salteadas, patatas fritas y bebida a elegir.', 'Sautéed sausages, fries and a drink of your choice.', 800, '/carta/salchipapa.webp', true, 1);

  -- Arepas
  insert into public.categories (name_es, name_en, description_es, description_en, sort_order)
  values ('Arepas', 'Arepas (corn patties)', 'Hechas con maíz', 'Made with corn', 8) returning id into c;
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Arepa Vegetariana', 'Vegetarian Arepa', 'De maíz, rellena de lechuga, tomate, aguacate, huevo duro y especias.', 'Corn arepa filled with lettuce, tomato, avocado, hard-boiled egg and spices.', 700, 'https://thumb.wikimedia.org/wikipedia/commons/thumb/d/d9/Colombian_Food%2C_Arepas.jpg/500px-Colombian_Food%2C_Arepas.jpg', true, 1) returning id into p;
  insert into public.product_allergens (product_id, allergen_code) values (p, 'eggs');
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Arepa Reina Pepiada', 'Reina Pepiada Arepa', 'De maíz, rellena de pollo, aguacate, queso y especias.', 'Corn arepa filled with chicken, avocado, cheese and spices.', 700, '/carta/arepas.webp', true, 2) returning id into p;
  insert into public.product_allergens (product_id, allergen_code) values (p, 'milk'), (p, 'eggs');
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Arepa de Ternera y Queso', 'Beef & Cheese Arepa', 'De maíz, rellena de ternera, queso y salsa rosa.', 'Corn arepa filled with beef, cheese and pink sauce.', 700, 'https://thumb.wikimedia.org/wikipedia/commons/thumb/d/d8/Arepa_de_carne_mechada.jpg/500px-Arepa_de_carne_mechada.jpg', true, 3) returning id into p;
  insert into public.product_allergens (product_id, allergen_code) values (p, 'milk'), (p, 'eggs');
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Arepa de Queso', 'Cheese Arepa', 'De maíz, rellena de queso.', 'Corn arepa filled with cheese.', 450, 'https://thumb.wikimedia.org/wikipedia/commons/thumb/7/75/Arepa_de_queso_by_jslander.png/500px-Arepa_de_queso_by_jslander.png', true, 4) returning id into p;
  insert into public.product_allergens (product_id, allergen_code) values (p, 'milk');

  -- Extras
  insert into public.categories (name_es, name_en, description_es, description_en, sort_order)
  values ('Extras', 'Sides', null, null, 9) returning id into c;
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Plátano Verde', 'Green Plantain', 'Patacón.', 'Fried green plantain (patacón).', 500, 'https://thumb.wikimedia.org/wikipedia/commons/thumb/3/3b/Patacones_con_queso_-_Barranquilla.jpg/500px-Patacones_con_queso_-_Barranquilla.jpg', true, 1);
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Arroz Frito', 'Fried Rice', 'Arroz frito tres delicias (guisante, zanahoria y huevo).', '"Three delights" fried rice (peas, carrot and egg).', 500, '/carta/arroz-frito.webp', true, 2) returning id into p;
  insert into public.product_allergens (product_id, allergen_code) values (p, 'eggs'), (p, 'soy'), (p, 'gluten');
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Plátano Dulce Frito', 'Fried Sweet Plantain', 'Rodajas de plátano maduro fritas, doradas y tiernas, con dulzor natural.', 'Fried ripe plantain slices, golden and tender, naturally sweet.', 500, 'https://thumb.wikimedia.org/wikipedia/commons/thumb/0/08/Fried_ripe_plantain.jpg/500px-Fried_ripe_plantain.jpg', true, 3);
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Yuca Frita', 'Fried Cassava (Yuca)', 'Trozos de yuca (mandioca) frita.', 'Fried cassava (yuca) pieces.', 500, 'https://thumb.wikimedia.org/wikipedia/commons/thumb/8/85/Mandioca_frita_en_restaurante_de_Argentina.jpg/500px-Mandioca_frita_en_restaurante_de_Argentina.jpg', true, 4);
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Patatas Fritas', 'French Fries', 'Patatas cortadas y fritas.', 'Freshly cut fried potatoes.', 450, 'https://thumb.wikimedia.org/wikipedia/commons/thumb/8/83/French_Fries.JPG/500px-French_Fries.JPG', true, 5);

  -- Bocadillos
  insert into public.categories (name_es, name_en, description_es, description_en, sort_order)
  values ('Bocadillos', 'Baguettes', 'Pan rústico · Extras: queso 2,00 € · huevo 2,50 € · beicon 3,50 € · patatas 3,50 €', 'Rustic bread · Extras: cheese €2.00 · egg €2.50 · bacon €3.50 · fries €3.50', 10) returning id into c;
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Bocadillo de Aguacate', 'Avocado Baguette', 'Pan rústico, base de lechuga, tomate y aguacate.', 'Rustic bread with a lettuce base, tomato and avocado.', 650, '/carta/boc-aguacate.webp', true, 1) returning id into p;
  insert into public.product_allergens (product_id, allergen_code) values (p, 'gluten');
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Bocadillo de Atún', 'Tuna Baguette', 'Pan rústico relleno de atún, especias, ensalada de tomate, lechuga y aceituna. Muy jugoso.', 'Rustic bread filled with tuna, spices, tomato salad, lettuce and olive. Very juicy.', 650, 'https://thumb.wikimedia.org/wikipedia/commons/thumb/8/88/Bocadillo_at%C3%BAn.JPG/500px-Bocadillo_at%C3%BAn.JPG', true, 2) returning id into p;
  insert into public.product_allergens (product_id, allergen_code) values (p, 'gluten'), (p, 'fish');
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Bocadillo de Pollo', 'Chicken Baguette', 'Pan rústico relleno de pollo, queso, especias, ensalada y mayonesa. Muy jugoso.', 'Rustic bread filled with chicken, cheese, spices, salad and mayonnaise. Very juicy.', 650, '/carta/boc-pollo.webp', true, 3) returning id into p;
  insert into public.product_allergens (product_id, allergen_code) values (p, 'gluten'), (p, 'milk'), (p, 'eggs');
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Bocadillo de Lomo', 'Pork Loin Baguette', 'Pan rústico relleno de lomo, queso, especias y ensalada. Muy jugoso.', 'Rustic bread filled with pork loin, cheese, spices and salad. Very juicy.', 650, 'https://thumb.wikimedia.org/wikipedia/commons/thumb/8/82/3.-BOCADILLO-LOMO-Y-QUESO-min-scaled.jpg/500px-3.-BOCADILLO-LOMO-Y-QUESO-min-scaled.jpg', true, 4) returning id into p;
  insert into public.product_allergens (product_id, allergen_code) values (p, 'gluten'), (p, 'milk');
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Bocadillo de Beicon', 'Bacon Baguette', 'Pan rústico relleno de beicon, queso, especias y ensalada. Muy jugoso.', 'Rustic bread filled with bacon, cheese, spices and salad. Very juicy.', 650, 'https://thumb.wikimedia.org/wikipedia/commons/thumb/a/a9/Bocadillo_Espa%C3%B1ol.jpg/500px-Bocadillo_Espa%C3%B1ol.jpg', true, 5) returning id into p;
  insert into public.product_allergens (product_id, allergen_code) values (p, 'gluten'), (p, 'milk');
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Bocadillo de Tortilla', 'Omelette Baguette', 'Pan rústico relleno de tortilla de huevo, queso, especias y ensalada. Muy jugoso.', 'Rustic bread filled with egg omelette, cheese, spices and salad. Very juicy.', 500, 'https://thumb.wikimedia.org/wikipedia/commons/thumb/e/e2/Bocadillo_de_Tortilla_de_patatas_-_34.jpg/500px-Bocadillo_de_Tortilla_de_patatas_-_34.jpg', true, 6) returning id into p;
  insert into public.product_allergens (product_id, allergen_code) values (p, 'gluten'), (p, 'eggs'), (p, 'milk');
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Bocadillo de Milanesa (Ternera o Pollo)', 'Milanesa Baguette (Beef or Chicken)', 'Pan rústico relleno de milanesa frita con queso, especias y ensalada. Muy jugoso.', 'Rustic bread filled with fried breaded cutlet, cheese, spices and salad. Very juicy.', 700, 'https://thumb.wikimedia.org/wikipedia/commons/thumb/9/94/S%C3%A1ndwich_de_milanesa_tucumano.jpg/500px-S%C3%A1ndwich_de_milanesa_tucumano.jpg', true, 7) returning id into p;
  insert into public.product_allergens (product_id, allergen_code) values (p, 'gluten'), (p, 'eggs'), (p, 'milk');
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Bocadillo de Jamón Serrano y Queso', 'Serrano Ham & Cheese Baguette', 'Pan rústico relleno de jamón serrano y queso, con ensalada.', 'Rustic bread filled with Serrano ham and cheese, with salad.', 480, 'https://thumb.wikimedia.org/wikipedia/commons/thumb/1/16/Bocadillo_de_Jam%C3%B3n_Serrano_-_travelwayoflife.jpg/500px-Bocadillo_de_Jam%C3%B3n_Serrano_-_travelwayoflife.jpg', true, 8) returning id into p;
  insert into public.product_allergens (product_id, allergen_code) values (p, 'gluten'), (p, 'milk');
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Bocadillo de Jamón York y Queso', 'Ham & Cheese Baguette', 'Pan rústico relleno de jamón York y queso, con ensalada.', 'Rustic bread filled with cooked ham and cheese, with salad.', 480, 'https://thumb.wikimedia.org/wikipedia/commons/thumb/a/a2/Caf%C3%A9_con_leche_y_bocata_de_jam%C3%B3n_serrano_con_queso.001_-_Valen%C3%A7a_do_Minho.jpg/500px-Caf%C3%A9_con_leche_y_bocata_de_jam%C3%B3n_serrano_con_queso.001_-_Valen%C3%A7a_do_Minho.jpg', true, 9) returning id into p;
  insert into public.product_allergens (product_id, allergen_code) values (p, 'gluten'), (p, 'milk');
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Bocadillo de Queso', 'Cheese Baguette', 'Pan rústico relleno de queso cheddar.', 'Rustic bread filled with cheddar cheese.', 420, null, true, 10) returning id into p;
  insert into public.product_allergens (product_id, allergen_code) values (p, 'gluten'), (p, 'milk');

  -- Sándwiches
  insert into public.categories (name_es, name_en, description_es, description_en, sort_order)
  values ('Sándwiches', 'Sandwiches', 'Pan de molde', 'Sliced bread', 11) returning id into c;
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Sándwich Simple', 'Simple Sandwich', 'Pan de molde relleno de jamón y queso.', 'Sliced bread filled with ham and cheese.', 300, 'https://thumb.wikimedia.org/wikipedia/commons/thumb/f/fb/Key_West_Cuban_mix.jpg/500px-Key_West_Cuban_mix.jpg', true, 1) returning id into p;
  insert into public.product_allergens (product_id, allergen_code) values (p, 'gluten'), (p, 'milk');
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Sándwich Triple Vegetal', 'Triple Veggie Sandwich', 'Pan de molde relleno de tomate, huevo cocido, aguacate, especias y salsa. Muy jugoso.', 'Sliced bread filled with tomato, boiled egg, avocado, spices and sauce. Very juicy.', 550, null, true, 2);
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Sándwich de Atún', 'Tuna Sandwich', 'Pan de molde relleno de atún, queso, especias, ensalada y mayonesa. Muy jugoso.', 'Sliced bread filled with tuna, cheese, spices, salad and mayonnaise. Very juicy.', 650, 'https://thumb.wikimedia.org/wikipedia/commons/thumb/6/6c/Tuna_salad_sandwich_%281%29.jpg/500px-Tuna_salad_sandwich_%281%29.jpg', true, 3) returning id into p;
  insert into public.product_allergens (product_id, allergen_code) values (p, 'gluten'), (p, 'fish'), (p, 'milk'), (p, 'eggs');
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Sándwich Cubano', 'Cuban Sandwich', 'Pan de molde relleno de lomo, queso, salsa, especias y ensalada. Muy jugoso.', 'Sliced bread filled with pork loin, cheese, sauce, spices and salad. Very juicy.', 750, '/carta/sandwich.webp', true, 4);
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Sándwich de Bacon', 'Bacon Sandwich', 'Pan de molde relleno de beicon, queso, especias, ensalada y salsa. Muy jugoso.', 'Sliced bread filled with bacon, cheese, spices, salad and sauce. Very juicy.', 750, 'https://thumb.wikimedia.org/wikipedia/commons/thumb/6/6f/Bacon_Sandwich_Day.jpg/500px-Bacon_Sandwich_Day.jpg', true, 5);

  -- Tostadas
  insert into public.categories (name_es, name_en, description_es, description_en, sort_order)
  values ('Tostadas', 'Toasts (tostadas)', 'Pan rústico · Extras: queso 2,00 € · huevo 2,50 € · beicon 2,50 € · patatas 3,50 €', 'Rustic bread · Extras: cheese €2.00 · egg €2.50 · bacon €2.50 · fries €3.50', 12) returning id into c;
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Tostada Simple', 'Plain Toast', 'Pan rústico, base de aceite de oliva y sal.', 'Rustic bread with olive oil and salt.', 200, 'https://thumb.wikimedia.org/wikipedia/commons/thumb/c/c4/Rodajas_de_pan_con_aceite_de_oliva_tostadas_al_horno%2C_gastronom%C3%ADa_valenciana.jpg/500px-Rodajas_de_pan_con_aceite_de_oliva_tostadas_al_horno%2C_gastronom%C3%ADa_valenciana.jpg', true, 1) returning id into p;
  insert into public.product_allergens (product_id, allergen_code) values (p, 'gluten');
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Tostada con Tomate', 'Tomato Toast', 'Pan rústico, base de aceite de oliva, tomate y sal.', 'Rustic bread with olive oil, tomato and salt.', 210, 'https://thumb.wikimedia.org/wikipedia/commons/thumb/1/1b/Pa_amb_tom%C3%A0quet_-_001.jpg/500px-Pa_amb_tom%C3%A0quet_-_001.jpg', true, 2) returning id into p;
  insert into public.product_allergens (product_id, allergen_code) values (p, 'gluten');
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Tostada de Jamón Serrano y Queso', 'Serrano Ham & Cheese Toast', 'Pan rústico con tomate, jamón serrano y queso.', 'Rustic bread with tomato, Serrano ham and cheese.', 450, '/carta/tostada.webp', true, 3) returning id into p;
  insert into public.product_allergens (product_id, allergen_code) values (p, 'gluten'), (p, 'milk');
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Tostada de Jamón York y Queso', 'Ham & Cheese Toast', 'Pan rústico relleno de jamón York y queso.', 'Rustic bread with cooked ham and cheese.', 420, 'https://thumb.wikimedia.org/wikipedia/commons/thumb/c/c4/Ham%26Cheese_Toast.jpg/500px-Ham%26Cheese_Toast.jpg', true, 4) returning id into p;
  insert into public.product_allergens (product_id, allergen_code) values (p, 'gluten'), (p, 'milk');
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Tostada de Queso', 'Cheese Toast', 'Pan rústico con tomate y queso.', 'Rustic bread with tomato and cheese.', 390, 'https://thumb.wikimedia.org/wikipedia/commons/thumb/b/ba/Cheese_on_toast_hi_res.jpg/500px-Cheese_on_toast_hi_res.jpg', true, 5) returning id into p;
  insert into public.product_allergens (product_id, allergen_code) values (p, 'gluten'), (p, 'milk');
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Tostada de Aguacate', 'Avocado Toast', 'Pan rústico con aguacate, huevos, tomate y especias. Muy jugosa.', 'Rustic bread with avocado, eggs, tomato and spices. Very juicy.', 650, 'https://thumb.wikimedia.org/wikipedia/commons/thumb/b/be/Skinny-Fried-Egg-and-Avocado-Toast_%2835944260285%29.jpg/500px-Skinny-Fried-Egg-and-Avocado-Toast_%2835944260285%29.jpg', true, 6) returning id into p;
  insert into public.product_allergens (product_id, allergen_code) values (p, 'gluten'), (p, 'eggs');
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Tostada de Burrata', 'Burrata Toast', 'Pan rústico con burrata, tomate y especias. Muy jugosa.', 'Rustic bread with burrata, tomato and spices. Very juicy.', 650, 'https://thumb.wikimedia.org/wikipedia/commons/thumb/c/cc/Burrata_-_Nanninella.jpg/500px-Burrata_-_Nanninella.jpg', true, 7) returning id into p;
  insert into public.product_allergens (product_id, allergen_code) values (p, 'gluten'), (p, 'milk');

  -- Naturales y zumos
  insert into public.categories (name_es, name_en, description_es, description_en, sort_order)
  values ('Naturales y zumos', 'Fresh Drinks & Juices', 'Recién hechos', 'Freshly made', 13) returning id into c;
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Zumo de Naranja Natural (grande)', 'Freshly Squeezed Orange Juice (large)', null, null, 500, '/carta/d-naranja-g.webp', true, 1);
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Zumo de Naranja Natural (pequeño)', 'Freshly Squeezed Orange Juice (small)', null, null, 350, '/carta/d-naranja-p.webp', true, 2);
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Limonada Natural', 'Fresh Lemonade', null, null, 500, '/carta/d-limonada.webp', true, 3);
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Limonada de Coco Natural', 'Fresh Coconut Lemonade', null, null, 500, '/carta/d-limonada-coco.webp', true, 4);
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Limonada Brasileña Natural', 'Fresh Brazilian Lemonade', null, null, 500, '/carta/d-limonada-br.webp', true, 5) returning id into p;
  insert into public.product_allergens (product_id, allergen_code) values (p, 'milk');
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Mocochinchi Natural', 'Fresh Mocochinchi (dried-peach drink)', null, null, 260, '/carta/d-mocochinchi.webp', true, 6) returning id into p;
  insert into public.product_allergens (product_id, allergen_code) values (p, 'sulphites');
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Zumos 200 ml', 'Juices, 200 ml', 'Melocotón, piña, manzana, naranja o pera.', 'Peach, pineapple, apple, orange or pear.', 220, '/carta/d-zumos.webp', true, 7);
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Lacao 200 ml', 'Chocolate Milk (Cacaolat), 200 ml', null, null, 290, '/carta/d-lacao.webp', true, 8) returning id into p;
  insert into public.product_allergens (product_id, allergen_code) values (p, 'milk');

  -- Smoothies
  insert into public.categories (name_es, name_en, description_es, description_en, sort_order)
  values ('Smoothies', 'Smoothies', 'De fruta · Leche vegetal o sin lactosa +0,50 € · Fruta extra +0,50 €', 'Fruit-based · Plant-based or lactose-free milk +€0.50 · Extra fruit +€0.50', 14) returning id into c;
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Smoothie de Fresa', 'Strawberry Smoothie', null, null, 500, '/carta/s-fresa.webp', true, 1) returning id into p;
  insert into public.product_allergens (product_id, allergen_code) values (p, 'milk');
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Smoothie de Mora', 'Blackberry Smoothie', null, null, 500, '/carta/s-mora.webp', true, 2) returning id into p;
  insert into public.product_allergens (product_id, allergen_code) values (p, 'milk');
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Smoothie de Maracuyá', 'Passion Fruit Smoothie', null, null, 500, '/carta/s-maracuya.webp', true, 3) returning id into p;
  insert into public.product_allergens (product_id, allergen_code) values (p, 'milk');
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Smoothie de Mango', 'Mango Smoothie', null, null, 500, '/carta/s-mango.webp', true, 4) returning id into p;
  insert into public.product_allergens (product_id, allergen_code) values (p, 'milk');
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Smoothie de Piña', 'Pineapple Smoothie', null, null, 500, '/carta/s-pina.webp', true, 5) returning id into p;
  insert into public.product_allergens (product_id, allergen_code) values (p, 'milk');
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Smoothie de Banana', 'Banana Smoothie', null, null, 500, '/carta/s-banana.webp', true, 6) returning id into p;
  insert into public.product_allergens (product_id, allergen_code) values (p, 'milk');
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Smoothie de Guayaba', 'Guava Smoothie', null, null, 500, '/carta/s-guayaba.webp', true, 7) returning id into p;
  insert into public.product_allergens (product_id, allergen_code) values (p, 'milk');
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Smoothie de Guanábana', 'Soursop Smoothie', null, null, 500, '/carta/s-guanabana.webp', true, 8) returning id into p;
  insert into public.product_allergens (product_id, allergen_code) values (p, 'milk');
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Smoothie de Papaya', 'Papaya Smoothie', null, null, 500, '/carta/s-papaya.webp', true, 9) returning id into p;
  insert into public.product_allergens (product_id, allergen_code) values (p, 'milk');
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Smoothie de Lulo', 'Lulo Smoothie', null, null, 500, '/carta/s-lulo.webp', true, 10) returning id into p;
  insert into public.product_allergens (product_id, allergen_code) values (p, 'milk');
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Smoothie de Piña Colada', 'Piña Colada Smoothie', null, null, 500, '/carta/s-colada.webp', true, 11) returning id into p;
  insert into public.product_allergens (product_id, allergen_code) values (p, 'milk');
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Smoothie de Açaí', 'Açaí Smoothie', null, null, 600, '/carta/s-acai.webp', true, 12) returning id into p;
  insert into public.product_allergens (product_id, allergen_code) values (p, 'milk');

  -- Refrescos y agua
  insert into public.categories (name_es, name_en, description_es, description_en, sort_order)
  values ('Refrescos y agua', 'Soft Drinks & Water', null, null, 15) returning id into c;
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Agua Mineral de Medio Litro', 'Mineral Water, 0.5 L', null, null, 180, '/carta/t-agua.webp', true, 1);
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Agua con Gas 300 ml', 'Sparkling Water, 300 ml', null, null, 260, '/carta/d-agua-gas.webp', true, 2);
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Coca-Cola Lata 330 ml', 'Coca-Cola Can, 330 ml', null, null, 260, '/carta/t-coca.webp', true, 3);
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Coca-Cola Zero Lata 330 ml', 'Coca-Cola Zero Can, 330 ml', null, null, 260, '/carta/t-zero.webp', true, 4);
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Coca-Cola 350 ml', 'Coca-Cola, 350 ml', 'Normal, Zero o Zero Zero.', 'Regular, Zero or Zero Zero.', 290, '/carta/t-coca.webp', true, 5);
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Coca-Cola 500 ml', 'Coca-Cola, 500 ml', 'Normal o Zero.', 'Regular or Zero.', 320, '/carta/d-cola500.webp', true, 6);
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Sprite, Fanta Naranja o Aquarius 350 ml', 'Sprite, Fanta Orange or Aquarius, 350 ml', 'Aquarius de naranja o de limón.', 'Aquarius orange or lemon.', 280, '/carta/d-trio.webp', true, 7);
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Aquarius y Fuze Tea 330 ml', 'Aquarius & Fuze Tea, 330 ml', 'Aquarius naranja o limón; Fuze Tea maracuyá o limón.', 'Aquarius orange or lemon; Fuze Tea passion fruit or lemon.', 260, '/carta/d-aquarius-fuze.webp', true, 8);
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Tónica 200 ml', 'Tonic Water, 200 ml', null, null, 290, '/carta/d-tonica.webp', true, 9);
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Red Bull 200 ml', 'Red Bull, 200 ml', null, null, 290, '/carta/d-redbull.webp', true, 10);
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Monster 200 ml', 'Monster, 200 ml', null, null, 290, '/carta/d-monster.webp', true, 11);
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'La Colombiana', 'La Colombiana (Colombian soda)', null, null, 320, '/carta/d-colombiana.webp', true, 12);
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Pony Malta 33 cl', 'Pony Malta (malt drink), 33 cl', null, null, 320, '/carta/t-pony.webp', true, 13) returning id into p;
  insert into public.product_allergens (product_id, allergen_code) values (p, 'gluten');
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Postobón Uva 500 ml', 'Postobón Grape Soda, 500 ml', null, null, 350, '/carta/t-postobon.webp', true, 14);

  -- Cervezas
  insert into public.categories (name_es, name_en, description_es, description_en, sort_order)
  values ('Cervezas', 'Beers', 'Frías', 'Ice cold', 16) returning id into c;
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Estrella Galicia 33 cl', 'Estrella Galicia, 33 cl', null, null, 0, '/carta/d-eg.webp', false, 1) returning id into p;
  insert into public.product_allergens (product_id, allergen_code) values (p, 'gluten');
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Estrella Galicia Sin Gluten 33 cl', 'Estrella Galicia Gluten-Free, 33 cl', null, null, 0, '/carta/d-eg-sg.webp', false, 2);
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Estrella Galicia 0,0 33 cl', 'Estrella Galicia 0.0, 33 cl', null, null, 0, '/carta/d-eg-00.webp', false, 3) returning id into p;
  insert into public.product_allergens (product_id, allergen_code) values (p, 'gluten');
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Radler 33 cl', 'Radler, 33 cl', null, null, 0, '/carta/d-radler.webp', false, 4) returning id into p;
  insert into public.product_allergens (product_id, allergen_code) values (p, 'gluten');
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Ladrón de Manzanas 33 cl', 'Ladrón de Manzanas (cider), 33 cl', null, null, 0, '/carta/d-ladron.webp', false, 5) returning id into p;
  insert into public.product_allergens (product_id, allergen_code) values (p, 'sulphites');
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Coronita 33 cl', 'Coronita, 33 cl', null, null, 0, '/carta/d-coronita.webp', false, 6) returning id into p;
  insert into public.product_allergens (product_id, allergen_code) values (p, 'gluten');
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Heineken 33 cl', 'Heineken, 33 cl', null, null, 0, '/carta/d-heineken.webp', false, 7) returning id into p;
  insert into public.product_allergens (product_id, allergen_code) values (p, 'gluten');
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Heineken Lata 33 cl (para llevar)', 'Heineken Can, 33 cl (to take away)', null, null, 280, '/carta/d-heineken-lata.webp', true, 8) returning id into p;
  insert into public.product_allergens (product_id, allergen_code) values (p, 'gluten');
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Coronita Lata 33 cl (para llevar)', 'Coronita Can, 33 cl (to take away)', null, null, 280, '/carta/d-coronita-lata.webp', true, 9) returning id into p;
  insert into public.product_allergens (product_id, allergen_code) values (p, 'gluten');
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Caña', 'Draught Beer (caña)', null, null, 0, '/carta/d-cana.webp', false, 10) returning id into p;
  insert into public.product_allergens (product_id, allergen_code) values (p, 'gluten');
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Sandy', 'Sandy (beer with lemonade)', null, null, 0, '/carta/d-sandy.webp', false, 11) returning id into p;
  insert into public.product_allergens (product_id, allergen_code) values (p, 'gluten');
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Caña Jarra', 'Draught Beer, Large Mug', null, null, 0, '/carta/d-cana-jarra.webp', false, 12) returning id into p;
  insert into public.product_allergens (product_id, allergen_code) values (p, 'gluten');
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Sandy en Jarra', 'Sandy, Large Mug', null, null, 0, '/carta/d-sandy-jarra.webp', false, 13) returning id into p;
  insert into public.product_allergens (product_id, allergen_code) values (p, 'gluten');

  -- Combinados y copas
  insert into public.categories (name_es, name_en, description_es, description_en, sort_order)
  values ('Combinados y copas', 'Mixed Drinks & Spirits', 'Para brindar', 'Cheers', 17) returning id into c;
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Gin-Tonic Beefeater', 'Beefeater Gin & Tonic', null, null, 800, '/carta/d-gt-beefeater.webp', true, 1);
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Gin-Tonic Premium', 'Premium Gin & Tonic', 'Bombay Sapphire u Original.', 'Bombay Sapphire or Original.', 800, '/carta/d-gt-premium.webp', true, 2);
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Combinado de Whisky', 'Whisky Mixed Drink', 'Ballantine''s, J&B o Johnnie Walker.', 'Ballantine''s, J&B or Johnnie Walker.', 800, '/carta/d-whisky-c.webp', true, 3);
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Combinado de Ron', 'Rum Mixed Drink', 'Barceló, Añejo, Brugal o Havana Club.', 'Barceló, Añejo, Brugal or Havana Club.', 800, '/carta/d-ron-c.webp', true, 4);
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Martini Bianco con Sprite o Tónica', 'Martini Bianco with Sprite or Tonic', null, null, 800, '/carta/d-martini-c.webp', true, 5) returning id into p;
  insert into public.product_allergens (product_id, allergen_code) values (p, 'sulphites');
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Copa de Hierbas / Coñac', 'Herbal Liqueur / Cognac, glass', null, null, 450, '/carta/d-hierbas.webp', true, 6);
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Copa de Whisky', 'Whisky, glass', 'Johnnie Walker o Ballantine''s.', 'Johnnie Walker or Ballantine''s.', 450, '/carta/d-whisky.webp', true, 7);
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Copa de Baileys', 'Baileys, glass', null, null, 470, '/carta/d-baileys.webp', true, 8) returning id into p;
  insert into public.product_allergens (product_id, allergen_code) values (p, 'milk');
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Copa de Brandy / Coñac', 'Brandy / Cognac, glass', null, null, 470, '/carta/d-brandy.webp', true, 9);
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Copa de Jägermeister', 'Jägermeister, glass', null, null, 400, '/carta/d-jager.webp', true, 10);
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Copa de Martini Bianco / Rosso', 'Martini Bianco / Rosso, glass', null, null, 400, '/carta/d-martini.webp', true, 11) returning id into p;
  insert into public.product_allergens (product_id, allergen_code) values (p, 'sulphites');
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Vino Blanco (copa)', 'White Wine, glass', null, null, 450, '/carta/d-vino-b.webp', true, 12) returning id into p;
  insert into public.product_allergens (product_id, allergen_code) values (p, 'sulphites');
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Vino Tinto (copa)', 'Red Wine, glass', null, null, 450, '/carta/d-vino-t.webp', true, 13) returning id into p;
  insert into public.product_allergens (product_id, allergen_code) values (p, 'sulphites');
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Chupitos', 'Shots', null, null, 300, '/carta/d-chupitos.webp', true, 14);
end $$;
