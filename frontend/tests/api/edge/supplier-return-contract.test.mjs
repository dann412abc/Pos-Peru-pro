import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const page=fs.readFileSync('frontend/src/pages/Compras.tsx','utf8');
const api=fs.readFileSync('frontend/src/api/supabasePurchases.ts','utf8');
const edge=fs.readFileSync('frontend/functions/api/edge/[[path]].js','utf8');
const read=fs.readFileSync('supabase/migrations-preview/202611070009_purchases_read_rpc.sql','utf8');

test('purchase detail returns only the lot matching the exact purchase line identity',()=>{
  assert.match(read,/'loteId',\s*\([\s\S]*?il\.compra_linea_id=cl\.id[\s\S]*?il\.compra_id=c\.id[\s\S]*?il\.empresa_id=c\.empresa_id[\s\S]*?il\.sucursal_id=c\.sucursal_id[\s\S]*?il\.producto_id=cl\.producto_id[\s\S]*?il\.variante_id IS NOT DISTINCT FROM cl\.variante_id/);
});

test('Supabase UI prevalidates exact lot before committing supplier return',()=>{
  assert.match(page,/prevalidarDevolucionProveedorSupabase/);
  assert.match(page,/loteId/);
  assert.ok(page.indexOf('await prevalidarDevolucionProveedorSupabase') < page.indexOf('await registrarDevolucionProveedorSupabase'));
});

test('Supabase client requires positive safe lot IDs in final return payload',()=>{
  assert.match(api,/lineas: Array<\{ compraLineaId: number; loteId: number; cantidad: number \}>/);
  assert.match(api,/Number\.isSafeInteger\(x\.loteId\).*x\.loteId <= 0/);
});

test('Cloudflare preview and commit endpoints both require an exact lot ID',()=>{
  const preview=edge.slice(edge.indexOf("route === 'purchases/return-preview'"),edge.indexOf("route === 'purchases/return'"));
  const commit=edge.slice(edge.indexOf("route === 'purchases/return'"));
  assert.match(preview,/Number\.isSafeInteger\(x\.loteId\)/);
  assert.match(commit,/Number\.isSafeInteger\(x\.loteId\)/);
  assert.match(commit,/DUPLICATE_PURCHASE_LINES/);
});

test('legacy purchase-return path remains separate from Supabase prevalidation',()=>{
  assert.match(page,/api\.post\(\`\/compras\/\$\{detalle\.id\}\/devoluciones\`/);
  assert.match(page,/if \(esSupabase\)[\s\S]*prevalidarDevolucionProveedorSupabase[\s\S]*else r = await api\.post/);
});
