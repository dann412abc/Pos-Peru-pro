import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const source = readFileSync(resolve(process.cwd(), 'src/pages/VentaRapida.tsx'), 'utf8');

describe('verificador de precios', () => {
  it('consulta producto sin tocar el carrito y agrega solo por acción explícita', () => {
    const inicio = source.indexOf('function buscarProductoVerificado(');
    const fin = source.indexOf('async function agregarProducto(', inicio);
    const consulta = source.slice(inicio, fin);
    expect(consulta).not.toMatch(/setLineas|agregarLineaBase|agregarProducto/);
    expect(source).toContain('void agregarProducto(productoVerificador)');
    expect(source).toContain('Consulta el precio y stock sin modificar el ticket.');
  });
});
