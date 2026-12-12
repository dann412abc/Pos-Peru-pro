import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const source = readFileSync(resolve(process.cwd(), 'src/pages/VentaRapida.tsx'), 'utf8');
const envExample = readFileSync(resolve(process.cwd(), '.env.example'), 'utf8');

describe('tickets guardados y barrera de cobro Supabase', () => {
  it('guarda el borrador antes de cambiar el identificador activo y bloquea el cambio con cobro pendiente', () => {
    const inicioCambio = source.indexOf('function cambiarTicket(');
    const finCambio = source.indexOf('const totales =', inicioCambio);
    const cambio = source.slice(inicioCambio, finCambio);
    expect(cambio.indexOf('guardarTableroTicketsVenta(ticketScope')).toBeLessThan(cambio.indexOf('setTicketActivoId(nuevoId)'));
    expect(cambio).toMatch(/procesando \|\| cobroEnCurso\.current \|\| verificandoRecuperacion \|\| recuperacionPendiente/);
    expect(source).toMatch(/Ticket #\{ticket\.numero\} · \{cantidadUnidadesTicket\(ticket\)\} unid\./);
  });
  it('mantiene apagado el feature flag por defecto', () => {
    expect(envExample).toMatch(/VITE_SUPABASE_SALES_ENABLED=false/);
    expect(source).toMatch(/VITE_SUPABASE_SALES_ENABLED !== 'true'/);
  });

  it('protege contra doble clic y conserva carrito si RPC falla', () => {
    expect(source).toMatch(/if \(cobroEnCurso\.current\) return/);
    expect(source).toMatch(/cobroEnCurso\.current = false/);
    expect(source).toMatch(/await crearVentaSupabase\(payloadSupabase\)/);
    expect(source).toMatch(/VITE_SUPABASE_SALES_ENABLED !== 'true'/);
  });

  it('solo vacía carrito tras finalizar el flujo sin excepción', () => {
    const inicioCobro = source.indexOf('async function cobrar()');
    const cobro = source.slice(inicioCobro, source.indexOf('return (', inicioCobro));
    expect(cobro.indexOf('setLineas([])')).toBeGreaterThan(cobro.indexOf('setVentaTicket(venta)'));
    expect(cobro).toMatch(/setLineas\(\[\]\)/);
    expect(source).toMatch(/limpiarClaveVentaSupabase\(storageScope\)/);
  });

  it('detiene el handler antes de cualquier escritor cuando el feature flag está apagado', () => {
    const inicio = source.indexOf('async function cobrar()');
    const fin = source.indexOf('return (', inicio);
    const cobrar = source.slice(inicio, fin);
    const bloqueo = cobrar.indexOf("if (esSupabase && import.meta.env.VITE_SUPABASE_SALES_ENABLED !== 'true')");
    const rpcVenta = cobrar.indexOf('crearVentaSupabase(');
    const ventaHeredada = cobrar.indexOf('api.post(');
    expect(bloqueo).toBeGreaterThan(-1);
    expect(rpcVenta).toBeGreaterThan(bloqueo);
    expect(ventaHeredada).toBeGreaterThan(rpcVenta);
  });

});