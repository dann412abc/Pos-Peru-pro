import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const edge = readFileSync(new URL('../../../functions/api/edge/[[path]].js', import.meta.url), 'utf8');
const dashboard = readFileSync(new URL('../../../src/pages/Dashboard.tsx', import.meta.url), 'utf8');
const client = readFileSync(new URL('../../../src/api/supabaseDashboard.ts', import.meta.url), 'utf8');
const httpClient = readFileSync(new URL('../../../src/api/client.ts', import.meta.url), 'utf8');

test('Supabase dashboard uses the same-origin authenticated Edge route, not the VPS proxy', () => {
  assert.match(edge, /route === 'dashboard'/);
  assert.match(edge, /getBearer\(request\)/);
  assert.match(edge, /pos_dashboard_gerencial_auth/);
  assert.match(edge, /authorization: 'Bearer ' \+ token/);
  assert.match(client, /api\.get\('\/edge\/dashboard'/);
  assert.match(client, /getAccessToken\(\)/);
  assert.match(httpClient, /config\.headers\.Authorization = `Bearer \$\{token\}`/);
  assert.match(dashboard, /ES_SUPABASE_AUTH[\s\S]*fetchSupabaseDashboard/);
  assert.doesNotMatch(dashboard, /API no configurada/);
});

test('dashboard UI covers sales, periods, products, inventory alerts and authorized branches', () => {
  for (const label of ['Ventas de hoy','Ventas del mes','Productos activos','Existencias','Alertas de stock','últimos 7 días','últimos 6 meses','Inventario bajo mínimo','Sucursales autorizadas']) {
    assert.ok(dashboard.includes(label), 'missing dashboard view ' + label);
  }
  assert.match(client, /SupabaseDashboardAlert/);
  assert.match(client, /stockBajo/);
});
