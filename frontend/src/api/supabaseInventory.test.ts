import { beforeEach, describe, expect, it, vi } from 'vitest';

const { get, post, request } = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
  request: vi.fn(),
}));

vi.mock('./client', () => ({
  api: { get, post, request },
  getAccessToken: () => 'valid-supabase-jwt',
}));

import {
  abrirConteoFisicoSupabase,
  cerrarConteoFisicoSupabase,
  contarLineaFisicaSupabase,
  detalleConteoFisicoSupabase,
  listarConteosFisicosSupabase,
  listarLotesMermaSupabase,
  listarMermasSupabase,
  listarTransferenciasInventarioSupabase,
  registrarAjusteInventarioSupabase,
  registrarMermaSupabase,
  transferirInventarioSupabase,
} from './supabaseInventory';

const transferPayload = {
  sucursalOrigenId: 1,
  sucursalDestinoId: 2,
  motivo: 'Reposición entre sedes',
  idempotencyKey: 'transfer-test-0001',
  lineas: [{ productoId: 9, cantidad: 2 }],
};

const wastePayload = {
  sucursalId: 1,
  productoId: 9,
  loteId: 15,
  cantidad: 1,
  motivoTipo: 'DANADO' as const,
  observacion: 'Empaque dañado',
  idempotencyKey: 'waste-test-0001',
};

describe('adaptador de inventario usa el cliente autenticado compartido', () => {
  beforeEach(() => {
    get.mockReset();
    post.mockReset();
    request.mockReset();
  });

  it('envía ajustes válidos por api y corta datos inválidos antes de la red', async () => {
    post.mockResolvedValue({ data: { ok: true, trazabilidadLotes: true } });
    await registrarAjusteInventarioSupabase({
      sucursalId: 1, productoId: 9, tipo: 'ENTRADA', cantidad: 1,
      motivo: 'Corrección de inventario', idempotencyKey: 'adjust-test-0001',
    });
    expect(post).toHaveBeenCalledWith('/edge/inventory/adjust', expect.objectContaining({ payload: expect.any(Object) }), expect.objectContaining({
      headers: { Authorization: 'Bearer valid-supabase-jwt' },
    }));
    await expect(registrarAjusteInventarioSupabase({
      sucursalId: 0, productoId: 9, tipo: 'ENTRADA', cantidad: 1,
      motivo: 'Corrección de inventario', idempotencyKey: 'adjust-test-0002',
    })).rejects.toThrow(/no son válidos/);
    expect(post).toHaveBeenCalledTimes(1);
  });

  it('envía transferencia y consulta de historial por api', async () => {
    post.mockResolvedValue({ data: {
      ok: true, trazabilidadLotes: true, incluyeVariantes: true, lineas: [],
    } });
    await transferirInventarioSupabase(transferPayload);
    expect(post).toHaveBeenCalledWith('/edge/inventory/transfers', expect.objectContaining({
      payload: expect.objectContaining({ idempotencyKey: transferPayload.idempotencyKey }),
    }), expect.objectContaining({ timeout: 45000 }));

    get.mockResolvedValue({ data: [] });
    await expect(listarTransferenciasInventarioSupabase()).resolves.toEqual([]);
    expect(get).toHaveBeenCalledWith('/edge/inventory/transfers', expect.objectContaining({
      headers: { Authorization: 'Bearer valid-supabase-jwt' },
    }));
  });

  it('consulta lotes e historial de mermas y registra una merma por api', async () => {
    get.mockResolvedValue({ data: [] });
    await listarLotesMermaSupabase(1);
    await listarMermasSupabase(1);
    expect(get.mock.calls.map(([url]) => url)).toEqual([
      '/edge/inventory/waste/lots', '/edge/inventory/waste/history',
    ]);

    post.mockResolvedValue({ data: { ok: true, trazabilidadLotes: true } });
    await registrarMermaSupabase(wastePayload);
    expect(post).toHaveBeenCalledWith('/edge/inventory/waste', expect.objectContaining({
      payload: expect.objectContaining({
        sucursalId: 1,
        productoId: 9,
        loteId: 15,
        cantidad: 1,
        idempotencyKey: 'waste-test-0001',
      }),
    }), expect.any(Object));
  });

  it('rechaza una merma inválida antes de enviar una petición', async () => {
    await expect(registrarMermaSupabase({
      ...wastePayload,
      cantidad: 0,
    })).rejects.toThrow(/no son válidos/);
    await expect(registrarMermaSupabase({
      ...wastePayload,
      loteId: Number.MAX_SAFE_INTEGER + 1,
    })).rejects.toThrow(/no son válidos/);
    expect(post).not.toHaveBeenCalled();
  });

  it('rechaza una respuesta de merma que no confirme la trazabilidad del lote', async () => {
    post.mockResolvedValue({ data: { ok: true, trazabilidadLotes: false } });
    await expect(registrarMermaSupabase(wastePayload)).rejects.toThrow(/no confirmó la merma/);
    expect(post).toHaveBeenCalledTimes(1);
    expect(post.mock.calls[0][1]).toEqual(expect.objectContaining({
      payload: expect.objectContaining({ loteId: wastePayload.loteId }),
    }));
  });

  it('canaliza historial, apertura, detalle, conteo y cierre físicos por api.request', async () => {
    request.mockResolvedValue({ data: [] });
    await listarConteosFisicosSupabase();
    await abrirConteoFisicoSupabase({ sucursalId: 1, observacion: 'Conteo de cierre' });
    await detalleConteoFisicoSupabase(3);
    await contarLineaFisicaSupabase(7, 2);
    await cerrarConteoFisicoSupabase(3);
    expect(request.mock.calls.map(([config]) => [config.method, config.url])).toEqual([
      ['get', '/edge/inventory/counts'],
      ['post', '/edge/inventory/counts'],
      ['get', '/edge/inventory/counts/3'],
      ['post', '/edge/inventory/counts/lines/count'],
      ['post', '/edge/inventory/counts/3/close'],
    ]);
    expect(request).toHaveBeenCalledTimes(5);
  });
});
