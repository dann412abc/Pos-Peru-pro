import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const here=path.dirname(fileURLToPath(import.meta.url));
const page=fs.readFileSync(path.join(here,'../../../src/pages/Devoluciones.tsx'),'utf8');
const client=fs.readFileSync(path.join(here,'../../../src/api/client.ts'),'utf8');
test('auth provider Supabase is exported explicitly for module routing',()=>{
 assert.match(client,/export const ES_SUPABASE_AUTH = SUPABASE_AUTH/);
});
test('Devoluciones routes read, search and availability through Supabase Auth',()=>{
 assert.match(page,/if \(ES_MODO_DEMO \|\| !sucursalId\) return/);
 assert.match(page,/if \(ES_SUPABASE_AUTH\) \{\s*setDevoluciones\(await fetchSupabaseReturns\(sucursalId\) as Devolucion\[\]\);\s*return;/);
 assert.match(page,/ES_SUPABASE_AUTH\s*\?\s*await fetchSupabaseReturnAvailability\(Number\(id\)\)/);
 assert.match(page,/ES_SUPABASE_AUTH\s*\?\s*await searchSupabaseReturnReceipts\(q, sucursalId\)/);
});
test('legacy flow remains available outside Supabase Auth mode',()=>{
 assert.match(page,/api\.post\(`\/devoluciones\/ventas\/\$\{disponibilidad\.comprobante\.id\}`/);
 assert.match(page,/api\.get\('\/devoluciones'/);
});
test('return search only offers document types accepted by the transactional return service',()=>{
 assert.match(page,/\['01', '03'\]/);
 assert.doesNotMatch(page,/\['01', '03', 'NV'\]/);
 assert.match(page,/boletas y facturas/);
 const readSql=fs.readFileSync(path.join(here,'../../../../supabase/migrations-preview/202611090001_returns_read_auth.sql'),'utf8');
 assert.match(readSql,/c\.tipo IN \('01','03'\)/);
 assert.doesNotMatch(readSql,/c\.tipo IN \('01','03','NV'\)/);
});

test('credit note issuance stays unavailable in Supabase Auth until electronic integration exists',()=>{
 assert.match(page,/d\.notaCreditoId \? <span[\s\S]*?: ES_SUPABASE_AUTH \? <span className="text-xs text-gray-500">Emisión electrónica pendiente de integrar<\/span> : <button[\s\S]*?onClick=\{\(\) => emitirNotaCredito\(d\)\}/);
 assert.match(page,/async function emitirNotaCredito\(devolucion: Devolucion\)[\s\S]*?api\.post\(\`\/devoluciones\/\$\{devolucion\.id\}\/nota-credito\`\)/);
});
