import { afterEach, describe, expect, it, vi } from 'vitest';
import { crearClaveIdempotente } from './idempotencyKey';

afterEach(() => vi.restoreAllMocks());

describe('claves idempotentes', () => {
  it('usa UUID cuando el navegador lo proporciona', () => {
    expect(crearClaveIdempotente('merma', { randomUUID: () => '00000000-0000-4000-8000-000000000001' })).toBe('merma-00000000-0000-4000-8000-000000000001');
  });

  it('genera una clave válida si randomUUID no está disponible', () => {
    vi.spyOn(Date, 'now').mockReturnValue(123456);
    vi.spyOn(Math, 'random').mockReturnValue(0.5);
    const key = crearClaveIdempotente('merma', {} as Crypto);
    expect(key).toMatch(/^merma-123456-/);
    expect(key.length).toBeGreaterThanOrEqual(12);
    expect(key).toMatch(/^[A-Za-z0-9._:-]+$/);
  });
});

