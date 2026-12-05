import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const sql = fs.readFileSync(path.join(here, '202611090013_inventory_transfer_history_auth.sql'), 'utf8');

test('transfer history is preview-only and guarded by its schema prerequisites', () => {
  assert.match(sql, /PREVIEW ONLY/i);
  assert.match(sql, /INVENTORY_TRANSFER_HISTORY_PREREQUISITES_MISSING/);
  assert.match(sql, /INVENTORY_TRANSFER_HISTORY_COLUMNS_MISSING/);
});

test('transfer history derives identity and limits results to branches visible on both sides', () => {
  assert.match(sql, /auth\.uid\(\)/);
  assert.match(sql, /public\.mi_usuario_id\(\)/);
  assert.match(sql, /public\.mi_empresa_id\(\)/);
  assert.match(sql, /mi_puede_ver_sucursal\(transferencia\.sucursal_origen_id\)/);
  assert.match(sql, /mi_puede_ver_sucursal\(transferencia\.sucursal_destino_id\)/);
  assert.match(sql, /LIMIT 100/);
});

test('transfer history is read-only and executable only by authenticated users', () => {
  assert.match(sql, /SECURITY DEFINER[\s\S]*SET search_path=''/);
  assert.match(sql, /REVOKE ALL ON FUNCTION public\.pos_inventario_transferencias_listar_auth\(\) FROM PUBLIC,anon/);
  assert.match(sql, /GRANT EXECUTE ON FUNCTION public\.pos_inventario_transferencias_listar_auth\(\) TO authenticated/);
  assert.doesNotMatch(sql, /\b(?:INSERT\s+INTO|UPDATE\s+public\.|DELETE\s+FROM|TRUNCATE)\b/i);
});