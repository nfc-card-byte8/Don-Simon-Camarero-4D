-- Fotos para los 36 platos que no tenían (2026-12-16).
-- Fotos libres de Wikimedia Commons (créditos y licencias en docs/creditos-fotos.md).
-- Solo rellena productos SIN foto: no pisa fotos subidas desde el panel.
-- Supabase → SQL Editor → pegar → Run. Se puede ejecutar más de una vez.

update public.products p set image_url = f.url
from (values
  ('Empanada Colombiana', 'https://thumb.wikimedia.org/wikipedia/commons/thumb/5/5d/Empanada_colombiana.jpg/500px-Empanada_colombiana.jpg'),
  ('Empanada de Queso Frita', 'https://thumb.wikimedia.org/wikipedia/commons/thumb/2/2a/Empanada_de_queso_El_Bosque_Yokohama_02.jpg/500px-Empanada_de_queso_El_Bosque_Yokohama_02.jpg'),
  ('Empanada de Queso al Horno', 'https://thumb.wikimedia.org/wikipedia/commons/thumb/c/cf/Empanada_de_queso_El_Bosque_Yokohama_01.jpg/500px-Empanada_de_queso_El_Bosque_Yokohama_01.jpg'),
  ('Empanada de Jamón York y Queso', 'https://thumb.wikimedia.org/wikipedia/commons/thumb/9/9d/Empanadas_argentinas_fritas_de_jam%C3%B3n_y_queso_%28Argentina%29.jpg/500px-Empanadas_argentinas_fritas_de_jam%C3%B3n_y_queso_%28Argentina%29.jpg'),
  ('Empanada Caprese', 'https://thumb.wikimedia.org/wikipedia/commons/thumb/7/77/Empanadas_de_carne_%28al_horno%29.jpg/500px-Empanadas_de_carne_%28al_horno%29.jpg'),
  ('Carimañola de Ternera', 'https://thumb.wikimedia.org/wikipedia/commons/thumb/6/66/Carima%C3%B1olas_por_dentro.jpg/500px-Carima%C3%B1olas_por_dentro.jpg'),
  ('Papas Rellenas', 'https://thumb.wikimedia.org/wikipedia/commons/thumb/6/69/Papa_rellena_de_Puerto_Rico.jpg/500px-Papa_rellena_de_Puerto_Rico.jpg'),
  ('Combo 3', 'https://thumb.wikimedia.org/wikipedia/commons/thumb/3/34/Pollo_cinco_sabores_-_Cajamarca.JPG/500px-Pollo_cinco_sabores_-_Cajamarca.JPG'),
  ('Menú 2 Piezas', 'https://thumb.wikimedia.org/wikipedia/commons/thumb/4/46/Fried_chicken333.jpg/500px-Fried_chicken333.jpg'),
  ('Menú Alitas Broaster 5 Piezas', 'https://thumb.wikimedia.org/wikipedia/commons/thumb/d/d5/Fried_Chicken_Wings_%2854282490120%29.jpg/500px-Fried_Chicken_Wings_%2854282490120%29.jpg'),
  ('Menú Alitas BBQ 5 Piezas', 'https://upload.wikimedia.org/wikipedia/commons/1/18/Wings-fries-basket.jpg'),
  ('Menú 3 Piezas', 'https://thumb.wikimedia.org/wikipedia/commons/thumb/a/aa/Korean_fried_chicken_240206.jpg/500px-Korean_fried_chicken_240206.jpg'),
  ('Menú Alitas Broaster 10 Piezas', 'https://thumb.wikimedia.org/wikipedia/commons/thumb/f/f7/French_fries_and_fried_chicken_wings%2C_Everything_with_Fries%2C_Holland_Village%2C_Singapore_-_20121021.jpg/500px-French_fries_and_fried_chicken_wings%2C_Everything_with_Fries%2C_Holland_Village%2C_Singapore_-_20121021.jpg'),
  ('Arepa Vegetariana', 'https://thumb.wikimedia.org/wikipedia/commons/thumb/d/d9/Colombian_Food%2C_Arepas.jpg/500px-Colombian_Food%2C_Arepas.jpg'),
  ('Arepa de Ternera y Queso', 'https://thumb.wikimedia.org/wikipedia/commons/thumb/d/d8/Arepa_de_carne_mechada.jpg/500px-Arepa_de_carne_mechada.jpg'),
  ('Arepa de Queso', 'https://thumb.wikimedia.org/wikipedia/commons/thumb/7/75/Arepa_de_queso_by_jslander.png/500px-Arepa_de_queso_by_jslander.png'),
  ('Plátano Verde', 'https://thumb.wikimedia.org/wikipedia/commons/thumb/3/3b/Patacones_con_queso_-_Barranquilla.jpg/500px-Patacones_con_queso_-_Barranquilla.jpg'),
  ('Plátano Dulce Frito', 'https://thumb.wikimedia.org/wikipedia/commons/thumb/0/08/Fried_ripe_plantain.jpg/500px-Fried_ripe_plantain.jpg'),
  ('Yuca Frita', 'https://thumb.wikimedia.org/wikipedia/commons/thumb/8/85/Mandioca_frita_en_restaurante_de_Argentina.jpg/500px-Mandioca_frita_en_restaurante_de_Argentina.jpg'),
  ('Patatas Fritas', 'https://thumb.wikimedia.org/wikipedia/commons/thumb/8/83/French_Fries.JPG/500px-French_Fries.JPG'),
  ('Bocadillo de Atún', 'https://thumb.wikimedia.org/wikipedia/commons/thumb/8/88/Bocadillo_at%C3%BAn.JPG/500px-Bocadillo_at%C3%BAn.JPG'),
  ('Bocadillo de Lomo', 'https://thumb.wikimedia.org/wikipedia/commons/thumb/8/82/3.-BOCADILLO-LOMO-Y-QUESO-min-scaled.jpg/500px-3.-BOCADILLO-LOMO-Y-QUESO-min-scaled.jpg'),
  ('Bocadillo de Beicon', 'https://thumb.wikimedia.org/wikipedia/commons/thumb/a/a9/Bocadillo_Espa%C3%B1ol.jpg/500px-Bocadillo_Espa%C3%B1ol.jpg'),
  ('Bocadillo de Tortilla', 'https://thumb.wikimedia.org/wikipedia/commons/thumb/e/e2/Bocadillo_de_Tortilla_de_patatas_-_34.jpg/500px-Bocadillo_de_Tortilla_de_patatas_-_34.jpg'),
  ('Bocadillo de Milanesa (Ternera o Pollo)', 'https://thumb.wikimedia.org/wikipedia/commons/thumb/9/94/S%C3%A1ndwich_de_milanesa_tucumano.jpg/500px-S%C3%A1ndwich_de_milanesa_tucumano.jpg'),
  ('Bocadillo de Jamón Serrano y Queso', 'https://thumb.wikimedia.org/wikipedia/commons/thumb/1/16/Bocadillo_de_Jam%C3%B3n_Serrano_-_travelwayoflife.jpg/500px-Bocadillo_de_Jam%C3%B3n_Serrano_-_travelwayoflife.jpg'),
  ('Bocadillo de Jamón York y Queso', 'https://thumb.wikimedia.org/wikipedia/commons/thumb/a/a2/Caf%C3%A9_con_leche_y_bocata_de_jam%C3%B3n_serrano_con_queso.001_-_Valen%C3%A7a_do_Minho.jpg/500px-Caf%C3%A9_con_leche_y_bocata_de_jam%C3%B3n_serrano_con_queso.001_-_Valen%C3%A7a_do_Minho.jpg'),
  ('Sándwich Simple', 'https://thumb.wikimedia.org/wikipedia/commons/thumb/f/fb/Key_West_Cuban_mix.jpg/500px-Key_West_Cuban_mix.jpg'),
  ('Sándwich de Atún', 'https://thumb.wikimedia.org/wikipedia/commons/thumb/6/6c/Tuna_salad_sandwich_%281%29.jpg/500px-Tuna_salad_sandwich_%281%29.jpg'),
  ('Sándwich de Bacon', 'https://thumb.wikimedia.org/wikipedia/commons/thumb/6/6f/Bacon_Sandwich_Day.jpg/500px-Bacon_Sandwich_Day.jpg'),
  ('Tostada Simple', 'https://thumb.wikimedia.org/wikipedia/commons/thumb/c/c4/Rodajas_de_pan_con_aceite_de_oliva_tostadas_al_horno%2C_gastronom%C3%ADa_valenciana.jpg/500px-Rodajas_de_pan_con_aceite_de_oliva_tostadas_al_horno%2C_gastronom%C3%ADa_valenciana.jpg'),
  ('Tostada con Tomate', 'https://thumb.wikimedia.org/wikipedia/commons/thumb/1/1b/Pa_amb_tom%C3%A0quet_-_001.jpg/500px-Pa_amb_tom%C3%A0quet_-_001.jpg'),
  ('Tostada de Jamón York y Queso', 'https://thumb.wikimedia.org/wikipedia/commons/thumb/c/c4/Ham%26Cheese_Toast.jpg/500px-Ham%26Cheese_Toast.jpg'),
  ('Tostada de Queso', 'https://thumb.wikimedia.org/wikipedia/commons/thumb/b/ba/Cheese_on_toast_hi_res.jpg/500px-Cheese_on_toast_hi_res.jpg'),
  ('Tostada de Aguacate', 'https://thumb.wikimedia.org/wikipedia/commons/thumb/b/be/Skinny-Fried-Egg-and-Avocado-Toast_%2835944260285%29.jpg/500px-Skinny-Fried-Egg-and-Avocado-Toast_%2835944260285%29.jpg'),
  ('Tostada de Burrata', 'https://thumb.wikimedia.org/wikipedia/commons/thumb/c/cc/Burrata_-_Nanninella.jpg/500px-Burrata_-_Nanninella.jpg')
) as f(name_es, url)
where p.name_es = f.name_es and (p.image_url is null or p.image_url = '');

select count(*) filter (where image_url is null) as sin_foto, count(*) as total from public.products;
