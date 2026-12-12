import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const legacyMigration = await readFile(new URL('./202611090009_inventory_waste_auth.sql', import.meta.url), 'utf8');
const migration = await readFile(new URL('./202612090001_inventory_waste_exact_lot_auth.sql', import.meta.url), 'utf8');
const router = await readFile(new URL('../../frontend/functions/api/edge/[[path]].js', import.meta.url), 'utf8');
const client = await readFile(new URL('../../frontend/src/api/supabaseInventory.ts', import.meta.url), 'utf8');
const page = await readFile(new URL('../../frontend/src/pages/Mermas.tsx', import.meta.url), 'utf8');

test('merma usa autenticación, permisos y descuento exclusivo del lote seleccionado', () => {
  assert.match(migration, /auth\.uid\(\)/);
  assert.match(migration, /mi_puede_ver_sucursal/);
  assert.match(migration, /mi_rol\(\)\s+IS DISTINCT FROM\s+'ADMIN'/);
  assert.match(migration, /pos_inventario_merma_lote_registrar_auth/);
  assert.match(migration, /WHERE il\.id=v_lote_id/);
  assert.match(migration, /SET cantidad_disponible=cantidad_disponible-v_cantidad/);
  assert.match(migration, /INVENTORY_WASTE_LOT_INSUFFICIENT/);
  assert.match(migration, /request_hash/);
  assert.match(migration, /INVENTORY_WASTE_IDEMPOTENCY_CONFLICT/);
  assert.doesNotMatch(migration, /pos_inventario_ajustar_lote_auth/);
});

test('la migración nueva bloquea el RPC anterior que consumía por FEFO', () => {
  assert.match(migration, /REVOKE ALL ON FUNCTION public\.pos_inventario_merma_registrar_auth\(jsonb\)\s+FROM PUBLIC,anon,authenticated;/);
  assert.match(legacyMigration, /pos_inventario_merma_registrar_auth/);
});

test('el historial muestra el lote real y conserva la lectura de lotes', () => {
  assert.match(migration, /'codigoLote',m\.codigo_lote/);
  assert.match(migration, /'fechaVencimiento',m\.fecha_vencimiento/);
  assert.match(legacyMigration, /pos_inventario_lotes_merma_auth/);
  assert.match(migration, /pos_inventario_mermas_listar_auth/);
});

test('Edge registra mermas con el RPC nuevo y conserva lectura de lotes/historial', () => {
  assert.match(router, /inventory\/waste\/lots/);
  assert.match(router, /inventory\/waste\/history/);
  assert.match(router, /inventory\/waste'/);
  assert.match(router, /pos_inventario_merma_lote_registrar_auth/);
  assert.doesNotMatch(router, /pos_inventario_merma_registrar_auth/);
});

test('cliente y pantalla envían el lote y conservan la clave para reintentos', () => {
  assert.match(client, /registrarMermaSupabase/);
  assert.match(client, /listarLotesMermaSupabase/);
  assert.match(client, /loteId/);
  assert.match(page, /registrarMermaSupabase/);
  assert.match(page, /loteId/);
  assert.match(page, /setMermaKey\(crearClaveIdempotente\('merma'\)\)/);

  const registered = page.indexOf("toast.success('Merma registrada");
  const failed = page.indexOf("}catch(e:any){toast.error", registered);

  assert.ok(registered >= 0 && failed > registered, 'expected confirmed success and error branches');
  assert.match(page.slice(registered, failed), /setMermaKey\(crearClaveIdempotente\('merma'\)\)/);
  assert.doesNotMatch(page.slice(failed), /setMermaKey/, 'the idempotency key must survive errors for retry');
});

test('variante usa BIGINT y los permisos SQL están separados por líneas reales', () => {
  assert.match(legacyMigration, /variante_id integer,/);
  assert.match(migration, /v_variante bigint;/);
  assert.match(migration, /NULLIF\(p_payload->>'varianteId',''\)::bigint/);
  assert.match(migration, /ALTER COLUMN variante_id TYPE bigint/);
  assert.doesNotMatch(migration, /\\\\nGRANT/);
});



