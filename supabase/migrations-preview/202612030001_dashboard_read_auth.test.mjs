import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const sql = readFileSync(new URL('./202612030001_dashboard_read_auth.sql', import.meta.url), 'utf8');

test('dashboard RPC is read-only, invoker security, and callable only by authenticated users', () => {
  assert.match(sql, /CREATE OR REPLACE FUNCTION public\.pos_dashboard_gerencial_auth\(p_sucursal_id integer DEFAULT NULL\)/i);
  assert.match(sql, /SECURITY INVOKER/i);
  assert.match(sql, /auth\.uid\(\)/i);
  assert.match(sql, /mi_rol\(\)[\s\S]*'ADMIN'/i);
  assert.match(sql, /mi_empresa_id\(\)/i);
  assert.match(sql, /mi_puede_ver_sucursal\(s\.id\)/i);
  assert.match(sql, /GRANT EXECUTE[\s\S]*TO authenticated/i);
  assert.match(sql, /REVOKE ALL[\s\S]*FROM PUBLIC, anon/i);
  assert.doesNotMatch(sql, /\b(INSERT\s+INTO|UPDATE\s+\w|DELETE\s+FROM|TRUNCATE|ALTER\s+TABLE|CREATE\s+TABLE)\b/i);
});

test('dashboard only uses observed POS tables, Lima periods, valid document types and existing stock thresholds', () => {
  for (const name of ['public.comprobante','public.producto','public.producto_stock','public.producto_variante','public.producto_variante_stock','public.sucursal']) {
    assert.ok(sql.includes(name), 'missing observed table ' + name);
  }
  assert.match(sql, /c\.tipo IN \('01','03','07','08'\)/);
  assert.match(sql, /c\.estado <> 'ANULADA'/);
  assert.match(sql, /AT TIME ZONE 'America\/Lima'/);
  assert.match(sql, /ps\.stock <= ps\.stock_minimo/);
  assert.match(sql, /pvs\.stock <= pv\.stock_minimo/);
  assert.match(sql, /LIMIT 12/);
});
