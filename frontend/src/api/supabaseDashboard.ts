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

function numeric(value: unknown, field: string): number {
  const number = Number(value);
  if (!Number.isFinite(number)) throw new Error('El resumen de Staging contiene un valor inválido en ' + field + '.');
  return number;
}

export async function fetchSupabaseDashboard(): Promise<SupabaseDashboard> {
  const token = getAccessToken();
  if (!token || token.startsWith('demo-')) throw new Error('Inicia sesión con Supabase para consultar el dashboard.');
  const response = await axios.get('/api/edge/dashboard', {
    headers: { Authorization: 'Bearer ' + token },
    timeout: 20000,
  });
  const data = response.data;
  if (!data || typeof data !== 'object' || Array.isArray(data) ||
      !data.ventas || !data.productos || !data.inventario || !data.periodo ||
      !Array.isArray(data.inventario.stockBajo) || !Array.isArray(data.sucursales) ||
      !data.tendencias || !Array.isArray(data.tendencias.ventasDiarias) ||
      !Array.isArray(data.tendencias.ventasMensuales)) {
    throw new Error('Supabase devolvió un dashboard incompleto.');
  }
  return {
    periodo: { fecha: String(data.periodo.fecha), inicioMes: String(data.periodo.inicioMes) },
    ventas: {
      ventasHoy: numeric(data.ventas.ventasHoy, 'ventasHoy'),
      operacionesHoy: numeric(data.ventas.operacionesHoy, 'operacionesHoy'),
      ventasMes: numeric(data.ventas.ventasMes, 'ventasMes'),
      operacionesMes: numeric(data.ventas.operacionesMes, 'operacionesMes'),
      ventasMesAnterior: numeric(data.ventas.ventasMesAnterior, 'ventasMesAnterior'),
      variacionMensual: data.ventas.variacionMensual == null ? null : numeric(data.ventas.variacionMensual, 'variacionMensual'),
    },
    productos: { registrados: numeric(data.productos.registrados, 'productos.registrados') },
    inventario: {
      existencias: numeric(data.inventario.existencias, 'inventario.existencias'),
      alertas: numeric(data.inventario.alertas, 'inventario.alertas'),
      stockBajo: data.inventario.stockBajo.map((row: any) => ({
        tipo: row.tipo === 'VARIANTE' ? 'VARIANTE' : 'PRODUCTO',
        productoId: numeric(row.productoId, 'stockBajo.productoId'),
        varianteId: row.varianteId == null ? null : numeric(row.varianteId, 'stockBajo.varianteId'),
        codigo: String(row.codigo || ''),
        nombre: String(row.nombre || ''),
        sucursalId: numeric(row.sucursalId, 'stockBajo.sucursalId'),
        sucursalNombre: String(row.sucursalNombre || ''),
        stock: numeric(row.stock, 'stockBajo.stock'),
        stockMinimo: numeric(row.stockMinimo, 'stockBajo.stockMinimo'),
      })),
    },
    sucursales: data.sucursales.map((row: any) => ({
      id: numeric(row.id, 'sucursales.id'), nombre: String(row.nombre || ''),
      ventasMes: numeric(row.ventasMes, 'sucursales.ventasMes'),
      operacionesMes: numeric(row.operacionesMes, 'sucursales.operacionesMes'),
      existencias: numeric(row.existencias, 'sucursales.existencias'),
      alertas: numeric(row.alertas, 'sucursales.alertas'),
    })),
    tendencias: {
      ventasDiarias: data.tendencias.ventasDiarias.map((row: any) => ({ fecha: String(row.fecha), ventas: numeric(row.ventas, 'tendencias.ventasDiarias') })),
      ventasMensuales: data.tendencias.ventasMensuales.map((row: any) => ({ periodo: String(row.periodo), ventas: numeric(row.ventas, 'tendencias.ventasMensuales') })),
    },
  };
}
