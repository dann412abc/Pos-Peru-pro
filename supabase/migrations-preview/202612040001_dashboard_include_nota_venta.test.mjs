import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const sql = readFileSync(new URL('./202612040001_dashboard_include_nota_venta.sql', import.meta.url), 'utf8');

test('Dashboard suma Notas de venta NV en los cuatro agregados de ventas', () => {
  const filters = sql.match(/c\\.tipo IN \\('01','03','07','08','NV'\\)/g) || [];
  assert.equal(filters.length, 4, 'NV debe incluirse en total, sucursales y tendencias');
});

test('la corrección conserva seguridad invoker, empresa y sucursales autorizadas', () => {
  assert.match(sql, /SECURITY INVOKER/i);
  assert.match(sql, /public\\.mi_rol\\(\\)[\\s\\S]*'ADMIN'/i);
  assert.match(sql, /public\\.mi_empresa_id\\(\\)/i);
  assert.match(sql, /public\\.mi_puede_ver_sucursal\\(s\\.id\\)/i);
  assert.match(sql, /GRANT EXECUTE[\\s\\S]*TO authenticated/i);
  assert.match(sql, /REVOKE ALL[\\s\\S]*FROM PUBLIC, anon/i);
});

test('la corrección es una lectura agregada y no altera datos de negocio', () => {
  assert.doesNotMatch(sql, /\\b(INSERT\\s+INTO|UPDATE\\s+\\w|DELETE\\s+FROM|TRUNCATE|ALTER\\s+TABLE|CREATE\\s+TABLE)\\b/i);
});
