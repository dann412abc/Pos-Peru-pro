import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const sql = readFileSync(new URL('./202612040001_dashboard_include_nota_venta.sql', import.meta.url), 'utf8');

test('Dashboard suma Notas de venta NV en los cuatro agregados de ventas', () => {
  const filters = sql.split("c.tipo IN ('01','03','07','08','NV')").length - 1;
  assert.equal(filters, 4, 'NV debe incluirse en total, sucursales y tendencias');
});

test('la corrección conserva seguridad invoker, empresa y sucursales autorizadas', () => {
  assert.ok(sql.includes('SECURITY INVOKER'));
  assert.ok(sql.includes('public.mi_rol()'));
  assert.ok(sql.includes('public.mi_empresa_id()'));
  assert.ok(sql.includes('public.mi_puede_ver_sucursal(s.id)'));
  assert.ok(sql.includes('GRANT EXECUTE'));
  assert.ok(sql.includes('TO authenticated'));
  assert.ok(sql.includes('REVOKE ALL'));
  assert.ok(sql.includes('FROM PUBLIC, anon'));
});

test('la corrección es una lectura agregada y no altera datos de negocio', () => {
  assert.doesNotMatch(sql, /(INSERT[ ]+INTO|UPDATE[ ]+[a-z_]+|DELETE[ ]+FROM|TRUNCATE|ALTER[ ]+TABLE|CREATE[ ]+TABLE)/i);
});
