import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const sales = readFileSync(resolve(here, 'sales-transaction-staging.integration.test.mjs'), 'utf8');
const purchases = readFileSync(resolve(here, 'purchase-receipt-staging.integration.test.mjs'), 'utf8');
const returns = readFileSync(resolve(here, 'returns-transaction-staging.integration.test.mjs'), 'utf8');
const e2e = readFileSync(resolve(here, 'pos-end-to-end-transaction-staging.integration.test.mjs'), 'utf8');
const stagingGuard = readFileSync(resolve(here, 'staging-project-guard.mjs'), 'utf8');

test('el recorrido completo tiene arneses transaccionales para compra, venta y devolución', () => {
  assert.match(purchases, /pos_compra_recibir_auth/);
  assert.match(sales, /pos_registrar_venta_fefo_auth/);
  assert.match(returns, /pos_devolucion_registrar_auth/);
  assert.match(sales, /purchasePrerequisite/);
  assert.match(sales, /pos_compra_recibir_auth/);
  assert.match(sales, /pos_comprobante_detalle_auth/);
});

test('compra y venta pueden ejecutarse en la misma transacción autenticada', () => {
  assert.match(sales, /beginAsAuthenticated\(client, fixture\.authUserId\)/);
  assert.match(sales, /await setAuthenticatedRole\(client\);[\s\S]*pos_compra_recibir_auth/);
  assert.match(sales, /await setPrivilegedAssertionRole\(client\);[\s\S]*const before = await readSnapshot/);
  assert.match(sales, /await client\.query\('ROLLBACK'\)/);
});

test('devolución valida restitución FEFO, reembolso, caja y replay idempotente', () => {
  for (const token of [
    'devolucion_venta_lote', 'inventario_lote', 'devolucion_venta_pago',
    'caja_movimiento', 'stockDelta', 'replay must not duplicate stock, lots, payments or cash'
  ]) assert.ok(returns.includes(token), `falta comprobación de devolución: ${token}`);
});

test('todos los arneses exigen opt-in y fixture antes de abrir conexión', () => {
  assert.match(purchases, /POS_PURCHASE_STAGING_CONFIRM === 'YES'/);
  assert.match(sales, /POS_SALES_STAGING_CONFIRM === 'YES'/);
  assert.match(returns, /POS_RETURNS_STAGING_CONFIRM === 'YES'/);
  for (const source of [purchases, sales, returns]) {
    assert.match(source, /Boolean\(fixturePath\)/);
    assert.match(source, /if \(enabled\)[\s\S]*require\('pg'\)/);
  }
});

test('todos los arneses transaccionales se fijan a Staging y bloquean el ref de producción', () => {
  for (const source of [purchases, sales, returns, e2e]) {
    assert.match(source, /assertStagingDatabaseTarget\(process\.env\)/);
    assert.match(source, /staging-project-guard\.mjs/);
  }
  assert.match(stagingGuard, /wcmlpsofikffcwijnuut/);
  assert.match(stagingGuard, /tmbhvgwopbfbfnokwfve/);
});

test('el flujo integral reutiliza caja abierta o crea una temporal con opt-in y la revierte', () => {
  assert.match(e2e, /POS_E2E_ALLOW_TEMP_CASH === 'YES'/);
  assert.match(e2e, /u\.supabase_auth_user_id=\$1[\s\S]*c\.estado='ABIERTA'/);
  assert.match(e2e, /if \(activeCash\.rowCount === 0\)[\s\S]*pos_caja_abrir_auth/);
  assert.match(e2e, /await client\.query\('ROLLBACK'\)/);
});

test('el flujo integral exige stock final y lote FEFO exactos en el fixture', () => {
  assert.match(e2e, /scenario\.expected\.finalStock is required/);
  assert.match(e2e, /scenario\.expected\.restoredLotCode is required/);
  assert.match(e2e, /after\.stock - expectedFinalStock/);
  assert.match(e2e, /row\.codigo_lote === s\.expected\.restoredLotCode/);
  assert.doesNotMatch(e2e, /if \(s\.expected\?\.(?:finalStock|restoredLotCode)/);
});

test('ningún flujo normal confirma datos y los fallos esperados usan savepoint', () => {
  for (const source of [purchases, sales, returns]) {
    assert.match(source, /SAVEPOINT before_expected_failure/);
    assert.match(source, /ROLLBACK TO SAVEPOINT before_expected_failure/);
    assert.match(source, /await client\.query\('ROLLBACK'\)/);
  }
  assert.doesNotMatch(returns, /await client\.query\('COMMIT'\)/);
});

test('la concurrencia con commit requiere autorización adicional y devoluciones no confirman', () => {
  assert.match(purchases, /POS_PURCHASE_ALLOW_COMMIT_TESTS === 'YES'/);
  assert.match(sales, /POS_SALES_ALLOW_COMMIT_TESTS === 'YES'/);
  assert.doesNotMatch(returns, /await client\.query\('COMMIT'\)/);
});

