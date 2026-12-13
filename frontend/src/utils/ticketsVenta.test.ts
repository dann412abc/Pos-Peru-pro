import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  cantidadUnidadesTicket,
  cargarTableroTicketsVenta,
  guardarTableroTicketsVenta,
  type TableroTicketsVenta,
} from './ticketsVenta';

describe('borradores de tickets de venta', () => {
  const storage = new Map<string, string>();
  const local = {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => { storage.set(key, value); },
    removeItem: (key: string) => { storage.delete(key); },
    clear: () => storage.clear(),
    key: (index: number) => [...storage.keys()][index] ?? null,
    get length() { return storage.size; },
  };

  beforeEach(() => {
    storage.clear();
    vi.stubGlobal('localStorage', local);
  });

  it('restaura la cantidad múltiple y los datos del ticket activo', () => {
    const board: TableroTicketsVenta = {
      ticketActivoId: 'ticket-a',
      numeroActual: 4,
      siguienteNumero: 5,
      tickets: [{
        id: 'ticket-a',
        numero: 4,
        lineas: [{ productoId: 7, codigo: 'P007', nombre: 'Gaseosa', cantidad: 3, precioUnitario: 4.5, tipoIgv: '10', descuento: 0 }],
        cliente: { tipoDoc: 'DNI', numero: '00000000', nombre: 'CONSUMIDOR FINAL' },
        tipoComprobante: '03',
        pagos: [{ metodo: 'EFECTIVO', monto: 13.5, montoRecibido: 15, vuelto: 1.5 }],
        fechaVencimiento: '2026-12-30',
        motivoDescuento: '',
      }],
    };

    guardarTableroTicketsVenta('cajero:2', board);
    const restored = cargarTableroTicketsVenta('cajero:2');

    expect(restored).toEqual(board);
    expect(cantidadUnidadesTicket(restored!.tickets[0])).toBe(3);
  });

  it('mantiene los tickets separados por usuario y sucursal', () => {
    guardarTableroTicketsVenta('cajero-a:2', {
      ticketActivoId: 'ticket-a', numeroActual: 1, siguienteNumero: 2, tickets: [],
    });

    expect(cargarTableroTicketsVenta('cajero-b:2')).toBeNull();
    expect(cargarTableroTicketsVenta('cajero-a:3')).toBeNull();
  });

  it('rechaza un tablero sin su ticket activo en vez de reiniciar y reemplazarlo', () => {
    guardarTableroTicketsVenta('cajero:2', { ticketActivoId: 'faltante', numeroActual: 2, siguienteNumero: 3, tickets: [] });
    expect(() => cargarTableroTicketsVenta('cajero:2')).toThrow(/formato inválido/i);
  });

  it('no descarta silenciosamente un tablero dañado', () => {
    storage.set('micarrito:venta:tickets:cajero%3A2', '{mal');
    expect(() => cargarTableroTicketsVenta('cajero:2')).toThrow(/carrito actual se conserva/i);
  });
});
