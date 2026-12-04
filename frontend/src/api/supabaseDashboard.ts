import axios from 'axios';
import { getAccessToken } from './client';

export type SupabaseDashboardAlert = {
  tipo: 'PRODUCTO'|'VARIANTE';
  productoId: number;
  varianteId: number|null;
  codigo: string;
  nombre: string;
  sucursalId: number;
  sucursalNombre: string;
  stock: number;
  stockMinimo: number;
};

export type SupabaseDashboard = {
  periodo: { fecha: string; inicioMes: string };
  ventas: { ventasHoy: number; operacionesHoy: number; ventasMes: number; operacionesMes: number; ventasMesAnterior: number; variacionMensual: number|null };
  productos: { registrados: number };
  inventario: { existencias: number; alertas: number; stockBajo: SupabaseDashboardAlert[] };
  sucursales: Array<{ id:number; nombre:string; ventasMes:number; operacionesMes:number; existencias:number; alertas:number }>;
  tendencias: { ventasDiarias:Array<{fecha:string;ventas:number}>; ventasMensuales:Array<{periodo:string;ventas:number}> };
};

type JsonObject = Record<string, unknown>;

function object(value: unknown, field: string): JsonObject {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('El resumen de Staging contiene una estructura inválida en ' + field + '.');
  }
  return value as JsonObject;
}

function array(value: unknown, field: string): unknown[] {
  if (!Array.isArray(value)) throw new Error('El resumen de Staging contiene una lista inválida en ' + field + '.');
  return value;
}

function numeric(value: unknown, field: string): number {
  const isNumericInput = typeof value === 'number' ||
    (typeof value === 'string' && value.trim().length > 0);
  const number = isNumericInput ? Number(value) : Number.NaN;
  if (!Number.isFinite(number)) {
    throw new Error('El resumen de Staging contiene un valor inválido en ' + field + '.');
  }
  return number;
}

function integer(value: unknown, field: string): number {
  const number = numeric(value, field);
  if (!Number.isSafeInteger(number)) {
    throw new Error('El resumen de Staging contiene un entero inválido en ' + field + '.');
  }
  return number;
}

function requiredText(value: unknown, field: string): string {
  if (typeof value !== 'string' || !value.trim()) {
    throw new Error('El resumen de Staging contiene un texto inválido en ' + field + '.');
  }
  return value.trim();
}

function optionalText(value: unknown, field: string): string {
  if (value == null) return '';
  if (typeof value !== 'string') {
    throw new Error('El resumen de Staging contiene un texto inválido en ' + field + '.');
  }
  return value.trim();
}

function dateValue(value: unknown, field: string): string {
  const date = requiredText(value, field);
  if (!/^\\d{4}-\\d{2}-\\d{2}$/.test(date)) {
    throw new Error('El resumen de Staging contiene una fecha inválida en ' + field + '.');
  }
  const parsed = new Date(date + 'T00:00:00.000Z');
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date) {
    throw new Error('El resumen de Staging contiene una fecha inválida en ' + field + '.');
  }
  return date;
}

function monthValue(value: unknown, field: string): string {
  const month = requiredText(value, field);
  if (!/^\\d{4}-(0[1-9]|1[0-2])$/.test(month)) {
    throw new Error('El resumen de Staging contiene un periodo inválido en ' + field + '.');
  }
  return month;
}

function parseAlert(value: unknown, index: number): SupabaseDashboardAlert {
  const row = object(value, 'inventario.stockBajo[' + index + ']');
  if (row.tipo !== 'PRODUCTO' && row.tipo !== 'VARIANTE') {
    throw new Error('El resumen de Staging contiene un tipo de alerta inválido.');
  }
  return {
    tipo: row.tipo,
    productoId: integer(row.productoId, 'stockBajo.productoId'),
    varianteId: row.varianteId == null ? null : integer(row.varianteId, 'stockBajo.varianteId'),
    codigo: optionalText(row.codigo, 'stockBajo.codigo'),
    nombre: requiredText(row.nombre, 'stockBajo.nombre'),
    sucursalId: integer(row.sucursalId, 'stockBajo.sucursalId'),
    sucursalNombre: requiredText(row.sucursalNombre, 'stockBajo.sucursalNombre'),
    stock: numeric(row.stock, 'stockBajo.stock'),
    stockMinimo: numeric(row.stockMinimo, 'stockBajo.stockMinimo'),
  };
}

