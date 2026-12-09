import type { Cliente, LineaVenta, PagoLinea, TipoComprobante } from '../types';

export interface BorradorTicketVenta {
  id: string;
  numero: number;
  lineas: LineaVenta[];
  cliente: Cliente;
  tipoComprobante: TipoComprobante;
  pagos: PagoLinea[];
  fechaVencimiento: string;
  motivoDescuento: string;
}

export interface TableroTicketsVenta {
  ticketActivoId: string;
  numeroActual: number;
  siguienteNumero: number;
  tickets: BorradorTicketVenta[];
}

function storageKey(scope: string): string {
  return `micarrito:venta:tickets:${encodeURIComponent(scope)}`;
}

function esBorradorTicket(value: unknown): value is BorradorTicketVenta {
  if (!value || typeof value !== 'object') return false;
  const ticket = value as Partial<BorradorTicketVenta>;
  const metodos = new Set(['EFECTIVO', 'TARJETA', 'YAPE', 'PLIN', 'CREDITO']);
  const tipos = new Set(['01', '03', 'NV', '07', '08']);
  return typeof ticket.id === 'string' && ticket.id.length > 0 &&
    Number.isSafeInteger(ticket.numero) && Number(ticket.numero) > 0 &&
    Array.isArray(ticket.lineas) && ticket.lineas.every((linea) =>
      !!linea && typeof linea.codigo === 'string' && typeof linea.nombre === 'string' &&
      Number.isFinite(linea.cantidad) && linea.cantidad > 0 &&
      Number.isFinite(linea.precioUnitario) && linea.precioUnitario >= 0 &&
      Number.isFinite(linea.descuento) && linea.descuento >= 0) &&
    !!ticket.cliente && typeof ticket.cliente === 'object' &&
    typeof ticket.cliente.numero === 'string' && typeof ticket.cliente.nombre === 'string' &&
    tipos.has(String(ticket.tipoComprobante)) &&
    Array.isArray(ticket.pagos) && ticket.pagos.length > 0 && ticket.pagos.every((pago) =>
      !!pago && metodos.has(String(pago.metodo)) &&
      Number.isFinite(pago.monto) && pago.monto >= 0 &&
      (pago.montoRecibido == null || (Number.isFinite(pago.montoRecibido) && pago.montoRecibido >= 0))) &&
    typeof ticket.fechaVencimiento === 'string' && typeof ticket.motivoDescuento === 'string';
}

export function crearIdTicketVenta(): string {
  const uuid = globalThis.crypto?.randomUUID?.();
  return uuid ? `ticket-${uuid}` : `ticket-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

export function cargarTableroTicketsVenta(scope: string): TableroTicketsVenta | null {
  if (typeof localStorage === 'undefined') return null;
  const raw = localStorage.getItem(storageKey(scope));
  if (!raw) return null;

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error('No se pudieron leer los tickets guardados. El carrito actual se conserva.');
  }
  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Los tickets guardados tienen un formato inválido. El carrito actual se conserva.');
  }
  const board = parsed as Partial<TableroTicketsVenta>;
  if (typeof board.ticketActivoId !== 'string' ||
      !Number.isSafeInteger(board.numeroActual) || Number(board.numeroActual) <= 0 ||
      !Number.isSafeInteger(board.siguienteNumero) || Number(board.siguienteNumero) <= 0 ||
      !Array.isArray(board.tickets) || !board.tickets.every(esBorradorTicket) ||
      new Set(board.tickets.map((ticket) => ticket.id)).size !== board.tickets.length ||
      new Set(board.tickets.map((ticket) => ticket.numero)).size !== board.tickets.length ||
      !board.tickets.some((ticket) => ticket.id === board.ticketActivoId && ticket.numero === board.numeroActual) ||
      Number(board.siguienteNumero) <= Number(board.numeroActual)) {
    throw new Error('Los tickets guardados tienen un formato inválido. El carrito actual se conserva.');
  }
  return board as TableroTicketsVenta;
}

export function guardarTableroTicketsVenta(scope: string, board: TableroTicketsVenta): void {
  if (typeof localStorage === 'undefined') {
    throw new Error('El almacenamiento local no está disponible. No se cambió el ticket activo.');
  }
  localStorage.setItem(storageKey(scope), JSON.stringify(board));
}

export function cantidadUnidadesTicket(ticket: Pick<BorradorTicketVenta, 'lineas'>): number {
  return ticket.lineas.reduce((total, linea) => total + Number(linea.cantidad || 0), 0);
}
