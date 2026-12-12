import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const source = readFileSync(resolve(process.cwd(), 'src/pages/Compras.tsx'), 'utf8');

function bloqueEntre(inicio: string, fin: string): string {
  const desde = source.indexOf(inicio);
  const hasta = source.indexOf(fin, desde + inicio.length);
  expect(desde, `No se encontró ${inicio}`).toBeGreaterThanOrEqual(0);
  expect(hasta, `No se encontró el final de ${inicio}`).toBeGreaterThan(desde);
  return source.slice(desde, hasta);
}

describe('bloqueos de escritura del módulo de compras en Preview', () => {
  it('consulta el estado del servidor y falla cerrado ante errores', () => {
    expect(source).toContain("api.get('/edge/health')");
    expect(source).toContain("data?.inventoryWritesEnabled === true");
    expect(source).toContain("data?.cashWritesEnabled === true");
    expect(source).toContain('catch(() => { setInventoryWritesEnabled(false); setCashWritesEnabled(false); })');
    expect(source).toContain('const purchaseReceiptEnabled = inventoryWritesEnabled && cashWritesEnabled;');
  });

  it.each([
    ['registro de compra recibida', 'async function guardarCompra()', 'async function devolverAlProveedor(linea:any)'],
    ['recepción de orden', 'async function recepcionarOrden(id:number)', 'async function guardarCompra()'],
    ['devolución a proveedor', 'async function devolverAlProveedor(linea:any)', 'async function registrarPago()'],
    ['anulación de compra', 'async function anularCompra(compra: any)', 'if (usuario?.rol'],
  ])('%s verifica las banderas antes de escribir', (_nombre, inicio, fin) => {
    const handler = bloqueEntre(inicio, fin);
    expect(handler).toContain("import.meta.env.VITE_AUTH_PROVIDER === 'supabase'");
    expect(handler).toContain('!purchaseReceiptEnabled');
  });

  it('separa el permiso de pagos y deshabilita los controles de escritura', () => {
    const pago = bloqueEntre('async function registrarPago()', 'async function anularCompra(compra: any)');
    expect(pago).toContain('!cashWritesEnabled');
    expect(source).toContain("disabled={import.meta.env.VITE_AUTH_PROVIDER === 'supabase' && !cashWritesEnabled}");
    expect(source).toContain('Guardar y recibir compra');
    expect(source).toContain('disabled={guardandoCompra || (import.meta.env.VITE_AUTH_PROVIDER');
    expect(source).toContain('!purchaseReceiptEnabled}>Anular compra');
    expect(source).toContain('Las escrituras de compras, caja o inventario están deshabilitadas en este Preview.');
    expect(source).toContain('>Nueva compra</button>}');
    expect(source).toContain('disabled={import.meta.env.VITE_AUTH_PROVIDER === \'supabase\' && !purchaseReceiptEnabled}><Plus size={16} /> Nueva compra');
  });
});