export async function fetchSupabaseDashboard(): Promise<SupabaseDashboard> {
  const token = getAccessToken();
  if (!token || token.startsWith('demo-')) throw new Error('Inicia sesión con Supabase para consultar el dashboard.');
  const response = await axios.get('/api/edge/dashboard', {
    headers: { Authorization: 'Bearer ' + token },
    timeout: 20000,
  });

  const data = object(response.data, 'raíz');
  const periodo = object(data.periodo, 'periodo');
  const ventas = object(data.ventas, 'ventas');
  const productos = object(data.productos, 'productos');
  const inventario = object(data.inventario, 'inventario');
  const tendencias = object(data.tendencias, 'tendencias');

  return {
    periodo: {
      fecha: dateValue(periodo.fecha, 'periodo.fecha'),
      inicioMes: dateValue(periodo.inicioMes, 'periodo.inicioMes'),
    },
    ventas: {
      ventasHoy: numeric(ventas.ventasHoy, 'ventas.ventasHoy'),
      operacionesHoy: integer(ventas.operacionesHoy, 'ventas.operacionesHoy'),
      ventasMes: numeric(ventas.ventasMes, 'ventas.ventasMes'),
      operacionesMes: integer(ventas.operacionesMes, 'ventas.operacionesMes'),
      ventasMesAnterior: numeric(ventas.ventasMesAnterior, 'ventas.ventasMesAnterior'),
      variacionMensual: ventas.variacionMensual == null ? null : numeric(ventas.variacionMensual, 'ventas.variacionMensual'),
    },
    productos: { registrados: integer(productos.registrados, 'productos.registrados') },
    inventario: {
      existencias: numeric(inventario.existencias, 'inventario.existencias'),
      alertas: integer(inventario.alertas, 'inventario.alertas'),
      stockBajo: array(inventario.stockBajo, 'inventario.stockBajo').map(parseAlert),
    },
    sucursales: array(data.sucursales, 'sucursales').map((value, index) => {
      const row = object(value, 'sucursales[' + index + ']');
      return {
        id: integer(row.id, 'sucursales.id'),
        nombre: requiredText(row.nombre, 'sucursales.nombre'),
        ventasMes: numeric(row.ventasMes, 'sucursales.ventasMes'),
        operacionesMes: integer(row.operacionesMes, 'sucursales.operacionesMes'),
        existencias: numeric(row.existencias, 'sucursales.existencias'),
        alertas: integer(row.alertas, 'sucursales.alertas'),
      };
    }),
    tendencias: {
      ventasDiarias: array(tendencias.ventasDiarias, 'tendencias.ventasDiarias').map((value, index) => {
        const row = object(value, 'tendencias.ventasDiarias[' + index + ']');
        return {
          fecha: dateValue(row.fecha, 'tendencias.ventasDiarias.fecha'),
          ventas: numeric(row.ventas, 'tendencias.ventasDiarias.ventas'),
        };
      }),
      ventasMensuales: array(tendencias.ventasMensuales, 'tendencias.ventasMensuales').map((value, index) => {
        const row = object(value, 'tendencias.ventasMensuales[' + index + ']');
        return {
          periodo: monthValue(row.periodo, 'tendencias.ventasMensuales.periodo'),
          ventas: numeric(row.ventas, 'tendencias.ventasMensuales.ventas'),
        };
      }),
    },
  };
}
