import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const source = readFileSync(resolve(process.cwd(), 'src/pages/CierreCaja.tsx'), 'utf8');

describe('movimientos manuales de caja', () => {
  it('bloquea envíos repetidos mientras el movimiento está en curso', () => {
    const inicio = source.indexOf('async function registrarMovimientoCaja()');
    const fin = source.indexOf('async function cerrarCaja()', inicio);
    const fn = source.slice(inicio, fin);
    expect(fn).toMatch(/if \(movimientoEnCurso\.current \|\| !caja\?\.id \|\| ES_MODO_DEMO\) return/);
    expect(fn.indexOf('movimientoEnCurso.current = true')).toBeLessThan(fn.indexOf('registerSupabaseCashMovement(payload)'));
    expect(fn).toMatch(/finally \{\s*movimientoEnCurso\.current = false;/);
  });

  it('distingue el registro confirmado de un fallo al actualizar el historial', () => {
    expect(source).toContain('El movimiento quedó registrado, pero no se pudo actualizar el historial.');
    expect(source).toMatch(/disabled=\{guardandoMovimiento\}/);
  });
});
