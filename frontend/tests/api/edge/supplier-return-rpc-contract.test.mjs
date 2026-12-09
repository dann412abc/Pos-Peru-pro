import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const sqlPath = resolve(here, '../../../../supabase/migrations-preview/202612060004_supplier_return_exact_lot_rpcs.sql');
const sql = readFileSync(sqlPath, 'utf8');

test('supplier return RPC preview defines prevalidation and transactional writer', () => {
  assert.equal((sql.match(/CREATE OR REPLACE FUNCTION public\.pos_compra_devolucion_/g) ?? []).length, 2);
  assert.match(sql, /pos_compra_devolucion_prevalidar_auth\(p_payload jsonb\)/);
  assert.match(sql, /pos_compra_devolucion_registrar_auth\(p_payload jsonb\)/);
});

test('supplier return requires exact lot identity and rejects duplicate purchase lines', () => {
  assert.match(sql, /il\.id = v_lote/);
  assert.match(sql, /il\.compra_linea_id = cl\.id/);
  assert.match(sql, /il\.producto_id = cl\.producto_id/);
  assert.match(sql, /il\.variante_id IS NOT DISTINCT FROM cl\.variante_id/);
  assert.match(sql, /GROUP BY x->>'compraLineaId' HAVING count\(\*\) > 1/);
  assert.doesNotMatch(sql, /fecha_vencimiento ASC|NOT EXISTS\(SELECT 1 FROM public\.inventario_lote own/);
});

test('supplier return writer uses SHA-256 idempotency and aggregates stock by product/variant', () => {
  assert.match(sql, /extensions\.digest/);
  assert.match(sql, /'sha256'/);
  assert.match(sql, /GROUP BY cl\.producto_id,cl\.variante_id/);
  assert.match(sql, /v_variante bigint/);
});

test('supplier return writer updates purchase balance without creating cash movements', () => {
  assert.match(sql, /SET saldo_pendiente = greatest\(0,round\(saldo_pendiente-v_aplicado,2\)\)/);
  assert.doesNotMatch(sql, /INSERT INTO public\.caja_movimiento/);
  assert.match(sql, /INSERT INTO public\.movimiento_inventario/);
  assert.match(sql, /'SALIDA'/);
});

test('supplier return SQL is explicitly transactional and preview-only', () => {
  assert.match(sql, /^-- PREVIEW ONLY/m);
  assert.match(sql, /BEGIN;/);
  assert.match(sql.trimEnd(), /COMMIT;$/);
});
