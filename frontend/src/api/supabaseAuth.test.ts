import { beforeEach, describe, expect, it, vi } from 'vitest';

const { get, post, isAxiosError } = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
  isAxiosError: vi.fn(),
}));
vi.mock('axios', () => ({ default: { get, post, isAxiosError } }));

import { supabaseAuthLogin, supabaseAuthProfile } from './supabaseAuth';

describe('Supabase Auth: errores de inicio de sesión y perfil POS', () => {
  beforeEach(() => {
    get.mockReset();
    post.mockReset();
    isAxiosError.mockReset();
    isAxiosError.mockImplementation((error: unknown) =>
      Boolean(error && typeof error === 'object' && 'response' in error),
    );
  });

  it('muestra el mensaje seguro devuelto por Auth ante credenciales no válidas', async () => {
    post.mockRejectedValue({
      response: { status: 401, data: { error: 'AUTH_LOGIN_FAILED', message: 'Correo o contraseña incorrectos.' } },
    });
    await expect(supabaseAuthLogin('dann412@gmail.com', 'wrong'))
      .rejects.toThrow('Correo o contraseña incorrectos.');
  });

  it('distingue el inicio de sesión correcto de una identidad sin perfil POS vinculado', async () => {
    get.mockRejectedValue({
      response: {
        status: 409,
        data: {
          error: 'AUTH_IDENTITY_NOT_LINKED',
          message: 'La identidad Supabase todavía no está vinculada a un usuario POS activo.',
        },
      },
    });
    await expect(supabaseAuthProfile('access-token'))
      .rejects.toThrow('La identidad Supabase todavía no está vinculada a un usuario POS activo.');
  });

  it('explica la falta de vinculación aunque el servidor no envíe un mensaje', async () => {
    get.mockRejectedValue({ response: { status: 409, data: { error: 'AUTH_IDENTITY_NOT_LINKED' } } });
    await expect(supabaseAuthProfile('access-token'))
      .rejects.toThrow('La cuenta inició sesión, pero falta vincularla con un usuario POS activo y sus sucursales.');
  });
});
