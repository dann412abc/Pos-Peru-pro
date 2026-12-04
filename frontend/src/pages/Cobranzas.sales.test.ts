import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const source = readFileSync(resolve(process.cwd(), 'src/pages/Cobranzas.tsx'), 'utf8');

describe('doble envío de cobranzas', () => {
  it('bloquea una segunda ejecución antes de crear o enviar la operación', () => {
    const inicio = source.indexOf('async function registrarCobro()');
    const fin = source.indexOf('if (ES_MODO_DEMO)', inicio);
    const registrar = source.slice(inicio, fin);
    expect(registrar).toMatch(/if \(cobroEnCurso\.current \|\| !cuenta\) return/);
    expect(registrar.indexOf('cobroEnCurso.current = true')).toBeLessThan(registrar.indexOf('nuevaClaveOperacion()'));
    expect(registrar.indexOf('cobroEnCurso.current = true')).toBeLessThan(registrar.indexOf('api.post('));
    expect(registrar).toMatch(/finally \{\s*cobroEnCurso\.current = false;/);
  });
});
