# Importar la carta de Don Simón

La carta sale del repo de la carta NFC (`nfc-card-byte8/Don-Simon-`, `data/*.js` + `assets/dishes/`).
Para regenerarla cuando cambie allí:

```bash
git clone --depth 1 https://github.com/nfc-card-byte8/Don-Simon- /tmp/carta-nfc
node scripts/carta/1-extraer.js /tmp/carta-nfc /tmp/carta.json
node scripts/carta/2-generar.js /tmp/carta.json /tmp/carta-nfc .
```

Genera `web/src/lib/carta-don-simon.ts` (modo demo), `supabase/seed-carta-don-simon.sql`
(Supabase) y copia las fotos a `web/public/carta/`. Las fotos de platos sin foto propia
se asignan con la tabla `FOOD` de `2-generar.js`.
