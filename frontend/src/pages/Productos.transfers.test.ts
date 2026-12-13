import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const source = readFileSync(resolve(process.cwd(), 'src/pages/Productos.tsx'), 'utf8');
const mermasSource = readFileSync(resolve(process.cwd(), 'src/pages/Mermas.tsx'), 'utf8');
const conteoSource = readFileSync(resolve(process.cwd(), 'src/pages/ConteoFisico.tsx'), 'utf8');

function bloqueEntre(inicio: string, fin: string): string {
  const desde = source.indexOf(inicio);
  const hasta = source.indexOf(fin, desde + inicio.length);
  expect(desde, `No se encontró ${inicio}`).toBeGreaterThanOrEqual(0);
  expect(hasta, `No se encontró el final de ${inicio}`).toBeGreaterThan(desde);
  return source.slice(desde, hasta);
}

describe('transferencias de inventario: reintentos seguros', () => {
  it.each([
    ['producto', 'async function guardarTransferencia()', 'function abrirTransferenciaVariante('],
    ['presentación', 'async function guardarTransferenciaVariante()', 'async function abrirVariantes('],
  ])('%s impide envíos concurrentes y libera el bloqueo en finally', (_tipo, inicio, fin) => {
    const handler = bloqueEntre(inicio, fin);
    expect(handler).toMatch(/if \(transferenciaEnCurso\.current \|\|/);
    expect(handler.indexOf('transferenciaEnCurso.current = true')).toBeLessThan(handler.indexOf('transferirInventarioSupabase('));
    expect(handler.indexOf('transferenciaEnCurso.current = true')).toBeLessThan(handler.indexOf('api.post('));
    expect(handler).toMatch(/finally \{\s*transferenciaEnCurso\.current = false;/);
  });

  it('conserva las claves idempotentes al editar campos del formulario', () => {
    expect(source).not.toMatch(/onChange=\{[^}]*setClave(?:Variante)?Transferencia/);
    expect(source).toMatch(/contexto !== contextoClaveTransferencia \|\| !claveTransferencia/);
    expect(source).toMatch(/contexto !== contextoClaveVarianteTransferencia \|\| !claveVarianteTransferencia/);
  });

  it('distingue una transferencia registrada de un fallo al actualizar la vista', () => {
    expect(source).toMatch(/transferenciaRegistrada\s*=\s*true/);
    expect(source).toMatch(/transferenciaRegistrada\s*\?\s*'La transferencia quedó registrada/);
  });

  it('mantiene el formulario en el mismo contexto al reabrir un intento', () => {
    const abrirProducto = bloqueEntre('function abrirTransferencia(p: Producto)', 'async function guardarTransferencia()');
    const abrirVariante = bloqueEntre('function abrirTransferenciaVariante(v: Variante)', 'async function guardarTransferenciaVariante()');
    expect(abrirProducto).toMatch(/if \(contexto !== contextoClaveTransferencia \|\| !claveTransferencia\) \{[\s\S]*setCantidadTransferencia\(''\);[\s\S]*\}\s*setProductoTransferencia\(p\);/);
    expect(abrirVariante).toMatch(/if \(contexto !== contextoClaveVarianteTransferencia \|\| !claveVarianteTransferencia\) \{[\s\S]*setCantidadVarianteTransferencia\(''\);[\s\S]*\}\s*setVarianteTransferencia\(v\);/);
  });
});

describe('catálogo de productos en modo solo lectura cuando inventario está bloqueado', () => {
  it('detiene todas las escrituras de productos y variantes antes de llamar sus mutadores', () => {
    for (const [inicio, fin, escritor] of [
      ['async function guardar()', 'function abrirAjuste(', 'mutateSupabaseCatalog('],
      ['async function guardarVariante()', 'async function cambiarEstadoVariante(', 'mutateSupabaseVariant('],
      ['async function cambiarEstadoVariante(', 'function abrirAjusteVariante(', 'mutateSupabaseVariant('],
      ['async function eliminar(', 'return (', 'mutateSupabaseCatalog('],
    ]) {
      const handler = bloqueEntre(inicio, fin);
      const bloqueo = handler.indexOf("if (import.meta.env.VITE_AUTH_PROVIDER === 'supabase' && !inventoryWritesEnabled)");
      expect(bloqueo).toBeGreaterThanOrEqual(0);
      expect(handler.indexOf(escritor)).toBeGreaterThan(bloqueo);
    }
  });

  it('desactiva los controles de alta, edición, baja y guardado del catálogo', () => {
    expect(source).toContain('onClick={abrirNuevo} disabled={import.meta.env.VITE_AUTH_PROVIDER');
    expect(source).toContain('onClick={() => abrirEditar(p)} disabled={import.meta.env.VITE_AUTH_PROVIDER');
    expect(source).toContain('onClick={() => eliminar(p)} disabled={import.meta.env.VITE_AUTH_PROVIDER');
    expect(source).toContain('onClick={nuevaVariante} disabled={import.meta.env.VITE_AUTH_PROVIDER');
    expect(source).toContain('onClick={() => editarVariante(v)} disabled={import.meta.env.VITE_AUTH_PROVIDER');
    expect(source).toContain('onClick={() => cambiarEstadoVariante(v)} disabled={import.meta.env.VITE_AUTH_PROVIDER');
    expect(source).toContain('onClick={guardarVariante} disabled={import.meta.env.VITE_AUTH_PROVIDER');
    expect(source).toContain('onClick={guardar} disabled={import.meta.env.VITE_AUTH_PROVIDER');
    expect(source).toContain('el catálogo es de solo lectura');
  });
});

describe('bloqueo de mermas y conteo físico en Preview', () => {
  it('Mermas exige permiso del servidor y detiene el registro antes del escritor', () => {
    expect(mermasSource).toContain("api.get('/edge/health').catch(()=>null)");
    expect(mermasSource).toContain('healthData?.inventoryWritesEnabled===true');
    const inicio = mermasSource.indexOf('async function registrar(');
    const fin = mermasSource.indexOf('function exportar()', inicio);
    const handler = mermasSource.slice(inicio, fin);
    const bloqueo = handler.indexOf("import.meta.env.VITE_AUTH_PROVIDER === 'supabase'&&!inventoryWritesEnabled");
    expect(bloqueo).toBeGreaterThanOrEqual(0);
    expect(handler.indexOf('registrarMermaSupabase(')).toBeGreaterThan(bloqueo);
    expect(handler.indexOf("api.post('/inventario/mermas'")).toBeGreaterThan(bloqueo);
    expect(mermasSource).toContain("!lote||(import.meta.env.VITE_AUTH_PROVIDER === 'supabase'&&!inventoryWritesEnabled)");
  });

  it('Conteo físico bloquea abrir, guardar y cerrar si no puede verificar el permiso', () => {
    expect(conteoSource).toContain("api.get('/edge/health').catch(()=>null)");
    expect(conteoSource).toContain('data?.inventoryWritesEnabled===true');
    for (const [inicio, fin, escritor] of [
      ['async function abrir()', 'async function guardar(', 'abrirConteoFisicoSupabase('],
      ['async function guardar(linea:Linea)', 'async function cerrar()', 'contarLineaFisicaSupabase('],
      ['async function cerrar()', 'function exportar()', 'cerrarConteoFisicoSupabase('],
    ]) {
      const desde = conteoSource.indexOf(inicio);
      const hasta = conteoSource.indexOf(fin, desde + inicio.length);
      expect(desde).toBeGreaterThanOrEqual(0);
      expect(hasta).toBeGreaterThan(desde);
      const handler = conteoSource.slice(desde, hasta);
      expect(handler).toContain('ES_SUPABASE&&!inventoryWritesEnabled');
      expect(handler.indexOf(escritor)).toBeGreaterThan(handler.indexOf('ES_SUPABASE&&!inventoryWritesEnabled'));
    }
    expect(conteoSource).toContain('(ES_SUPABASE&&!inventoryWritesEnabled)');
    expect(conteoSource).toContain('no se abrirán ni guardarán conteos');
  });
});

describe('bloqueo de ajustes y transferencias de inventario en Preview', () => {
  it('espera la confirmación del estado de salud y protege los cuatro escritores', () => {
    expect(source).toContain("api.get('/edge/health')");
    expect(source).toContain('data?.inventoryWritesEnabled === true');
    for (const [inicio, fin] of [
      ['async function guardarAjuste()', 'function nuevaClaveTransferencia()'],
      ['async function guardarTransferencia()', 'function abrirTransferenciaVariante('],
      ['async function guardarTransferenciaVariante()', 'async function abrirVariantes('],
      ['async function guardarAjusteVariante()', 'async function eliminar('],
    ]) {
      expect(bloqueEntre(inicio, fin)).toContain("if (import.meta.env.VITE_AUTH_PROVIDER === 'supabase' && !inventoryWritesEnabled)");
    }
    expect(source).toContain('abrirAjuste(p)} disabled={import.meta.env.VITE_AUTH_PROVIDER');
    expect(source).toContain('abrirTransferencia(p)} disabled={import.meta.env.VITE_AUTH_PROVIDER');
    expect(source).toContain('abrirTransferenciaVariante(v)} disabled={import.meta.env.VITE_AUTH_PROVIDER');
    expect(source).toContain('abrirAjusteVariante(v)} disabled={import.meta.env.VITE_AUTH_PROVIDER');
    expect(source).toContain('Las escrituras de inventario están deshabilitadas en este Preview.');
  });
});
