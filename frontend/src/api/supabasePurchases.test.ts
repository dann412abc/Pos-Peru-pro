import { beforeEach, describe, expect, it, vi } from 'vitest';

const { get, post, fetchCatalog, mapProducts, mapVariants } = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
  fetchCatalog: vi.fn(),
  mapProducts: vi.fn(),
  mapVariants: vi.fn(),
}));
vi.mock('./client', () => ({ api: { get, post }, getAccessToken: () => 'valid-supabase-jwt' }));
vi.mock('./supabaseCatalog', () => ({
  fetchCurrentSupabaseCatalog: fetchCatalog,
  mapSupabaseProductRows: mapProducts,
  mapSupabasePurchaseVariants: mapVariants,
}));

import {
  anularCompraSupabase,
  cambiarEstadoOrdenCompraSupabase,
  crearOrdenCompraSupabase,
  fetchSupabaseInventoryExpiries,
  fetchSupabasePurchaseDetail,
  fetchSupabasePurchaseProducts,
  fetchSupabasePurchaseReplenishment,
  fetchSupabasePurchaseVariants,
  fetchSupabasePurchases,
  fetchSupabaseSupplierAnalytics,
  listarCajasAbiertasComprasSupabase,
  listarOrdenesCompraSupabase,
  obtenerOrdenCompraSupabase,
  prevalidarDevolucionProveedorSupabase,
  recepcionarOrdenCompraSupabase,
  recibirCompraSupabase,
  registrarDevolucionProveedorSupabase,
  registrarPagoCompraSupabase,
} from './supabasePurchases';

describe('adaptador de compras usa el cliente autenticado compartido', () => {
  beforeEach(() => {
    get.mockReset();
    post.mockReset();
    fetchCatalog.mockReset();
    mapProducts.mockReset();
    mapVariants.mockReset();
  });

  it('consulta cajas, análisis, historial y detalle por api', async () => {
    get.mockResolvedValueOnce({ data: { cajas: [{ id: '4', saldoInicial: '12' }] } });
    get.mockResolvedValueOnce({ data: { proveedores: [], preciosRecientes: [], comparacionCostos: [] } });
    get.mockResolvedValueOnce({ data: { compras: [] } });
    get.mockResolvedValueOnce({ data: { detalle: { id: 7 } } });
    await expect(listarCajasAbiertasComprasSupabase(2)).resolves.toMatchObject([{ id: 4, saldoInicial: 12 }]);
    await expect(fetchSupabaseSupplierAnalytics(2)).resolves.toMatchObject({ proveedores: [] });
    await expect(fetchSupabasePurchases(2)).resolves.toEqual([]);
    await expect(fetchSupabasePurchaseDetail(2, 7)).resolves.toEqual({ id: 7 });
    expect(get.mock.calls.map(([url]) => url)).toEqual([
      '/edge/purchases/cash-registers', '/edge/purchases/supplier-analytics',
      '/edge/purchases', '/edge/purchases',
    ]);
    expect(get).toHaveBeenCalledWith('/edge/purchases/cash-registers', expect.objectContaining({
      headers: { Authorization: 'Bearer valid-supabase-jwt' },
      params: { sucursalId: 2 },
    }));
  });

  it('canaliza recepción, pago, prevalidación, devolución y anulación por api', async () => {
    post.mockResolvedValue({ data: { estado: 'ANULADA', devolucionId: 8, valida: true } });
    await recibirCompraSupabase({ lineas: [{}], idempotencyKey: 'receive-test-0001' } as any);
    await registrarPagoCompraSupabase({ compraId: 1, monto: 2, metodoPago: 'EFECTIVO', idempotencyKey: 'payment-test-0001' });
    await prevalidarDevolucionProveedorSupabase({ compraId: 1, lineas: [{ compraLineaId: 2, loteId: 3, cantidad: 1 }] });
    await registrarDevolucionProveedorSupabase({ compraId: 1, motivo: 'Producto defectuoso', idempotencyKey: 'return-test-0001', lineas: [{ compraLineaId: 2, loteId: 3, cantidad: 1 }] });
    await anularCompraSupabase({ compraId: 1, motivo: 'Registro duplicado' });
    expect(post.mock.calls.map(([url]) => url)).toEqual([
      '/edge/purchases/receive', '/edge/purchases/payment', '/edge/purchases/return-preview',
      '/edge/purchases/return', '/edge/purchases/cancel',
    ]);
    expect(post.mock.calls[0][2]).toMatchObject({ headers: { Authorization: 'Bearer valid-supabase-jwt' } });
  });

  it('consulta órdenes y reposición; canaliza crear, cambiar estado y recibir órdenes', async () => {
    get.mockResolvedValueOnce({ data: { ordenes: [] } });
    get.mockResolvedValueOnce({ data: { orden: { id: 9 } } });
    get.mockResolvedValueOnce({ data: { sugerencias: [] } });
    get.mockResolvedValueOnce({ data: { lotes: [] } });
    await expect(listarOrdenesCompraSupabase(2)).resolves.toEqual([]);
    await expect(obtenerOrdenCompraSupabase(9)).resolves.toEqual({ id: 9 });
    await expect(fetchSupabasePurchaseReplenishment(2)).resolves.toEqual([]);
    await expect(fetchSupabaseInventoryExpiries(2, 30)).resolves.toEqual([]);

    post.mockResolvedValueOnce({ data: { orden: { id: 10 } } });
    post.mockResolvedValueOnce({ data: { orden: { id: 10 } } });
    post.mockResolvedValueOnce({ data: { compraId: 11 } });
    await crearOrdenCompraSupabase({ sucursalId: 2, proveedorId: 3, lineas: [{}] });
    await cambiarEstadoOrdenCompraSupabase(10, 'send');
    await recepcionarOrdenCompraSupabase({ ordenId: 10, idempotencyKey: 'order-test-0001', lineas: [{}] });
    expect(get.mock.calls.map(([url]) => url)).toEqual([
      '/edge/purchases/orders', '/edge/purchases/orders',
      '/edge/purchases/replenishment', '/edge/inventory/expiries',
    ]);
    expect(post.mock.calls.map(([url]) => url)).toEqual([
      '/edge/purchases/orders', '/edge/purchases/orders', '/edge/purchases/orders',
    ]);
  });

  it('usa el catálogo compartido para cargar productos y variantes de compra', async () => {
    fetchCatalog.mockResolvedValue({ sucursales: [], productos: [], categorias: [] });
    mapProducts.mockReturnValue([{ id: 1, activo: true }]);
    mapVariants.mockReturnValue([{ id: 2 }]);
    await expect(fetchSupabasePurchaseProducts(2)).resolves.toEqual([{ id: 1, activo: true }]);
    await expect(fetchSupabasePurchaseVariants(2, 1)).resolves.toEqual([{ id: 2 }]);
    expect(fetchCatalog).toHaveBeenCalledTimes(2);
    expect(mapVariants).toHaveBeenCalledWith(expect.any(Object), 1);
  });
});
