import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const migration = readFileSync(new URL('./202612050002_inventory_transfer_admin_only.sql', import.meta.url), 'utf8');
const transferSql = readFileSync(new URL('./202611090008_inventory_transfers_auth.sql', import.meta.url), 'utf8');
const edge = readFileSync(new URL('../../frontend/functions/api/edge/[[path]].js', import.meta.url), 'utf8');
const page = readFileSync(new URL('../../frontend/src/pages/Productos.tsx', import.meta.url), 'utf8');

test('transfer admin guard is preview-only and requires the existing atomic writer', () => {
  assert.match(migration, /PREVIEW ONLY/);
  assert.match(migration, /pos_inventario_transferir_auth\(jsonb\)/);
  assert.match(migration, /RENAME TO pos_inventario_transferir_auth_internal/);
  assert.match(migration, /RETURN public\.pos_inventario_transferir_auth_internal\(p_payload\)/);
  assert.match(transferSql, /INVENTORY_TRANSFER_IDEMPOTENCY_CONFLICT/);
});

test('only ADMIN reaches the internal inventory transfer writer', () => {
  const roleCheck = migration.indexOf("IF public.mi_rol() IS DISTINCT FROM 'ADMIN'");
  const delegate = migration.indexOf('RETURN public.pos_inventario_transferir_auth_internal(p_payload)');
  assert.ok(roleCheck >= 0 && roleCheck < delegate);
  assert.match(migration, /INVENTORY_TRANSFER_ADMIN_REQUIRED/);
  assert.match(migration, /REVOKE ALL ON FUNCTION public\.pos_inventario_transferir_auth_internal\(jsonb\)\s+FROM PUBLIC,anon,authenticated/);
  assert.match(migration, /GRANT EXECUTE ON FUNCTION public\.pos_inventario_transferir_auth\(jsonb\) TO authenticated/);
  assert.match(page, /esAdmin &&[^\n]*abrirTransferencia/);
});

test('Edge explains the ADMIN-only denial returned by the RPC', () => {
  assert.match(edge, /result\.includes\('INVENTORY_TRANSFER_ADMIN_REQUIRED'\)/);
  assert.match(edge, /Solo un administrador puede transferir inventario entre sucursales/);
});
