import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const sql = fs.readFileSync(path.join(here, '202612120001_cash_movements_history_order_fix.sql'), 'utf8');
const functionSql = sql.slice(
  sql.indexOf('CREATE OR REPLACE FUNCTION public.pos_caja_movimientos_listar_auth'),
  sql.indexOf('$fn$;', sql.indexOf('CREATE OR REPLACE FUNCTION public.pos_caja_movimientos_listar_auth')) + 5,
);

test('movement history sorts and limits rows before the outer JSON aggregate', () => {
  assert.match(functionSql, /FROM\s*\(\s*SELECT movement\.item,movement\.fecha,movement\.orden[\s\S]*?ORDER BY movement\.fecha DESC,movement\.orden DESC\s+LIMIT 100\s*\) limited;/);
  assert.match(functionSql, /jsonb_agg\(limited\.item ORDER BY limited\.fecha DESC,limited\.orden DESC\)/);
  assert.doesNotMatch(functionSql, /\) limited ORDER BY limited\.fecha/);
});

test('movement history preserves authorization and includes refund outflows exactly once', () => {
  assert.match(functionSql, /auth\.uid\(\)/);
  assert.match(functionSql, /c\.usuario_id=v_usuario/);
  assert.match(functionSql, /cm\.devolucion_venta_id IS NULL/);
  assert.match(functionSql, /FROM public\.devolucion_venta_pago dp/);
  assert.match(functionSql, /d\.estado='REGISTRADA'/);
  assert.match(functionSql, /GRANT EXECUTE ON FUNCTION public\.pos_caja_movimientos_listar_auth\(integer\) TO authenticated/);
});
