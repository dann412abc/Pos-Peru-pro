import { beforeEach, describe, expect, it, vi } from 'vitest';

const { get, session } = vi.hoisted(() => ({
  get: vi.fn(),
  session: { token: 'valid-supabase-jwt' as string | null },
}));
vi.mock('axios', () => ({ default: { get } }));
vi.mock('./client', () => ({ getAccessToken: () => session.token }));

import { fetchSupabaseDashboard } from './supabaseDashboard';

const validDashboard = () => ({
  periodo: { fecha: '2026-12-04', inicioMes: '2026-12-01' },
  ventas: {
    ventasHoy: '150.50', operacionesHoy: 3,
    ventasMes: 1200.25, operacionesMes: '18',
    ventasMesAnterior: 900, variacionMensual: '33.36',
  },
  productos: { registrados: 47 },
  inventario: {
    existencias: '328.500', alertas: 1,
    stockBajo: [{
      tipo: 'VARIANTE', productoId: 7, varianteId: '19', codigo: 'BEB-500',
      nombre: 'Bebida 500 ml', sucursalId: 12, sucursalNombre: 'Sucursal QA Principal',
      stock: '2', stockMinimo: 5,
    }],
  },
  sucursales: [{
    id: 12, nombre: 'Sucursal QA Principal', ventasMes: '1200.25',
    operacionesMes: 18, existencias: 328.5, alertas: 1,
  }],
  tendencias: {
    ventasDiarias: [{ fecha: '2026-12-04', ventas: '150.50' }],
    ventasMensuales: [{ periodo: '2026-12', ventas: 1200.25 }],
  },
});

describe('adaptador de Dashboard Supabase', () => {
  beforeEach(() => {
    get.mockReset();
    session.token = 'valid-supabase-jwt';
  });

  it('consulta la ruta Edge autenticada y normaliza métricas válidas', async () => {
    get.mockResolvedValue({ data: validDashboard() });
    const dashboard = await fetchSupabaseDashboard();

    expect(get).toHaveBeenCalledWith('/api/edge/dashboard', {
      headers: { Authorization: 'Bearer valid-supabase-jwt' },
      timeout: 20000,
    });
    expect(dashboard.ventas.ventasHoy).toBe(150.5);
    expect(dashboard.ventas.operacionesMes).toBe(18);
    expect(dashboard.inventario.stockBajo[0]).toMatchObject({
      tipo: 'VARIANTE', productoId: 7, varianteId: 19, sucursalId: 12, stock: 2,
    });
    expect(dashboard.sucursales[0].nombre).toBe('Sucursal QA Principal');
  });

  it('rechaza llamadas sin sesión o con token demo', async () => {
    session.token = null;
    await expect(fetchSupabaseDashboard()).rejects.toThrow(/Inicia sesión con Supabase/);
    session.token = 'demo-session';
    await expect(fetchSupabaseDashboard()).rejects.toThrow(/Inicia sesión con Supabase/);
    expect(get).not.toHaveBeenCalled();
  });

  it('no convierte null, booleanos ni cadenas vacías en ceros', async () => {
    const nullMetric = validDashboard();
    nullMetric.ventas.ventasHoy = null as unknown as string;
    get.mockResolvedValueOnce({ data: nullMetric });
    await expect(fetchSupabaseDashboard()).rejects.toThrow(/ventas\.ventasHoy/);

    const booleanMetric = validDashboard();
    booleanMetric.productos.registrados = true as unknown as number;
    get.mockResolvedValueOnce({ data: booleanMetric });
    await expect(fetchSupabaseDashboard()).rejects.toThrow(/productos\.registrados/);

    const emptyMetric = validDashboard();
    emptyMetric.inventario.existencias = '   ';
    get.mockResolvedValueOnce({ data: emptyMetric });
    await expect(fetchSupabaseDashboard()).rejects.toThrow(/inventario\.existencias/);
  });

  it('rechaza fechas, periodos y tipos de alerta con formato inválido', async () => {
    const invalidDate = validDashboard();
    invalidDate.periodo.fecha = '2026-02-30';
    get.mockResolvedValueOnce({ data: invalidDate });
    await expect(fetchSupabaseDashboard()).rejects.toThrow(/periodo.fecha/);

    const invalidMonth = validDashboard();
    invalidMonth.tendencias.ventasMensuales[0].periodo = '2026-13';
    get.mockResolvedValueOnce({ data: invalidMonth });
    await expect(fetchSupabaseDashboard()).rejects.toThrow(/ventasMensuales.periodo/);

    const invalidAlert = validDashboard();
    invalidAlert.inventario.stockBajo[0].tipo = 'OTRO';
    get.mockResolvedValueOnce({ data: invalidAlert });
    await expect(fetchSupabaseDashboard()).rejects.toThrow(/tipo de alerta inválido/);
  });

  it('rechaza respuestas incompletas, arreglos en lugar de objetos y listas inválidas', async () => {
    get.mockResolvedValueOnce({ data: [] });
    await expect(fetchSupabaseDashboard()).rejects.toThrow(/estructura inválida/);

    const missingTrends = validDashboard();
    delete (missingTrends as Partial<typeof missingTrends>).tendencias;
    get.mockResolvedValueOnce({ data: missingTrends });
    await expect(fetchSupabaseDashboard()).rejects.toThrow(/tendencias/);
  });
});
