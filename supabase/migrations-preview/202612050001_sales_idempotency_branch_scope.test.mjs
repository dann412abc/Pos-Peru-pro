import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const migration = readFileSync(new URL('./202612050001_sales_idempotency_branch_scope.sql', import.meta.url), 'utf8');
const edge = readFileSync(new URL('../../frontend/functions/api/edge/[[path]].js', import.meta.url), 'utf8');

test('sale replay wrapper is preview-only and requires the existing FEFO writer', () => {
  assert.match(migration, /PREVIEW ONLY/);
  assert.match(migration, /to_regprocedure\('public\.pos_registrar_venta_fefo_auth\(jsonb\)'\)/);
  assert.match(migration, /ALTER FUNCTION public\.pos_registrar_venta_fefo_auth\(jsonb\)[\s\S]*?RENAME TO pos_registrar_venta_fefo_auth_internal/);
});

test('replay scope check is serialized and branch authorization happens before delegation', () => {
  const lock = migration.indexOf("'pos:venta:'||v_empresa||':'||v_key");
  const lookup = migration.indexOf('FROM public.comprobante c');
  const authorization = migration.indexOf('IF FOUND AND public.mi_puede_ver_sucursal(v_sucursal) IS DISTINCT FROM true');
  const delegate = migration.indexOf('RETURN public.pos_registrar_venta_fefo_auth_internal(p_venta)');
  assert.ok(lock >= 0 && lock < lookup);
  assert.ok(lookup < authorization && authorization < delegate);
  assert.match(migration, /FOR UPDATE/);
});

test('private writer is not callable directly and Edge keeps the authorized RPC name', () => {
  assert.match(migration, /REVOKE ALL ON FUNCTION public\.pos_registrar_venta_fefo_auth_internal\(jsonb\)\s+FROM PUBLIC,anon,authenticated/);
  assert.match(migration, /GRANT EXECUTE ON FUNCTION public\.pos_registrar_venta_fefo_auth\(jsonb\) TO authenticated/);
  assert.match(edge, /route === 'sales\/register'[\s\S]*?pos_registrar_venta_fefo_auth/);
});
