// Paso 2: genera web/src/lib/carta-don-simon.ts, supabase/seed-carta-don-simon.sql y copia fotos.
// Uso: node scripts/carta/2-generar.js <carta.json> <repo-carta-nfc> <raiz-de-este-repo>
const fs=require('fs'),path=require('path');
const [,,dataFile,srcRepo,dst]=process.argv;
const d=JSON.parse(fs.readFileSync(dataFile,'utf8'));const m=d.menu,EN=d.en;
const AL={gluten:'gluten',crustaceos:'crustaceans',huevos:'eggs',pescado:'fish',cacahuetes:'peanuts',soja:'soy',lacteos:'milk',frutos_cascara:'nuts',apio:'celery',mostaza:'mustard',sesamo:'sesame',sulfitos:'sulphites',altramuces:'lupin',moluscos:'molluscs'};
const FOOD={"Salteña Mixta":"saltenas","Salteña de Pollo":"saltenas","Empanada de Pollo":"emp-pollo","Empanada de Ternera":"emp-ternera","Pan de Queso (chipa, cuñapé, pan de bono)":"cunape","Humita":"humita","Carimañola de Queso":"carimanola","Combo 1":"combo1","Combo 2":"combo2","Menú 6 Piezas":"pollo6","Menú Alitas BBQ 10 Piezas":"bbq10","Pollo Asado":"pollo-asado","Pollo Asado con Plátano":"pollo-asado2","Milanesa de Ternera":"milanesa","Milanesa de Pollo":"milanesa","Salchipapa":"salchipapa","Arepa Reina Pepiada":"arepas","Arroz Frito":"arroz-frito","Bocadillo de Aguacate":"boc-aguacate","Bocadillo de Pollo":"boc-pollo","Sándwich Cubano":"sandwich","Tostada de Jamón Serrano y Queso":"tostada"};
// Fotos libres de Wikimedia Commons para platos sin foto propia (créditos en docs/creditos-fotos.md).
const WM=Object.fromEntries(JSON.parse(fs.readFileSync(path.join(__dirname,'../../web/src/lib/fotos-wikimedia.json'),'utf8')).map(x=>[x.product,x.image_url]));
const en=(s)=>s?(EN[s]??null):null;
const join=(a)=>{const x=a.filter(Boolean);return x.length?x.join(' · '):null};
const used=new Set();const cats=[];
for(const c of m.categories){
  const prods=c.items.map(i=>{
    const ph=i.photo||FOOD[i.name]||null;let image=null;
    if(ph){const src=m.photos[ph].src;used.add(src);image='/carta/'+path.basename(src);}
    else if(WM[i.name]) image=WM[i.name];
    const a=d.al.items[i.name];
    return {name_es:i.name,name_en:en(i.name),description_es:i.note||null,description_en:en(i.note),
      price_cents:i.price==null?null:Math.round(i.price*100),image_url:image,
      allergens:a==null?[]:a.map(x=>{if(!AL[x])throw new Error(x);return AL[x]}),allergens_pending:a===null};
  });
  cats.push({name_es:c.title,name_en:en(c.title),description_es:join([c.kicker,c.note]),description_en:join([en(c.kicker),en(c.note)]),products:prods});
}
// TS
const ts=`/**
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

export const CARTA_DON_SIMON: CartaCategory[] = ${JSON.stringify(cats,null,2)};
`;
fs.writeFileSync(dst+'/web/src/lib/carta-don-simon.ts',ts);
// SQL
const q=(s)=>s==null?'null':"'"+String(s).replace(/'/g,"''")+"'";
let sql=`-- Carta real de Don Simón para Supabase (producción o local).
-- Generada desde la carta NFC (repo nfc-card-byte8/Don-Simon-): ${cats.length} categorías, ${cats.reduce((s,c)=>s+c.products.length,0)} productos.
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
`;
cats.forEach((c,ci)=>{
  sql+=`\n  -- ${c.name_es}\n  insert into public.categories (name_es, name_en, description_es, description_en, sort_order)\n  values (${q(c.name_es)}, ${q(c.name_en)}, ${q(c.description_es)}, ${q(c.description_en)}, ${ci+1}) returning id into c;\n`;
  c.products.forEach((p,pi)=>{
    const active=p.price_cents!=null;
    sql+=`  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)\n  values (c, ${q(p.name_es)}, ${q(p.name_en)}, ${q(p.description_es)}, ${q(p.description_en)}, ${p.price_cents??0}, ${q(p.image_url)}, ${active}, ${pi+1})`;
    if(p.allergens.length){sql+=` returning id into p;\n  insert into public.product_allergens (product_id, allergen_code) values ${p.allergens.map(a=>`(p, ${q(a)})`).join(', ')};\n`;}
    else sql+=';\n';
  });
});
sql+=`end $$;\n`;
fs.writeFileSync(dst+'/supabase/seed-carta-don-simon.sql',sql);
fs.mkdirSync(dst+'/web/public/carta',{recursive:true});
for(const s of used)fs.copyFileSync(path.join(srcRepo,s),path.join(dst,'web/public/carta',path.basename(s)));
console.log('cats',cats.length,'prods',cats.reduce((s,c)=>s+c.products.length,0),'images',used.size);
