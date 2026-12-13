import { describe, it, expect, vi, afterEach } from 'vitest';
import { onRequest } from '../../../functions/api/edge/[[path]].js';

const env = { SUPABASE_URL: 'https://example.supabase.co', SUPABASE_ANON_KEY: 'public-anon' };
const salesEnabledEnv = { ...env, SUPABASE_SALES_ENABLED: 'true' };
const inventoryAndCashEnabledEnv = { ...env, SUPABASE_INVENTORY_WRITES_ENABLED: 'true', SUPABASE_CASH_WRITES_ENABLED: 'true' };
const originalFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = originalFetch; vi.restoreAllMocks(); });

async function post(path, body, requestEnv = salesEnabledEnv) {
  return onRequest({
    params: { path },
    env: requestEnv,
    request: new Request('https://pos.test/api/edge/' + path.join('/'), {
      method: 'POST',
      headers: { authorization: 'Bearer signed-user-token', 'content-type': 'application/json' },
      body: JSON.stringify(body),
    }),
  });
}

describe('physical count stock movement protection responses', () => {
  it('blocks cash and purchase payment writes by default before any Supabase call', async () => {
    globalThis.fetch = vi.fn();
    for (const route of [['cash', 'open'], ['cash', 'movement'], ['cash', 'close'], ['purchases', 'payment']]) {
      const response = await post(route, {}, env);
      expect(response.status).toBe(409);
      expect((await response.json()).error).toBe('CASH_WRITES_DISABLED');
    }
    expect(globalThis.fetch).not.toHaveBeenCalled();
  });

  it('blocks inventory and stock-changing purchase writes by default before any Supabase call', async () => {
    globalThis.fetch = vi.fn();
    const routes = [
      ['inventory', 'transfers'], ['inventory', 'adjust'], ['inventory', 'waste'],
      ['inventory', 'counts'], ['inventory', 'counts', 'lines', 'count'],
      ['inventory', 'counts', '1', 'close'], ['purchases', 'receive'],
      ['purchases', 'return'], ['purchases', 'cancel'],
    ];
    for (const route of routes) {
      const response = await post(route, {}, env);
      expect(response.status).toBe(409);
      expect((await response.json()).error).toBe('INVENTORY_WRITES_DISABLED');
    }
    expect(globalThis.fetch).not.toHaveBeenCalled();
  });

  it('blocks return registration by default before making any Supabase call', async () => {
    globalThis.fetch = vi.fn();
    const response = await post(['returns', 'register'], {}, env);
    expect(response.status).toBe(409);
    expect((await response.json()).error).toBe('RETURN_REGISTER_DISABLED');
    expect(globalThis.fetch).not.toHaveBeenCalled();
  });

  it('blocks sales by default before making any Supabase call', async () => {
    globalThis.fetch = vi.fn();
    const response = await post(['sales', 'register'], {
      payload: { sucursalId: 2, idempotencyKey: 'sale-key-789', lineas: [{}], pagos: [{}] },
    }, env);
    expect(response.status).toBe(409);
    expect((await response.json()).error).toBe('SALES_REGISTER_DISABLED');
    expect(globalThis.fetch).not.toHaveBeenCalled();
  });
  it('returns a clear 409 when a sale is blocked by an open physical count', async () => {
    globalThis.fetch = vi.fn(async () => new Response(JSON.stringify({
      code: '55000',
      message: 'INVENTORY_COUNT_OPEN: stock movements are blocked until the physical count is closed',
    }), { status: 400, headers: { 'content-type': 'application/json' } }));
    const response = await post(['sales', 'register'], {
      payload: { sucursalId: 2, idempotencyKey: 'sale-key-123', lineas: [{}], pagos: [{}] },
    });
    expect(response.status).toBe(409);
    const body = await response.json();
    expect(body.error).toBe('INVENTORY_COUNT_OPEN');
    expect(body.message).toContain('Cierra el conteo');
  });

  it('maps PostgREST details as well as the primary message', async () => {
    globalThis.fetch = vi.fn(async () => new Response(JSON.stringify({
      code: '55000',
      message: 'new row violates stock guard',
      details: 'INVENTORY_COUNT_OPEN',
    }), { status: 400, headers: { 'content-type': 'application/json' } }));
    const response = await post(['inventory', 'adjust'], {
      payload: { sucursalId: 2, productoId: 8, tipo: 'ENTRADA', cantidad: 1,
        motivo: 'Ajuste de prueba', idempotencyKey: 'adjust-key-123' },
    }, inventoryAndCashEnabledEnv);
    expect(response.status).toBe(409);
    expect((await response.json()).error).toBe('INVENTORY_COUNT_OPEN');
  });

  it('preserves unrelated RPC errors and their original status', async () => {
    globalThis.fetch = vi.fn(async () => new Response(JSON.stringify({
      code: '23514', message: 'SALE_FEFO_STOCK_MISMATCH',
    }), { status: 400, headers: { 'content-type': 'application/json' } }));
    const response = await post(['sales', 'register'], {
      payload: { sucursalId: 2, idempotencyKey: 'sale-key-456', lineas: [{}], pagos: [{}] },
    });
    expect(response.status).toBe(400);
    expect((await response.json()).message).toBe('SALE_FEFO_STOCK_MISMATCH');
  });
});

describe('Preview health reports the sales write gate', () => {
  it('shows the sales writer disabled by default only on Preview', async () => {
    const preview = await onRequest({
      params: { path: ['health'] },
      env,
      request: new Request('https://work-returns-register-1-44-7.pos-peru-pro.pages.dev/api/edge/health'),
    });
    const previewBody = await preview.json();
    expect(previewBody.salesRegistrationEnabled).toBe(false);
    expect(previewBody.returnRegistrationEnabled).toBe(false);
    expect(previewBody.cashWritesEnabled).toBe(false);
    expect(previewBody.inventoryWritesEnabled).toBe(false);

    const productionHost = await onRequest({
      params: { path: ['health'] },
      env,
      request: new Request('https://pos-peru-pro.pages.dev/api/edge/health'),
    });
    const productionBody = await productionHost.json();
    expect(productionBody).not.toHaveProperty('salesRegistrationEnabled');
    expect(productionBody).not.toHaveProperty('returnRegistrationEnabled');
    expect(productionBody).not.toHaveProperty('cashWritesEnabled');
    expect(productionBody).not.toHaveProperty('inventoryWritesEnabled');
  });
});
