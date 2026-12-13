import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const source = readFileSync(resolve(process.cwd(), 'src/pages/Devoluciones.tsx'), 'utf8');

describe('bloqueos de escritura de devoluciones en Preview', () => {
  it('consulta las banderas del servidor y falla cerrado ante errores', () => {
    expect(source).toContain("api.get('/edge/health')");
    expect(source).toContain("data?.returnRegistrationEnabled === true");
    expect(source).toContain("data?.cashWritesEnabled === true");
    expect(source).toContain("data?.inventoryWritesEnabled === true");
    expect(source).toContain('catch(() => { setReturnRegistrationEnabled(false); setCashWritesEnabled(false); setInventoryWritesEnabled(false); })');
  });

  it('protege el envío y condiciona reembolsos y reingreso de stock a sus permisos', () => {
    const desde = source.indexOf('async function registrarDevolucion()');
    const hasta = source.indexOf('async function emitirNotaCredito(', desde);
    expect(desde).toBeGreaterThanOrEqual(0);
    expect(hasta).toBeGreaterThan(desde);
    expect(source.slice(desde, hasta)).toContain('!puedeRegistrarDevolucion');
    expect(source).toContain('(reembolso <= 0 || cashWritesEnabled)');
    expect(source).toContain('(!lineasElegidas.some((linea) => linea.reingresarStock) || inventoryWritesEnabled)');
  });

  it('deshabilita las entradas de escritura y conserva la consulta del historial', () => {
    expect(source).toContain("disabled={ES_SUPABASE_AUTH && !returnRegistrationEnabled}><RotateCcw size={16} /> Nueva devolución");
    expect(source).toContain('disabled={ES_SUPABASE_AUTH && !inventoryWritesEnabled} onChange=');
    expect(source).toContain('!puedeRegistrarDevolucion || totalDevolucion <= 0 || !lineasElegidas.length');
    expect(source).toContain('Las escrituras de devoluciones, caja o inventario están deshabilitadas en este Preview.');
    expect(source).toContain('Historial de devoluciones');
  });
});
