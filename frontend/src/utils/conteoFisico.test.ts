import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { obtenerLineasConteoSinGuardar } from './conteoFisico';

const page = readFileSync(resolve(process.cwd(), 'src/pages/ConteoFisico.tsx'), 'utf8');

describe('conteos físicos sin guardar', () => {
  it('detecta valores editados, borrados y con precisión inválida', () => {
    const lineas = [
      { lineaId: 1, cantidadContada: 5 },
      { lineaId: 2, cantidadContada: 3 },
      { lineaId: 3, cantidadContada: null },
    ];
    expect(obtenerLineasConteoSinGuardar(lineas, { 1: '5', 2: '2', 3: '1.0001' })).toEqual([2, 3]);
    expect(obtenerLineasConteoSinGuardar(lineas, { 1: '', 2: '3', 3: '' })).toEqual([1]);
  });

  it('confirma antes de salir, actualizar o abrir otro conteo con cambios locales', () => {
    expect(page).toContain('function confirmarSalidaConCambiosSinGuardar()');
    expect(page).toContain('onClick={volver}');
    expect(page).toContain('onClick={actualizar}');
    expect(page).toMatch(/async function verConteo\(id:number\)\{if\(!confirmarSalidaConCambiosSinGuardar\(\)\)return;/);
  });

  it('permite cerrar solo con todos los conteos persistidos y sin cambios pendientes', () => {
    expect(page).toContain('if(lineasSinGuardar.length)');
    expect(page).toMatch(/disabled=\{cargando\|\|contadas!==lineas\.length\|\|lineasSinGuardar\.length>0\|\|\(ES_SUPABASE&&!inventoryWritesEnabled\)\}/);
  });
});
