import { beforeEach, describe, expect, it, vi } from 'vitest';

const { get, post, getToken } = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
  getToken: vi.fn(),
}));
vi.mock('./client', () => ({ api: { get, post }, getAccessToken: getToken }));

import { fetchSupabaseSuppliers, mutateSupabaseParty } from './supabaseParties';

describe('adaptador de clientes y proveedores usa el cliente autenticado compartido', () => {
  beforeEach(() => {
    get.mockReset();
    post.mockReset();
    getToken.mockReset();
    getToken.mockReturnValue('valid-supabase-jwt');
  });

  it('canaliza las mutaciones por api y no envía datos inválidos', async () => {
    post.mockResolvedValue({ data: { id: 12, ok: true } });
    await expect(mutateSupabaseParty('customer_create', { nombre: 'Cliente QA' })).resolves.toEqual({ id: 12, ok: true });
    expect(post).toHaveBeenCalledWith('/edge/parties/mutate', {
      action: 'customer_create', payload: { nombre: 'Cliente QA' },
    }, expect.objectContaining({
      headers: { Authorization: 'Bearer valid-supabase-jwt' }, timeout: 20000,
    }));

    await expect(mutateSupabaseParty('supplier_create', [] as any)).rejects.toThrow(/datos del registro/);
    expect(post).toHaveBeenCalledTimes(1);
  });

  it('consulta proveedores y valida la forma de la respuesta', async () => {
    get.mockResolvedValue({ data: [{ id: 5, nombre: 'Proveedor QA' }] });
    await expect(fetchSupabaseSuppliers()).resolves.toEqual([{ id: 5, nombre: 'Proveedor QA' }]);
    expect(get).toHaveBeenCalledWith('/edge/parties/suppliers', expect.objectContaining({
      headers: { Authorization: 'Bearer valid-supabase-jwt' }, timeout: 20000,
    }));
    get.mockResolvedValue({ data: { proveedores: [] } });
    await expect(fetchSupabaseSuppliers()).rejects.toThrow(/lista de proveedores inválida/);
  });

  it('bloquea las llamadas sin sesión Supabase', async () => {
    getToken.mockReturnValueOnce(null);
    await expect(fetchSupabaseSuppliers()).rejects.toThrow(/Inicia sesión/);
    getToken.mockReturnValueOnce('demo-session');
    await expect(mutateSupabaseParty('customer_update', { id: 1 })).rejects.toThrow(/Inicia sesión/);
    expect(get).not.toHaveBeenCalled();
    expect(post).not.toHaveBeenCalled();
  });
});
