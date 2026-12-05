import { beforeEach, describe, expect, it, vi } from 'vitest';

const { get, post, isAxiosError } = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
  isAxiosError: vi.fn(),
}));
vi.mock('axios', () => ({ default: { get, post, isAxiosError } }));

import { supabaseAuthLogin, supabaseAuthProfile, supabaseAuthRecover, supabaseAuthRestoreSession, supabaseAuthVerifyRecovery, supabaseAuthUpdatePassword } from './supabaseAuth';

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

  it('renueva una sesión vencida y carga el perfil con el token nuevo', async () => {
    get.mockRejectedValueOnce({ response: { status: 401, data: { message: 'Token vencido.' } } });
    post.mockResolvedValue({ data: { access_token: 'access-new', refresh_token: 'refresh-rotated', expires_in: 3600 } });
    get.mockResolvedValueOnce({ data: { profile: { id: 'u1', username: 'admin', nombre: 'Admin', rol: 'ADMIN', sucursales: [{ id: '1', nombre: 'Principal' }] } } });

    const restored = await supabaseAuthRestoreSession('access-expired', 'refresh-old');

    expect(post).toHaveBeenCalledWith('/api/edge/auth/refresh', { refresh_token: 'refresh-old' }, { timeout: 15000 });
    expect(get).toHaveBeenLastCalledWith('/api/edge/auth/profile', {
      headers: { Authorization: 'Bearer access-new' }, timeout: 15000,
    });
    expect(restored.refreshedSession?.refresh_token).toBe('refresh-rotated');
    expect(restored.profile.id).toBe('u1');
  });

  it('no rota el refresh token cuando el access token todavía es válido', async () => {
    get.mockResolvedValue({ data: { profile: { id: 'u1', username: 'admin', nombre: 'Admin', rol: 'ADMIN', sucursales: [{ id: '1', nombre: 'Principal' }] } } });

    const restored = await supabaseAuthRestoreSession('access-valid', 'refresh-current');

    expect(post).not.toHaveBeenCalled();
    expect(restored.refreshedSession).toBeUndefined();
  });
});

describe('Supabase Auth: recuperación de contraseña', () => {
  beforeEach(() => {
    post.mockReset();
    isAxiosError.mockImplementation((error: unknown) =>
      Boolean(error && typeof error === 'object' && 'response' in error),
    );
  });

  it('solicita recuperación por el endpoint seguro sin aceptar un redirect del navegador', async () => {
    post.mockResolvedValue({ data: { ok: true } });
    await supabaseAuthRecover(' DANN412@GMAIL.COM ');
    expect(post).toHaveBeenCalledWith('/api/edge/auth/recover', { email: 'dann412@gmail.com' }, { timeout: 15000 });
  });

  it('valida el token_hash y recibe una sesión temporal de recuperación', async () => {
    post.mockResolvedValue({ data: { access_token: 'recovery-access', refresh_token: 'recovery-refresh' } });
    const session = await supabaseAuthVerifyRecovery('one-time-token-hash');
    expect(post).toHaveBeenCalledWith('/api/edge/auth/recovery/verify', { token_hash: 'one-time-token-hash' }, { timeout: 15000 });
    expect(session.access_token).toBe('recovery-access');
  });

  it('actualiza la contraseña usando el Bearer temporal y no almacena la sesión', async () => {
    post.mockResolvedValue({ data: { ok: true } });
    await supabaseAuthUpdatePassword('recovery-access', 'nueva-clave-segura');
    expect(post).toHaveBeenCalledWith('/api/edge/auth/recovery/update-password', { password: 'nueva-clave-segura' }, {
      headers: { Authorization: 'Bearer recovery-access' },
      timeout: 15000,
    });
  });
});
