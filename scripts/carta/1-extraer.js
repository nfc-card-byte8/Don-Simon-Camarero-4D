// Paso 1: lee data/menu.js, alergenos.js y en.js del repo de la carta NFC y los vuelca a JSON.
// Uso: node scripts/carta/1-extraer.js <repo-carta-nfc> <salida.json>
const vm=require('vm'),fs=require('fs');const dir=process.argv[2];
const ctx={window:{}};vm.createContext(ctx);
for(const f of ['menu.js','alergenos.js','en.js'])vm.runInContext(fs.readFileSync(dir+'/data/'+f,'utf8'),ctx,{timeout:1000});
fs.writeFileSync(process.argv[3],JSON.stringify({menu:ctx.window.MENU_DATA,al:ctx.window.ALERGENOS,en:ctx.window.EN},null,1));
