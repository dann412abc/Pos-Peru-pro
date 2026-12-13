import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const migration = readFileSync(new URL('./202612050003_returns_replay_branch_scope.sql', import.meta.url), 'utf8');
const writer = readFileSync(new URL('./202611090012_returns_transactional_writer_auth.sql', import.meta.url), 'utf8');
const edge = readFileSync(new URL('../../frontend/functions/api/edge/[[path]].js', import.meta.url), 'utf8');

test('return replay scope guard is preview-only and preserves the existing FEFO RPC behind it', () => {
  assert.match(migration, /PREVIEW ONLY/);
  assert.match(migration, /to_regprocedure\('public\.pos_devolucion_registrar_auth\(integer,jsonb\)'\)/);
  assert.match(migration, /RENAME TO pos_devolucion_registrar_auth_internal/);
  assert.match(migration, /RETURN public\.pos_devolucion_registrar_auth_internal\(p_comprobante_id,p_payload\)/);
  assert.match(edge, /route === 'returns\/register'[\s\S]*?pos_devolucion_registrar_auth/);
});

test('same writer idempotency lock serializes branch authorization and replay lookup', () => {
  assert.match(writer, /'pos-return:'\|\|v_empresa\|\|':'\|\|v_usuario\|\|':'\|\|v_key/);
  const lock = migration.indexOf("'pos-return:'||v_empresa||':'||v_usuario||':'||v_key");
  const lookup = migration.indexOf('FROM public.devolucion_venta d');
  const authorize = migration.indexOf('IF FOUND AND public.mi_puede_ver_sucursal(v_sucursal) IS DISTINCT FROM true');
  const delegate = migration.indexOf('RETURN public.pos_devolucion_registrar_auth_internal(p_comprobante_id,p_payload)');
  assert.ok(lock >= 0 && lock < lookup);
  assert.ok(lookup < authorize && authorize < delegate);
  assert.match(migration, /FOR UPDATE/);
});

test('unauthorized return branches fail closed and the internal writer is not directly executable', () => {
  assert.match(migration, /public\.mi_rol\(\) IS DISTINCT FROM 'ADMIN'/);
  assert.match(migration, /RETURN_BRANCH_FORBIDDEN/);
  assert.match(migration, /REVOKE ALL ON FUNCTION public\.pos_devolucion_registrar_auth_internal\(integer,jsonb\)\s+FROM PUBLIC,anon,authenticated/);
  assert.match(migration, /GRANT EXECUTE ON FUNCTION public\.pos_devolucion_registrar_auth\(integer,jsonb\) TO authenticated/);
});
