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
    expect(source).toContain('disabled={guardandoMovimiento || (ES_SUPABASE_AUTH && !cashWritesEnabled)}');
  });
});

describe('bloqueos de caja del Preview', () => {
  it('consulta la bandera del servidor y falla cerrado si no está disponible', () => {
    expect(source).toContain("api.get('/edge/health')");
    expect(source).toContain("data?.cashWritesEnabled === true");
    expect(source).toContain('catch(() => setCashWritesEnabled(false))');
    expect(source).toContain('Las escrituras de caja están deshabilitadas en este Preview.');
  });

  it.each([
    ['apertura', 'async function abrirCaja()', 'async function registrarMovimientoCaja()'],
    ['movimiento', 'async function registrarMovimientoCaja()', 'async function cerrarCaja()'],
    ['cierre', 'async function cerrarCaja()', 'const metodoIcono'],
  ])('protege el handler de %s antes de escribir', (_operacion, inicio, fin) => {
    const desde = source.indexOf(inicio);
    const hasta = source.indexOf(fin, desde + inicio.length);
    expect(desde).toBeGreaterThanOrEqual(0);
    expect(hasta).toBeGreaterThan(desde);
    const handler = source.slice(desde, hasta);
    expect(handler).toContain('ES_SUPABASE_AUTH && !cashWritesEnabled');
  });

  it('deshabilita los controles de apertura, movimiento y cierre cuando falta permiso', () => {
    expect(source).toContain('disabled={ES_SUPABASE_AUTH && !cashWritesEnabled}');
    expect(source).toContain('disabled={guardandoMovimiento || (ES_SUPABASE_AUTH && !cashWritesEnabled)}');
    expect(source).toContain("disabled={cargando || efectivoContado === '' || (ES_SUPABASE_AUTH && !cashWritesEnabled)}");
  });
});
