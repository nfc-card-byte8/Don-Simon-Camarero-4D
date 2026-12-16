/**
 * Carta real de Don Simón (generada desde el repo de la carta NFC nfc-card-byte8/Don-Simon-,
 * data/menu.js + alergenos.js + en.js). La usa el modo demo; el mismo contenido está en
 * supabase/seed-carta-don-simon.sql para cargarlo en Supabase.
 *
 * - price_cents null = «Consultar» en la carta original: el producto se crea OCULTO
 *   (active=false) hasta que el dueño ponga precio en Panel → Carta.
 * - allergens_pending = la carta original dice «consultar al personal».
 * - Los alérgenos son ORIENTATIVOS (asignados sin receta): el restaurante debe revisarlos.
 * - Fotos en web/public/carta/.
 */
export interface CartaProduct {
  name_es: string; name_en: string | null; description_es: string | null; description_en: string | null;
  price_cents: number | null; image_url: string | null; allergens: string[]; allergens_pending: boolean;
}
export interface CartaCategory {
  name_es: string; name_en: string | null; description_es: string | null; description_en: string | null;
  products: CartaProduct[];
}

export const CARTA_DON_SIMON: CartaCategory[] = [
  {
    "name_es": "Nuestras Empanadas",
    "name_en": "Our Empanadas",
    "description_es": "De elaboración propia",
    "description_en": "Made in-house",
    "products": [
      {
        "name_es": "Salteña Mixta",
        "name_en": "Mixed Salteña",
        "description_es": "Empanada al horno rellena de ternera y pollo con aceituna y especias. Muy jugosa y semipicante.",
        "description_en": "Oven-baked empanada filled with beef and chicken, olive and spices. Very juicy and medium-spicy.",
        "price_cents": 310,
        "image_url": "/carta/saltenas.webp",
        "allergens": [
          "gluten"
        ],
        "allergens_pending": false
      },
      {
        "name_es": "Salteña de Pollo",
        "name_en": "Chicken Salteña",
        "description_es": "Empanada al horno rellena de pollo, especias y aceituna. Muy jugosa y semipicante.",
        "description_en": "Oven-baked empanada filled with chicken, spices and olive. Very juicy and medium-spicy.",
        "price_cents": 310,
        "image_url": "/carta/saltenas.webp",
        "allergens": [
          "gluten"
        ],
        "allergens_pending": false
      },
      {
        "name_es": "Empanada de Pollo",
        "name_en": "Chicken Empanada",
        "description_es": "Empanada frita rellena de mucho pollo, especias, patatas y guisantes.",
        "description_en": "Fried empanada packed with chicken, spices, potato and peas.",
        "price_cents": 310,
        "image_url": "/carta/emp-pollo.webp",
        "allergens": [
          "gluten"
        ],
        "allergens_pending": false
      },
      {
        "name_es": "Empanada de Ternera",
        "name_en": "Beef Empanada",
        "description_es": "Empanada frita rellena de ternera, huevo, cebolleta y especias.",
        "description_en": "Fried empanada filled with beef, egg, spring onion and spices.",
        "price_cents": 310,
        "image_url": "/carta/emp-ternera.webp",
        "allergens": [
          "gluten",
          "eggs"
        ],
        "allergens_pending": false
      },
      {
        "name_es": "Empanada Colombiana",
        "name_en": "Colombian Empanada",
        "description_es": "Empanada de maíz rellena de ternera, patata y especias.",
        "description_en": "Corn-flour empanada filled with beef, potato and spices.",
        "price_cents": 280,
        "image_url": "https://thumb.wikimedia.org/wikipedia/commons/thumb/5/5d/Empanada_colombiana.jpg/500px-Empanada_colombiana.jpg",
        "allergens": [],
        "allergens_pending": false
      },
      {
        "name_es": "Empanada de Queso Frita",
        "name_en": "Fried Cheese Empanada",
        "description_es": "Empanada de 4 quesos, frita.",
        "description_en": "Four-cheese empanada, fried.",
        "price_cents": 290,
        "image_url": "https://thumb.wikimedia.org/wikipedia/commons/thumb/2/2a/Empanada_de_queso_El_Bosque_Yokohama_02.jpg/500px-Empanada_de_queso_El_Bosque_Yokohama_02.jpg",
        "allergens": [
          "gluten",
          "milk",
          "eggs"
        ],
        "allergens_pending": false
      },
      {
        "name_es": "Empanada de Queso al Horno",
        "name_en": "Baked Cheese Empanada",
        "description_es": "Empanada de 4 quesos, horneada.",
        "description_en": "Four-cheese empanada, oven-baked.",
        "price_cents": 290,
        "image_url": "https://thumb.wikimedia.org/wikipedia/commons/thumb/c/cf/Empanada_de_queso_El_Bosque_Yokohama_01.jpg/500px-Empanada_de_queso_El_Bosque_Yokohama_01.jpg",
        "allergens": [
          "gluten",
          "milk",
          "eggs"
        ],
        "allergens_pending": false
      },
      {
        "name_es": "Empanada de Jamón York y Queso",
        "name_en": "Ham & Cheese Empanada",
        "description_es": "Empanada de jamón York y queso.",
        "description_en": "Ham and cheese empanada.",
        "price_cents": 280,
        "image_url": "https://thumb.wikimedia.org/wikipedia/commons/thumb/9/9d/Empanadas_argentinas_fritas_de_jam%C3%B3n_y_queso_%28Argentina%29.jpg/500px-Empanadas_argentinas_fritas_de_jam%C3%B3n_y_queso_%28Argentina%29.jpg",
        "allergens": [
          "gluten",
          "milk"
        ],
        "allergens_pending": false
      },
      {
        "name_es": "Empanada Caprese",
        "name_en": "Caprese Empanada",
        "description_es": "Empanada de queso, tomate cherry y albahaca.",
        "description_en": "Cheese, cherry tomato and basil empanada.",
        "price_cents": 280,
        "image_url": "https://thumb.wikimedia.org/wikipedia/commons/thumb/7/77/Empanadas_de_carne_%28al_horno%29.jpg/500px-Empanadas_de_carne_%28al_horno%29.jpg",
        "allergens": [
          "gluten",
          "milk"
        ],
        "allergens_pending": false
      },
      {
        "name_es": "Pan de Queso (chipa, cuñapé, pan de bono)",
        "name_en": "Cheese Bread (chipa, cuñapé, pan de bono)",
        "description_es": "Pan elaborado con harina de mandioca y queso, asado al horno.",
        "description_en": "Bread made with cassava flour and cheese, oven-baked.",
        "price_cents": 190,
        "image_url": "/carta/cunape.webp",
        "allergens": [
          "milk"
        ],
        "allergens_pending": false
      }
    ]
  },
  {
    "name_es": "Humitas y carimañolas",
    "name_en": "Humitas & Carimañolas",
    "description_es": "Maíz y yuca",
    "description_en": "Corn & cassava",
    "products": [
      {
        "name_es": "Humita",
        "name_en": "Humita (sweet corn cake)",
        "description_es": "Elaborada con maíz y queso, envuelta en hoja de maíz.",
        "description_en": "Made with corn and cheese, wrapped in a corn husk.",
        "price_cents": 450,
        "image_url": "/carta/humita.webp",
        "allergens": [
          "milk"
        ],
        "allergens_pending": false
      },
      {
        "name_es": "Carimañola de Queso",
        "name_en": "Cheese Carimañola",
        "description_es": "Bollito de yuca (mandioca) relleno de queso mozzarella.",
        "description_en": "Cassava (yuca) dough ball filled with mozzarella cheese.",
        "price_cents": 350,
        "image_url": "/carta/carimanola.webp",
        "allergens": [
          "milk"
        ],
        "allergens_pending": false
      },
      {
        "name_es": "Carimañola de Ternera",
        "name_en": "Beef Carimañola",
        "description_es": "Yuca (mandioca) rellena de ternera y uvas pasas.",
        "description_en": "Cassava (yuca) filled with beef and raisins.",
        "price_cents": 580,
        "image_url": "https://thumb.wikimedia.org/wikipedia/commons/thumb/6/66/Carima%C3%B1olas_por_dentro.jpg/500px-Carima%C3%B1olas_por_dentro.jpg",
        "allergens": [],
        "allergens_pending": false
      },
      {
        "name_es": "Papas Rellenas",
        "name_en": "Stuffed Potatoes (papas rellenas)",
        "description_es": "Patata rellena de ternera, aceituna, uvas pasas y huevo.",
        "description_en": "Potato stuffed with beef, olive, raisins and egg.",
        "price_cents": 580,
        "image_url": "https://thumb.wikimedia.org/wikipedia/commons/thumb/6/69/Papa_rellena_de_Puerto_Rico.jpg/500px-Papa_rellena_de_Puerto_Rico.jpg",
        "allergens": [
          "eggs"
        ],
        "allergens_pending": false
      }
    ]
  },
  {
    "name_es": "Combos",
    "name_en": "Combos",
    "description_es": null,
    "description_en": null,
    "products": [
      {
        "name_es": "Combo 1",
        "name_en": "Combo 1",
        "description_es": "Pollo 2 piezas, patatas fritas, arroz frito tres delicias (guisante, zanahoria y huevo) y bebida a elegir.",
        "description_en": "2 pieces of chicken, fries, \"three delights\" fried rice (peas, carrot and egg) and a drink of your choice.",
        "price_cents": 1390,
        "image_url": "/carta/combo1.webp",
        "allergens": [
          "gluten",
          "eggs",
          "soy"
        ],
        "allergens_pending": false
      },
      {
        "name_es": "Combo 2",
        "name_en": "Combo 2",
        "description_es": "Pollo 2 piezas, patatas fritas, arroz frito tres delicias (guisante, zanahoria y huevo), plátano frito y bebida a elegir.",
        "description_en": "2 pieces of chicken, fries, \"three delights\" fried rice (peas, carrot and egg), fried plantain and a drink of your choice.",
        "price_cents": 1490,
        "image_url": "/carta/combo2.webp",
        "allergens": [
          "gluten",
          "eggs",
          "soy"
        ],
        "allergens_pending": false
      },
      {
        "name_es": "Combo 3",
        "name_en": "Combo 3",
        "description_es": "Pollo 2 piezas, yuca frita, arroz frito tres delicias (guisante, zanahoria y huevo), plátano frito y bebida a elegir.",
        "description_en": "2 pieces of chicken, fried cassava, \"three delights\" fried rice (peas, carrot and egg), fried plantain and a drink of your choice.",
        "price_cents": 1590,
        "image_url": "https://thumb.wikimedia.org/wikipedia/commons/thumb/3/34/Pollo_cinco_sabores_-_Cajamarca.JPG/500px-Pollo_cinco_sabores_-_Cajamarca.JPG",
        "allergens": [
          "gluten",
          "eggs",
          "soy"
        ],
        "allergens_pending": false
      }
    ]
  },
  {
    "name_es": "Menú de Pollo Frito",
    "name_en": "Fried Chicken Menus",
    "description_es": null,
    "description_en": null,
    "products": [
      {
        "name_es": "Menú 2 Piezas",
        "name_en": "2-Piece Chicken Menu",
        "description_es": "Pollo 2 piezas, patatas fritas y bebida a elegir.",
        "description_en": "2 pieces of chicken, fries and a drink of your choice.",
        "price_cents": 990,
        "image_url": "https://thumb.wikimedia.org/wikipedia/commons/thumb/4/46/Fried_chicken333.jpg/500px-Fried_chicken333.jpg",
        "allergens": [
          "gluten"
        ],
        "allergens_pending": false
      },
      {
        "name_es": "Menú Alitas Broaster 5 Piezas",
        "name_en": "Broaster Wings Menu, 5 Pieces",
        "description_es": "5 alitas broaster, patatas fritas y bebida a elegir.",
        "description_en": "5 broaster wings, fries and a drink of your choice.",
        "price_cents": 800,
        "image_url": "https://thumb.wikimedia.org/wikipedia/commons/thumb/d/d5/Fried_Chicken_Wings_%2854282490120%29.jpg/500px-Fried_Chicken_Wings_%2854282490120%29.jpg",
        "allergens": [
          "gluten"
        ],
        "allergens_pending": false
      },
      {
        "name_es": "Menú Alitas BBQ 5 Piezas",
        "name_en": "BBQ Wings Menu, 5 Pieces",
        "description_es": "5 alitas a la barbacoa, patatas fritas y bebida a elegir.",
        "description_en": "5 BBQ wings, fries and a drink of your choice.",
        "price_cents": 800,
        "image_url": "https://upload.wikimedia.org/wikipedia/commons/1/18/Wings-fries-basket.jpg",
        "allergens": [],
        "allergens_pending": true
      },
      {
        "name_es": "Menú 3 Piezas",
        "name_en": "3-Piece Chicken Menu",
        "description_es": "Pollo 3 piezas, patatas fritas y bebida a elegir.",
        "description_en": "3 pieces of chicken, fries and a drink of your choice.",
        "price_cents": 1290,
        "image_url": "https://thumb.wikimedia.org/wikipedia/commons/thumb/a/aa/Korean_fried_chicken_240206.jpg/500px-Korean_fried_chicken_240206.jpg",
        "allergens": [
          "gluten"
        ],
        "allergens_pending": false
      },
      {
        "name_es": "Menú Alitas Broaster 10 Piezas",
        "name_en": "Broaster Wings Menu, 10 Pieces",
        "description_es": "10 alitas broaster, patatas fritas y bebida a elegir.",
        "description_en": "10 broaster wings, fries and a drink of your choice.",
        "price_cents": 1350,
        "image_url": "https://thumb.wikimedia.org/wikipedia/commons/thumb/f/f7/French_fries_and_fried_chicken_wings%2C_Everything_with_Fries%2C_Holland_Village%2C_Singapore_-_20121021.jpg/500px-French_fries_and_fried_chicken_wings%2C_Everything_with_Fries%2C_Holland_Village%2C_Singapore_-_20121021.jpg",
        "allergens": [
          "gluten"
        ],
        "allergens_pending": false
      },
      {
        "name_es": "Menú Alitas BBQ 10 Piezas",
        "name_en": "BBQ Wings Menu, 10 Pieces",
        "description_es": "10 alitas a la barbacoa, patatas fritas y bebida a elegir.",
        "description_en": "10 BBQ wings, fries and a drink of your choice.",
        "price_cents": 1350,
        "image_url": "/carta/bbq10.webp",
        "allergens": [],
        "allergens_pending": true
      },
      {
        "name_es": "Menú 6 Piezas",
        "name_en": "6-Piece Chicken Menu",
        "description_es": "Pollo 6 piezas, patatas fritas y 2 bebidas a elegir.",
        "description_en": "6 pieces of chicken, fries and 2 drinks of your choice.",
        "price_cents": 2400,
        "image_url": "/carta/pollo6.webp",
        "allergens": [
          "gluten"
        ],
        "allergens_pending": false
      }
    ]
  },
  {
    "name_es": "Pollo Asado",
    "name_en": "Roast Chicken",
    "description_es": null,
    "description_en": null,
    "products": [
      {
        "name_es": "Pollo Asado",
        "name_en": "Roast Chicken",
        "description_es": "2 piezas de pollo, patatas fritas y fideos fritos.",
        "description_en": "2 pieces of chicken, fries and fried noodles.",
        "price_cents": 1450,
        "image_url": "/carta/pollo-asado.webp",
        "allergens": [
          "gluten",
          "eggs",
          "soy"
        ],
        "allergens_pending": false
      },
      {
        "name_es": "Pollo Asado con Plátano",
        "name_en": "Roast Chicken with Plantain",
        "description_es": "2 piezas de pollo, patatas fritas, plátano frito y fideos fritos.",
        "description_en": "2 pieces of chicken, fries, fried plantain and fried noodles.",
        "price_cents": 1550,
        "image_url": "/carta/pollo-asado2.webp",
        "allergens": [
          "gluten",
          "eggs",
          "soy"
        ],
        "allergens_pending": false
      }
    ]
  },
  {
    "name_es": "Menú Milanesa",
    "name_en": "Milanesa Menu",
    "description_es": null,
    "description_en": null,
    "products": [
      {
        "name_es": "Milanesa de Ternera",
        "name_en": "Beef Milanesa (breaded cutlet)",
        "description_es": "Filete de ternera empanado, ensalada, patatas fritas y bebida a elegir.",
        "description_en": "Breaded beef cutlet, salad, fries and a drink of your choice.",
        "price_cents": 1390,
        "image_url": "/carta/milanesa.webp",
        "allergens": [
          "gluten",
          "eggs"
        ],
        "allergens_pending": false
      },
      {
        "name_es": "Milanesa de Pollo",
        "name_en": "Chicken Milanesa (breaded cutlet)",
        "description_es": "Filete de pollo empanado, ensalada, patatas fritas y bebida a elegir.",
        "description_en": "Breaded chicken cutlet, salad, fries and a drink of your choice.",
        "price_cents": 1390,
        "image_url": "/carta/milanesa.webp",
        "allergens": [
          "gluten",
          "eggs"
        ],
        "allergens_pending": false
      }
    ]
  },
  {
    "name_es": "Salchipapa",
    "name_en": "Salchipapa (sausage & fries)",
    "description_es": null,
    "description_en": null,
    "products": [
      {
        "name_es": "Salchipapa",
        "name_en": "Salchipapa (sausage & fries)",
        "description_es": "Salchichas salteadas, patatas fritas y bebida a elegir.",
        "description_en": "Sautéed sausages, fries and a drink of your choice.",
        "price_cents": 800,
        "image_url": "/carta/salchipapa.webp",
        "allergens": [],
        "allergens_pending": true
      }
    ]
  },
  {
    "name_es": "Arepas",
    "name_en": "Arepas (corn patties)",
    "description_es": "Hechas con maíz",
    "description_en": "Made with corn",
    "products": [
      {
        "name_es": "Arepa Vegetariana",
        "name_en": "Vegetarian Arepa",
        "description_es": "De maíz, rellena de lechuga, tomate, aguacate, huevo duro y especias.",
        "description_en": "Corn arepa filled with lettuce, tomato, avocado, hard-boiled egg and spices.",
        "price_cents": 700,
        "image_url": "https://thumb.wikimedia.org/wikipedia/commons/thumb/d/d9/Colombian_Food%2C_Arepas.jpg/500px-Colombian_Food%2C_Arepas.jpg",
        "allergens": [
          "eggs"
        ],
        "allergens_pending": false
      },
      {
        "name_es": "Arepa Reina Pepiada",
        "name_en": "Reina Pepiada Arepa",
        "description_es": "De maíz, rellena de pollo, aguacate, queso y especias.",
        "description_en": "Corn arepa filled with chicken, avocado, cheese and spices.",
        "price_cents": 700,
        "image_url": "/carta/arepas.webp",
        "allergens": [
          "milk",
          "eggs"
        ],
        "allergens_pending": false
      },
      {
        "name_es": "Arepa de Ternera y Queso",
        "name_en": "Beef & Cheese Arepa",
        "description_es": "De maíz, rellena de ternera, queso y salsa rosa.",
        "description_en": "Corn arepa filled with beef, cheese and pink sauce.",
        "price_cents": 700,
        "image_url": "https://thumb.wikimedia.org/wikipedia/commons/thumb/d/d8/Arepa_de_carne_mechada.jpg/500px-Arepa_de_carne_mechada.jpg",
        "allergens": [
          "milk",
          "eggs"
        ],
        "allergens_pending": false
      },
      {
        "name_es": "Arepa de Queso",
        "name_en": "Cheese Arepa",
        "description_es": "De maíz, rellena de queso.",
        "description_en": "Corn arepa filled with cheese.",
        "price_cents": 450,
        "image_url": "https://thumb.wikimedia.org/wikipedia/commons/thumb/7/75/Arepa_de_queso_by_jslander.png/500px-Arepa_de_queso_by_jslander.png",
        "allergens": [
          "milk"
        ],
        "allergens_pending": false
      }
    ]
  },
  {
    "name_es": "Extras",
    "name_en": "Sides",
    "description_es": null,
    "description_en": null,
    "products": [
      {
        "name_es": "Plátano Verde",
        "name_en": "Green Plantain",
        "description_es": "Patacón.",
        "description_en": "Fried green plantain (patacón).",
        "price_cents": 500,
        "image_url": "https://thumb.wikimedia.org/wikipedia/commons/thumb/3/3b/Patacones_con_queso_-_Barranquilla.jpg/500px-Patacones_con_queso_-_Barranquilla.jpg",
        "allergens": [],
        "allergens_pending": false
      },
      {
        "name_es": "Arroz Frito",
        "name_en": "Fried Rice",
        "description_es": "Arroz frito tres delicias (guisante, zanahoria y huevo).",
        "description_en": "\"Three delights\" fried rice (peas, carrot and egg).",
        "price_cents": 500,
        "image_url": "/carta/arroz-frito.webp",
        "allergens": [
          "eggs",
          "soy",
          "gluten"
        ],
        "allergens_pending": false
      },
      {
        "name_es": "Plátano Dulce Frito",
        "name_en": "Fried Sweet Plantain",
        "description_es": "Rodajas de plátano maduro fritas, doradas y tiernas, con dulzor natural.",
        "description_en": "Fried ripe plantain slices, golden and tender, naturally sweet.",
        "price_cents": 500,
        "image_url": "https://thumb.wikimedia.org/wikipedia/commons/thumb/0/08/Fried_ripe_plantain.jpg/500px-Fried_ripe_plantain.jpg",
        "allergens": [],
        "allergens_pending": false
      },
      {
        "name_es": "Yuca Frita",
        "name_en": "Fried Cassava (Yuca)",
        "description_es": "Trozos de yuca (mandioca) frita.",
        "description_en": "Fried cassava (yuca) pieces.",
        "price_cents": 500,
        "image_url": "https://thumb.wikimedia.org/wikipedia/commons/thumb/8/85/Mandioca_frita_en_restaurante_de_Argentina.jpg/500px-Mandioca_frita_en_restaurante_de_Argentina.jpg",
        "allergens": [],
        "allergens_pending": false
      },
      {
        "name_es": "Patatas Fritas",
        "name_en": "French Fries",
        "description_es": "Patatas cortadas y fritas.",
        "description_en": "Freshly cut fried potatoes.",
        "price_cents": 450,
        "image_url": "https://thumb.wikimedia.org/wikipedia/commons/thumb/8/83/French_Fries.JPG/500px-French_Fries.JPG",
        "allergens": [],
        "allergens_pending": false
      }
    ]
  },
  {
    "name_es": "Bocadillos",
    "name_en": "Baguettes",
    "description_es": "Pan rústico · Extras: queso 2,00 € · huevo 2,50 € · beicon 3,50 € · patatas 3,50 €",
    "description_en": "Rustic bread · Extras: cheese €2.00 · egg €2.50 · bacon €3.50 · fries €3.50",
    "products": [
      {
        "name_es": "Bocadillo de Aguacate",
        "name_en": "Avocado Baguette",
        "description_es": "Pan rústico, base de lechuga, tomate y aguacate.",
        "description_en": "Rustic bread with a lettuce base, tomato and avocado.",
        "price_cents": 650,
        "image_url": "/carta/boc-aguacate.webp",
        "allergens": [
          "gluten"
        ],
        "allergens_pending": false
      },
      {
        "name_es": "Bocadillo de Atún",
        "name_en": "Tuna Baguette",
        "description_es": "Pan rústico relleno de atún, especias, ensalada de tomate, lechuga y aceituna. Muy jugoso.",
        "description_en": "Rustic bread filled with tuna, spices, tomato salad, lettuce and olive. Very juicy.",
        "price_cents": 650,
        "image_url": "https://thumb.wikimedia.org/wikipedia/commons/thumb/8/88/Bocadillo_at%C3%BAn.JPG/500px-Bocadillo_at%C3%BAn.JPG",
        "allergens": [
          "gluten",
          "fish"
        ],
        "allergens_pending": false
      },
      {
        "name_es": "Bocadillo de Pollo",
        "name_en": "Chicken Baguette",
        "description_es": "Pan rústico relleno de pollo, queso, especias, ensalada y mayonesa. Muy jugoso.",
        "description_en": "Rustic bread filled with chicken, cheese, spices, salad and mayonnaise. Very juicy.",
        "price_cents": 650,
        "image_url": "/carta/boc-pollo.webp",
        "allergens": [
          "gluten",
          "milk",
          "eggs"
        ],
        "allergens_pending": false
      },
      {
        "name_es": "Bocadillo de Lomo",
        "name_en": "Pork Loin Baguette",
        "description_es": "Pan rústico relleno de lomo, queso, especias y ensalada. Muy jugoso.",
        "description_en": "Rustic bread filled with pork loin, cheese, spices and salad. Very juicy.",
        "price_cents": 650,
        "image_url": "https://thumb.wikimedia.org/wikipedia/commons/thumb/8/82/3.-BOCADILLO-LOMO-Y-QUESO-min-scaled.jpg/500px-3.-BOCADILLO-LOMO-Y-QUESO-min-scaled.jpg",
        "allergens": [
          "gluten",
          "milk"
        ],
        "allergens_pending": false
      },
      {
        "name_es": "Bocadillo de Beicon",
        "name_en": "Bacon Baguette",
        "description_es": "Pan rústico relleno de beicon, queso, especias y ensalada. Muy jugoso.",
        "description_en": "Rustic bread filled with bacon, cheese, spices and salad. Very juicy.",
        "price_cents": 650,
        "image_url": "https://thumb.wikimedia.org/wikipedia/commons/thumb/a/a9/Bocadillo_Espa%C3%B1ol.jpg/500px-Bocadillo_Espa%C3%B1ol.jpg",
        "allergens": [
          "gluten",
          "milk"
        ],
        "allergens_pending": false
      },
      {
        "name_es": "Bocadillo de Tortilla",
        "name_en": "Omelette Baguette",
        "description_es": "Pan rústico relleno de tortilla de huevo, queso, especias y ensalada. Muy jugoso.",
        "description_en": "Rustic bread filled with egg omelette, cheese, spices and salad. Very juicy.",
        "price_cents": 500,
        "image_url": "https://thumb.wikimedia.org/wikipedia/commons/thumb/e/e2/Bocadillo_de_Tortilla_de_patatas_-_34.jpg/500px-Bocadillo_de_Tortilla_de_patatas_-_34.jpg",
        "allergens": [
          "gluten",
          "eggs",
          "milk"
        ],
        "allergens_pending": false
      },
      {
        "name_es": "Bocadillo de Milanesa (Ternera o Pollo)",
        "name_en": "Milanesa Baguette (Beef or Chicken)",
        "description_es": "Pan rústico relleno de milanesa frita con queso, especias y ensalada. Muy jugoso.",
        "description_en": "Rustic bread filled with fried breaded cutlet, cheese, spices and salad. Very juicy.",
        "price_cents": 700,
        "image_url": "https://thumb.wikimedia.org/wikipedia/commons/thumb/9/94/S%C3%A1ndwich_de_milanesa_tucumano.jpg/500px-S%C3%A1ndwich_de_milanesa_tucumano.jpg",
        "allergens": [
          "gluten",
          "eggs",
          "milk"
        ],
        "allergens_pending": false
      },
      {
        "name_es": "Bocadillo de Jamón Serrano y Queso",
        "name_en": "Serrano Ham & Cheese Baguette",
        "description_es": "Pan rústico relleno de jamón serrano y queso, con ensalada.",
        "description_en": "Rustic bread filled with Serrano ham and cheese, with salad.",
        "price_cents": 480,
        "image_url": "https://thumb.wikimedia.org/wikipedia/commons/thumb/1/16/Bocadillo_de_Jam%C3%B3n_Serrano_-_travelwayoflife.jpg/500px-Bocadillo_de_Jam%C3%B3n_Serrano_-_travelwayoflife.jpg",
        "allergens": [
          "gluten",
          "milk"
        ],
        "allergens_pending": false
      },
      {
        "name_es": "Bocadillo de Jamón York y Queso",
        "name_en": "Ham & Cheese Baguette",
        "description_es": "Pan rústico relleno de jamón York y queso, con ensalada.",
        "description_en": "Rustic bread filled with cooked ham and cheese, with salad.",
        "price_cents": 480,
        "image_url": "https://thumb.wikimedia.org/wikipedia/commons/thumb/a/a2/Caf%C3%A9_con_leche_y_bocata_de_jam%C3%B3n_serrano_con_queso.001_-_Valen%C3%A7a_do_Minho.jpg/500px-Caf%C3%A9_con_leche_y_bocata_de_jam%C3%B3n_serrano_con_queso.001_-_Valen%C3%A7a_do_Minho.jpg",
        "allergens": [
          "gluten",
          "milk"
        ],
        "allergens_pending": false
      },
      {
        "name_es": "Bocadillo de Queso",
        "name_en": "Cheese Baguette",
        "description_es": "Pan rústico relleno de queso cheddar.",
        "description_en": "Rustic bread filled with cheddar cheese.",
        "price_cents": 420,
        "image_url": null,
        "allergens": [
          "gluten",
          "milk"
        ],
        "allergens_pending": false
      }
    ]
  },
  {
    "name_es": "Sándwiches",
    "name_en": "Sandwiches",
    "description_es": "Pan de molde",
    "description_en": "Sliced bread",
    "products": [
      {
        "name_es": "Sándwich Simple",
        "name_en": "Simple Sandwich",
        "description_es": "Pan de molde relleno de jamón y queso.",
        "description_en": "Sliced bread filled with ham and cheese.",
        "price_cents": 300,
        "image_url": "https://thumb.wikimedia.org/wikipedia/commons/thumb/f/fb/Key_West_Cuban_mix.jpg/500px-Key_West_Cuban_mix.jpg",
        "allergens": [
          "gluten",
          "milk"
        ],
        "allergens_pending": false
      },
      {
        "name_es": "Sándwich Triple Vegetal",
        "name_en": "Triple Veggie Sandwich",
        "description_es": "Pan de molde relleno de tomate, huevo cocido, aguacate, especias y salsa. Muy jugoso.",
        "description_en": "Sliced bread filled with tomato, boiled egg, avocado, spices and sauce. Very juicy.",
        "price_cents": 550,
        "image_url": null,
        "allergens": [],
        "allergens_pending": true
      },
      {
        "name_es": "Sándwich de Atún",
        "name_en": "Tuna Sandwich",
        "description_es": "Pan de molde relleno de atún, queso, especias, ensalada y mayonesa. Muy jugoso.",
        "description_en": "Sliced bread filled with tuna, cheese, spices, salad and mayonnaise. Very juicy.",
        "price_cents": 650,
        "image_url": "https://thumb.wikimedia.org/wikipedia/commons/thumb/6/6c/Tuna_salad_sandwich_%281%29.jpg/500px-Tuna_salad_sandwich_%281%29.jpg",
        "allergens": [
          "gluten",
          "fish",
          "milk",
          "eggs"
        ],
        "allergens_pending": false
      },
      {
        "name_es": "Sándwich Cubano",
        "name_en": "Cuban Sandwich",
        "description_es": "Pan de molde relleno de lomo, queso, salsa, especias y ensalada. Muy jugoso.",
        "description_en": "Sliced bread filled with pork loin, cheese, sauce, spices and salad. Very juicy.",
        "price_cents": 750,
        "image_url": "/carta/sandwich.webp",
        "allergens": [],
        "allergens_pending": true
      },
      {
        "name_es": "Sándwich de Bacon",
        "name_en": "Bacon Sandwich",
        "description_es": "Pan de molde relleno de beicon, queso, especias, ensalada y salsa. Muy jugoso.",
        "description_en": "Sliced bread filled with bacon, cheese, spices, salad and sauce. Very juicy.",
        "price_cents": 750,
        "image_url": "https://thumb.wikimedia.org/wikipedia/commons/thumb/6/6f/Bacon_Sandwich_Day.jpg/500px-Bacon_Sandwich_Day.jpg",
        "allergens": [],
        "allergens_pending": true
      }
    ]
  },
  {
    "name_es": "Tostadas",
    "name_en": "Toasts (tostadas)",
    "description_es": "Pan rústico · Extras: queso 2,00 € · huevo 2,50 € · beicon 2,50 € · patatas 3,50 €",
    "description_en": "Rustic bread · Extras: cheese €2.00 · egg €2.50 · bacon €2.50 · fries €3.50",
    "products": [
      {
        "name_es": "Tostada Simple",
        "name_en": "Plain Toast",
        "description_es": "Pan rústico, base de aceite de oliva y sal.",
        "description_en": "Rustic bread with olive oil and salt.",
        "price_cents": 200,
        "image_url": "https://thumb.wikimedia.org/wikipedia/commons/thumb/c/c4/Rodajas_de_pan_con_aceite_de_oliva_tostadas_al_horno%2C_gastronom%C3%ADa_valenciana.jpg/500px-Rodajas_de_pan_con_aceite_de_oliva_tostadas_al_horno%2C_gastronom%C3%ADa_valenciana.jpg",
        "allergens": [
          "gluten"
        ],
        "allergens_pending": false
      },
      {
        "name_es": "Tostada con Tomate",
        "name_en": "Tomato Toast",
        "description_es": "Pan rústico, base de aceite de oliva, tomate y sal.",
        "description_en": "Rustic bread with olive oil, tomato and salt.",
        "price_cents": 210,
        "image_url": "https://thumb.wikimedia.org/wikipedia/commons/thumb/1/1b/Pa_amb_tom%C3%A0quet_-_001.jpg/500px-Pa_amb_tom%C3%A0quet_-_001.jpg",
        "allergens": [
          "gluten"
        ],
        "allergens_pending": false
      },
      {
        "name_es": "Tostada de Jamón Serrano y Queso",
        "name_en": "Serrano Ham & Cheese Toast",
        "description_es": "Pan rústico con tomate, jamón serrano y queso.",
        "description_en": "Rustic bread with tomato, Serrano ham and cheese.",
        "price_cents": 450,
        "image_url": "/carta/tostada.webp",
        "allergens": [
          "gluten",
          "milk"
        ],
        "allergens_pending": false
      },
      {
        "name_es": "Tostada de Jamón York y Queso",
        "name_en": "Ham & Cheese Toast",
        "description_es": "Pan rústico relleno de jamón York y queso.",
        "description_en": "Rustic bread with cooked ham and cheese.",
        "price_cents": 420,
        "image_url": "https://thumb.wikimedia.org/wikipedia/commons/thumb/c/c4/Ham%26Cheese_Toast.jpg/500px-Ham%26Cheese_Toast.jpg",
        "allergens": [
          "gluten",
          "milk"
        ],
        "allergens_pending": false
      },
      {
        "name_es": "Tostada de Queso",
        "name_en": "Cheese Toast",
        "description_es": "Pan rústico con tomate y queso.",
        "description_en": "Rustic bread with tomato and cheese.",
        "price_cents": 390,
        "image_url": "https://thumb.wikimedia.org/wikipedia/commons/thumb/b/ba/Cheese_on_toast_hi_res.jpg/500px-Cheese_on_toast_hi_res.jpg",
        "allergens": [
          "gluten",
          "milk"
        ],
        "allergens_pending": false
      },
      {
        "name_es": "Tostada de Aguacate",
        "name_en": "Avocado Toast",
        "description_es": "Pan rústico con aguacate, huevos, tomate y especias. Muy jugosa.",
        "description_en": "Rustic bread with avocado, eggs, tomato and spices. Very juicy.",
        "price_cents": 650,
        "image_url": "https://thumb.wikimedia.org/wikipedia/commons/thumb/b/be/Skinny-Fried-Egg-and-Avocado-Toast_%2835944260285%29.jpg/500px-Skinny-Fried-Egg-and-Avocado-Toast_%2835944260285%29.jpg",
        "allergens": [
          "gluten",
          "eggs"
        ],
        "allergens_pending": false
      },
      {
        "name_es": "Tostada de Burrata",
        "name_en": "Burrata Toast",
        "description_es": "Pan rústico con burrata, tomate y especias. Muy jugosa.",
        "description_en": "Rustic bread with burrata, tomato and spices. Very juicy.",
        "price_cents": 650,
        "image_url": "https://thumb.wikimedia.org/wikipedia/commons/thumb/c/cc/Burrata_-_Nanninella.jpg/500px-Burrata_-_Nanninella.jpg",
        "allergens": [
          "gluten",
          "milk"
        ],
        "allergens_pending": false
      }
    ]
  },
  {
    "name_es": "Naturales y zumos",
    "name_en": "Fresh Drinks & Juices",
    "description_es": "Recién hechos",
    "description_en": "Freshly made",
    "products": [
      {
        "name_es": "Zumo de Naranja Natural (grande)",
        "name_en": "Freshly Squeezed Orange Juice (large)",
        "description_es": null,
        "description_en": null,
        "price_cents": 500,
        "image_url": "/carta/d-naranja-g.webp",
        "allergens": [],
        "allergens_pending": false
      },
      {
        "name_es": "Zumo de Naranja Natural (pequeño)",
        "name_en": "Freshly Squeezed Orange Juice (small)",
        "description_es": null,
        "description_en": null,
        "price_cents": 350,
        "image_url": "/carta/d-naranja-p.webp",
        "allergens": [],
        "allergens_pending": false
      },
      {
        "name_es": "Limonada Natural",
        "name_en": "Fresh Lemonade",
        "description_es": null,
        "description_en": null,
        "price_cents": 500,
        "image_url": "/carta/d-limonada.webp",
        "allergens": [],
        "allergens_pending": false
      },
      {
        "name_es": "Limonada de Coco Natural",
        "name_en": "Fresh Coconut Lemonade",
        "description_es": null,
        "description_en": null,
        "price_cents": 500,
        "image_url": "/carta/d-limonada-coco.webp",
        "allergens": [],
        "allergens_pending": false
      },
      {
        "name_es": "Limonada Brasileña Natural",
        "name_en": "Fresh Brazilian Lemonade",
        "description_es": null,
        "description_en": null,
        "price_cents": 500,
        "image_url": "/carta/d-limonada-br.webp",
        "allergens": [
          "milk"
        ],
        "allergens_pending": false
      },
      {
        "name_es": "Mocochinchi Natural",
        "name_en": "Fresh Mocochinchi (dried-peach drink)",
        "description_es": null,
        "description_en": null,
        "price_cents": 260,
        "image_url": "/carta/d-mocochinchi.webp",
        "allergens": [
          "sulphites"
        ],
        "allergens_pending": false
      },
      {
        "name_es": "Zumos 200 ml",
        "name_en": "Juices, 200 ml",
        "description_es": "Melocotón, piña, manzana, naranja o pera.",
        "description_en": "Peach, pineapple, apple, orange or pear.",
        "price_cents": 220,
        "image_url": "/carta/d-zumos.webp",
        "allergens": [],
        "allergens_pending": false
      },
      {
        "name_es": "Lacao 200 ml",
        "name_en": "Chocolate Milk (Cacaolat), 200 ml",
        "description_es": null,
        "description_en": null,
        "price_cents": 290,
        "image_url": "/carta/d-lacao.webp",
        "allergens": [
          "milk"
        ],
        "allergens_pending": false
      }
    ]
  },
  {
    "name_es": "Smoothies",
    "name_en": "Smoothies",
    "description_es": "De fruta · Leche vegetal o sin lactosa +0,50 € · Fruta extra +0,50 €",
    "description_en": "Fruit-based · Plant-based or lactose-free milk +€0.50 · Extra fruit +€0.50",
    "products": [
      {
        "name_es": "Smoothie de Fresa",
        "name_en": "Strawberry Smoothie",
        "description_es": null,
        "description_en": null,
        "price_cents": 500,
        "image_url": "/carta/s-fresa.webp",
        "allergens": [
          "milk"
        ],
        "allergens_pending": false
      },
      {
        "name_es": "Smoothie de Mora",
        "name_en": "Blackberry Smoothie",
        "description_es": null,
        "description_en": null,
        "price_cents": 500,
        "image_url": "/carta/s-mora.webp",
        "allergens": [
          "milk"
        ],
        "allergens_pending": false
      },
      {
        "name_es": "Smoothie de Maracuyá",
        "name_en": "Passion Fruit Smoothie",
        "description_es": null,
        "description_en": null,
        "price_cents": 500,
        "image_url": "/carta/s-maracuya.webp",
        "allergens": [
          "milk"
        ],
        "allergens_pending": false
      },
      {
        "name_es": "Smoothie de Mango",
        "name_en": "Mango Smoothie",
        "description_es": null,
        "description_en": null,
        "price_cents": 500,
        "image_url": "/carta/s-mango.webp",
        "allergens": [
          "milk"
        ],
        "allergens_pending": false
      },
      {
        "name_es": "Smoothie de Piña",
        "name_en": "Pineapple Smoothie",
        "description_es": null,
        "description_en": null,
        "price_cents": 500,
        "image_url": "/carta/s-pina.webp",
        "allergens": [
          "milk"
        ],
        "allergens_pending": false
      },
      {
        "name_es": "Smoothie de Banana",
        "name_en": "Banana Smoothie",
        "description_es": null,
        "description_en": null,
        "price_cents": 500,
        "image_url": "/carta/s-banana.webp",
        "allergens": [
          "milk"
        ],
        "allergens_pending": false
      },
      {
        "name_es": "Smoothie de Guayaba",
        "name_en": "Guava Smoothie",
        "description_es": null,
        "description_en": null,
        "price_cents": 500,
        "image_url": "/carta/s-guayaba.webp",
        "allergens": [
          "milk"
        ],
        "allergens_pending": false
      },
      {
        "name_es": "Smoothie de Guanábana",
        "name_en": "Soursop Smoothie",
        "description_es": null,
        "description_en": null,
        "price_cents": 500,
        "image_url": "/carta/s-guanabana.webp",
        "allergens": [
          "milk"
        ],
        "allergens_pending": false
      },
      {
        "name_es": "Smoothie de Papaya",
        "name_en": "Papaya Smoothie",
        "description_es": null,
        "description_en": null,
        "price_cents": 500,
        "image_url": "/carta/s-papaya.webp",
        "allergens": [
          "milk"
        ],
        "allergens_pending": false
      },
      {
        "name_es": "Smoothie de Lulo",
        "name_en": "Lulo Smoothie",
        "description_es": null,
        "description_en": null,
        "price_cents": 500,
        "image_url": "/carta/s-lulo.webp",
        "allergens": [
          "milk"
        ],
        "allergens_pending": false
      },
      {
        "name_es": "Smoothie de Piña Colada",
        "name_en": "Piña Colada Smoothie",
        "description_es": null,
        "description_en": null,
        "price_cents": 500,
        "image_url": "/carta/s-colada.webp",
        "allergens": [
          "milk"
        ],
        "allergens_pending": false
      },
      {
        "name_es": "Smoothie de Açaí",
        "name_en": "Açaí Smoothie",
        "description_es": null,
        "description_en": null,
        "price_cents": 600,
        "image_url": "/carta/s-acai.webp",
        "allergens": [
          "milk"
        ],
        "allergens_pending": false
      }
    ]
  },
  {
    "name_es": "Refrescos y agua",
    "name_en": "Soft Drinks & Water",
    "description_es": null,
    "description_en": null,
    "products": [
      {
        "name_es": "Agua Mineral de Medio Litro",
        "name_en": "Mineral Water, 0.5 L",
        "description_es": null,
        "description_en": null,
        "price_cents": 180,
        "image_url": "/carta/t-agua.webp",
        "allergens": [],
        "allergens_pending": false
      },
      {
        "name_es": "Agua con Gas 300 ml",
        "name_en": "Sparkling Water, 300 ml",
        "description_es": null,
        "description_en": null,
        "price_cents": 260,
        "image_url": "/carta/d-agua-gas.webp",
        "allergens": [],
        "allergens_pending": false
      },
      {
        "name_es": "Coca-Cola Lata 330 ml",
        "name_en": "Coca-Cola Can, 330 ml",
        "description_es": null,
        "description_en": null,
        "price_cents": 260,
        "image_url": "/carta/t-coca.webp",
        "allergens": [],
        "allergens_pending": false
      },
      {
        "name_es": "Coca-Cola Zero Lata 330 ml",
        "name_en": "Coca-Cola Zero Can, 330 ml",
        "description_es": null,
        "description_en": null,
        "price_cents": 260,
        "image_url": "/carta/t-zero.webp",
        "allergens": [],
        "allergens_pending": false
      },
      {
        "name_es": "Coca-Cola 350 ml",
        "name_en": "Coca-Cola, 350 ml",
        "description_es": "Normal, Zero o Zero Zero.",
        "description_en": "Regular, Zero or Zero Zero.",
        "price_cents": 290,
        "image_url": "/carta/t-coca.webp",
        "allergens": [],
        "allergens_pending": false
      },
      {
        "name_es": "Coca-Cola 500 ml",
        "name_en": "Coca-Cola, 500 ml",
        "description_es": "Normal o Zero.",
        "description_en": "Regular or Zero.",
        "price_cents": 320,
        "image_url": "/carta/d-cola500.webp",
        "allergens": [],
        "allergens_pending": false
      },
      {
        "name_es": "Sprite, Fanta Naranja o Aquarius 350 ml",
        "name_en": "Sprite, Fanta Orange or Aquarius, 350 ml",
        "description_es": "Aquarius de naranja o de limón.",
        "description_en": "Aquarius orange or lemon.",
        "price_cents": 280,
        "image_url": "/carta/d-trio.webp",
        "allergens": [],
        "allergens_pending": false
      },
      {
        "name_es": "Aquarius y Fuze Tea 330 ml",
        "name_en": "Aquarius & Fuze Tea, 330 ml",
        "description_es": "Aquarius naranja o limón; Fuze Tea maracuyá o limón.",
        "description_en": "Aquarius orange or lemon; Fuze Tea passion fruit or lemon.",
        "price_cents": 260,
        "image_url": "/carta/d-aquarius-fuze.webp",
        "allergens": [],
        "allergens_pending": false
      },
      {
        "name_es": "Tónica 200 ml",
        "name_en": "Tonic Water, 200 ml",
        "description_es": null,
        "description_en": null,
        "price_cents": 290,
        "image_url": "/carta/d-tonica.webp",
        "allergens": [],
        "allergens_pending": false
      },
      {
        "name_es": "Red Bull 200 ml",
        "name_en": "Red Bull, 200 ml",
        "description_es": null,
        "description_en": null,
        "price_cents": 290,
        "image_url": "/carta/d-redbull.webp",
        "allergens": [],
        "allergens_pending": false
      },
      {
        "name_es": "Monster 200 ml",
        "name_en": "Monster, 200 ml",
        "description_es": null,
        "description_en": null,
        "price_cents": 290,
        "image_url": "/carta/d-monster.webp",
        "allergens": [],
        "allergens_pending": false
      },
      {
        "name_es": "La Colombiana",
        "name_en": "La Colombiana (Colombian soda)",
        "description_es": null,
        "description_en": null,
        "price_cents": 320,
        "image_url": "/carta/d-colombiana.webp",
        "allergens": [],
        "allergens_pending": false
      },
      {
        "name_es": "Pony Malta 33 cl",
        "name_en": "Pony Malta (malt drink), 33 cl",
        "description_es": null,
        "description_en": null,
        "price_cents": 320,
        "image_url": "/carta/t-pony.webp",
        "allergens": [
          "gluten"
        ],
        "allergens_pending": false
      },
      {
        "name_es": "Postobón Uva 500 ml",
        "name_en": "Postobón Grape Soda, 500 ml",
        "description_es": null,
        "description_en": null,
        "price_cents": 350,
        "image_url": "/carta/t-postobon.webp",
        "allergens": [],
        "allergens_pending": false
      }
    ]
  },
  {
    "name_es": "Cervezas",
    "name_en": "Beers",
    "description_es": "Frías",
    "description_en": "Ice cold",
    "products": [
      {
        "name_es": "Estrella Galicia 33 cl",
        "name_en": "Estrella Galicia, 33 cl",
        "description_es": null,
        "description_en": null,
        "price_cents": null,
        "image_url": "/carta/d-eg.webp",
        "allergens": [
          "gluten"
        ],
        "allergens_pending": false
      },
      {
        "name_es": "Estrella Galicia Sin Gluten 33 cl",
        "name_en": "Estrella Galicia Gluten-Free, 33 cl",
        "description_es": null,
        "description_en": null,
        "price_cents": null,
        "image_url": "/carta/d-eg-sg.webp",
        "allergens": [],
        "allergens_pending": false
      },
      {
        "name_es": "Estrella Galicia 0,0 33 cl",
        "name_en": "Estrella Galicia 0.0, 33 cl",
        "description_es": null,
        "description_en": null,
        "price_cents": null,
        "image_url": "/carta/d-eg-00.webp",
        "allergens": [
          "gluten"
        ],
        "allergens_pending": false
      },
      {
        "name_es": "Radler 33 cl",
        "name_en": "Radler, 33 cl",
        "description_es": null,
        "description_en": null,
        "price_cents": null,
        "image_url": "/carta/d-radler.webp",
        "allergens": [
          "gluten"
        ],
        "allergens_pending": false
      },
      {
        "name_es": "Ladrón de Manzanas 33 cl",
        "name_en": "Ladrón de Manzanas (cider), 33 cl",
        "description_es": null,
        "description_en": null,
        "price_cents": null,
        "image_url": "/carta/d-ladron.webp",
        "allergens": [
          "sulphites"
        ],
        "allergens_pending": false
      },
      {
        "name_es": "Coronita 33 cl",
        "name_en": "Coronita, 33 cl",
        "description_es": null,
        "description_en": null,
        "price_cents": null,
        "image_url": "/carta/d-coronita.webp",
        "allergens": [
          "gluten"
        ],
        "allergens_pending": false
      },
      {
        "name_es": "Heineken 33 cl",
        "name_en": "Heineken, 33 cl",
        "description_es": null,
        "description_en": null,
        "price_cents": null,
        "image_url": "/carta/d-heineken.webp",
        "allergens": [
          "gluten"
        ],
        "allergens_pending": false
      },
      {
        "name_es": "Heineken Lata 33 cl (para llevar)",
        "name_en": "Heineken Can, 33 cl (to take away)",
        "description_es": null,
        "description_en": null,
        "price_cents": 280,
        "image_url": "/carta/d-heineken-lata.webp",
        "allergens": [
          "gluten"
        ],
        "allergens_pending": false
      },
      {
        "name_es": "Coronita Lata 33 cl (para llevar)",
        "name_en": "Coronita Can, 33 cl (to take away)",
        "description_es": null,
        "description_en": null,
        "price_cents": 280,
        "image_url": "/carta/d-coronita-lata.webp",
        "allergens": [
          "gluten"
        ],
        "allergens_pending": false
      },
      {
        "name_es": "Caña",
        "name_en": "Draught Beer (caña)",
        "description_es": null,
        "description_en": null,
        "price_cents": null,
        "image_url": "/carta/d-cana.webp",
        "allergens": [
          "gluten"
        ],
        "allergens_pending": false
      },
      {
        "name_es": "Sandy",
        "name_en": "Sandy (beer with lemonade)",
        "description_es": null,
        "description_en": null,
        "price_cents": null,
        "image_url": "/carta/d-sandy.webp",
        "allergens": [
          "gluten"
        ],
        "allergens_pending": false
      },
      {
        "name_es": "Caña Jarra",
        "name_en": "Draught Beer, Large Mug",
        "description_es": null,
        "description_en": null,
        "price_cents": null,
        "image_url": "/carta/d-cana-jarra.webp",
        "allergens": [
          "gluten"
        ],
        "allergens_pending": false
      },
      {
        "name_es": "Sandy en Jarra",
        "name_en": "Sandy, Large Mug",
        "description_es": null,
        "description_en": null,
        "price_cents": null,
        "image_url": "/carta/d-sandy-jarra.webp",
        "allergens": [
          "gluten"
        ],
        "allergens_pending": false
      }
    ]
  },
  {
    "name_es": "Combinados y copas",
    "name_en": "Mixed Drinks & Spirits",
    "description_es": "Para brindar",
    "description_en": "Cheers",
    "products": [
      {
        "name_es": "Gin-Tonic Beefeater",
        "name_en": "Beefeater Gin & Tonic",
        "description_es": null,
        "description_en": null,
        "price_cents": 800,
        "image_url": "/carta/d-gt-beefeater.webp",
        "allergens": [],
        "allergens_pending": false
      },
      {
        "name_es": "Gin-Tonic Premium",
        "name_en": "Premium Gin & Tonic",
        "description_es": "Bombay Sapphire u Original.",
        "description_en": "Bombay Sapphire or Original.",
        "price_cents": 800,
        "image_url": "/carta/d-gt-premium.webp",
        "allergens": [],
        "allergens_pending": false
      },
      {
        "name_es": "Combinado de Whisky",
        "name_en": "Whisky Mixed Drink",
        "description_es": "Ballantine's, J&B o Johnnie Walker.",
        "description_en": "Ballantine's, J&B or Johnnie Walker.",
        "price_cents": 800,
        "image_url": "/carta/d-whisky-c.webp",
        "allergens": [],
        "allergens_pending": false
      },
      {
        "name_es": "Combinado de Ron",
        "name_en": "Rum Mixed Drink",
        "description_es": "Barceló, Añejo, Brugal o Havana Club.",
        "description_en": "Barceló, Añejo, Brugal or Havana Club.",
        "price_cents": 800,
        "image_url": "/carta/d-ron-c.webp",
        "allergens": [],
        "allergens_pending": false
      },
      {
        "name_es": "Martini Bianco con Sprite o Tónica",
        "name_en": "Martini Bianco with Sprite or Tonic",
        "description_es": null,
        "description_en": null,
        "price_cents": 800,
        "image_url": "/carta/d-martini-c.webp",
        "allergens": [
          "sulphites"
        ],
        "allergens_pending": false
      },
      {
        "name_es": "Copa de Hierbas / Coñac",
        "name_en": "Herbal Liqueur / Cognac, glass",
        "description_es": null,
        "description_en": null,
        "price_cents": 450,
        "image_url": "/carta/d-hierbas.webp",
        "allergens": [],
        "allergens_pending": false
      },
      {
        "name_es": "Copa de Whisky",
        "name_en": "Whisky, glass",
        "description_es": "Johnnie Walker o Ballantine's.",
        "description_en": "Johnnie Walker or Ballantine's.",
        "price_cents": 450,
        "image_url": "/carta/d-whisky.webp",
        "allergens": [],
        "allergens_pending": false
      },
      {
        "name_es": "Copa de Baileys",
        "name_en": "Baileys, glass",
        "description_es": null,
        "description_en": null,
        "price_cents": 470,
        "image_url": "/carta/d-baileys.webp",
        "allergens": [
          "milk"
        ],
        "allergens_pending": false
      },
      {
        "name_es": "Copa de Brandy / Coñac",
        "name_en": "Brandy / Cognac, glass",
        "description_es": null,
        "description_en": null,
        "price_cents": 470,
        "image_url": "/carta/d-brandy.webp",
        "allergens": [],
        "allergens_pending": false
      },
      {
        "name_es": "Copa de Jägermeister",
        "name_en": "Jägermeister, glass",
        "description_es": null,
        "description_en": null,
        "price_cents": 400,
        "image_url": "/carta/d-jager.webp",
        "allergens": [],
        "allergens_pending": false
      },
      {
        "name_es": "Copa de Martini Bianco / Rosso",
        "name_en": "Martini Bianco / Rosso, glass",
        "description_es": null,
        "description_en": null,
        "price_cents": 400,
        "image_url": "/carta/d-martini.webp",
        "allergens": [
          "sulphites"
        ],
        "allergens_pending": false
      },
      {
        "name_es": "Vino Blanco (copa)",
        "name_en": "White Wine, glass",
        "description_es": null,
        "description_en": null,
        "price_cents": 450,
        "image_url": "/carta/d-vino-b.webp",
        "allergens": [
          "sulphites"
        ],
        "allergens_pending": false
      },
      {
        "name_es": "Vino Tinto (copa)",
        "name_en": "Red Wine, glass",
        "description_es": null,
        "description_en": null,
        "price_cents": 450,
        "image_url": "/carta/d-vino-t.webp",
        "allergens": [
          "sulphites"
        ],
        "allergens_pending": false
      },
      {
        "name_es": "Chupitos",
        "name_en": "Shots",
        "description_es": null,
        "description_en": null,
        "price_cents": 300,
        "image_url": "/carta/d-chupitos.webp",
        "allergens": [],
        "allergens_pending": true
      }
    ]
  }
];
