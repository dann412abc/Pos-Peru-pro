import { beforeEach, describe, expect, it, vi } from 'vitest';

const { get, post } = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock('./client', () => ({ api: { get, post }, getAccessToken: () => 'valid-supabase-jwt' }));

import {
  fetchCurrentSupabaseCatalog,
  fetchSupabaseCatalog,
  mutateSupabaseCatalog,
  mutateSupabaseVariant,
} from './supabaseCatalog';

describe('adaptador de catálogo usa el cliente autenticado compartido', () => {
  beforeEach(() => {
    get.mockReset();
    post.mockReset();
  });

  it('consulta el catálogo de la sucursal seleccionada por api', async () => {
    const catalog = { sucursales: [], productos: [], categorias: [] };
    get.mockResolvedValue({ data: catalog });
    await expect(fetchCurrentSupabaseCatalog(3)).resolves.toEqual(catalog);
    expect(get).toHaveBeenCalledWith('/edge/catalog/base', expect.objectContaining({
      headers: { Authorization: 'Bearer valid-supabase-jwt' },
      params: { sucursal_id: 3 },
      timeout: 20000,
    }));
  });

  it('rechaza una respuesta incompleta o una sucursal inválida sin ampliar la consulta', async () => {
    get.mockResolvedValue({ data: { productos: [] } });
    await expect(fetchSupabaseCatalog('valid-token', 0)).rejects.toThrow(/sucursal.*no es válida/i);
    await expect(fetchSupabaseCatalog('valid-token', 2)).rejects.toThrow(/catálogo incompleto/i);
    expect(get).toHaveBeenCalledTimes(1);
  });

  it('envía cambios de catálogo y variantes por api', async () => {
    post.mockResolvedValue({ data: { ok: true } });
    await mutateSupabaseCatalog('product_create', { codigo: 'QA-01' });
    await mutateSupabaseVariant('variant_create', { productoId: 1, nombre: 'Unidad' });
    expect(post.mock.calls.map(([url]) => url)).toEqual([
      '/edge/catalog/mutate', '/edge/catalog/variant-mutate',
    ]);
    expect(post).toHaveBeenCalledTimes(2);
  });
});
