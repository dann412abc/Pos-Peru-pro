import axios from 'axios';

const EDGE = '/api/edge';
export interface SupabaseSession { access_token: string; refresh_token: string; expires_in?: number; token_type?: string; }
export interface SupabasePosProfile { id: string; username: string; nombre: string; rol: string; sucursales: Array<{ id: string; nombre: string }>; }

export class SupabaseAuthError extends Error {
  constructor(message: string, readonly status?: number) {
    super(message);
    this.name = 'SupabaseAuthError';
  }
}

/**
 * Convierte los errores HTTP de Pages Functions en mensajes útiles para el usuario.
 * No expone cuerpos arbitrarios ni detalles internos del proveedor.
 */
function authErrorMessage(error: unknown, fallback: string): string {
  if (!axios.isAxiosError(error)) {
    return error instanceof Error ? error.message : fallback;
  }

  const status = error.response?.status;
  const data = error.response?.data as { message?: unknown; error?: unknown } | undefined;
  if (typeof data?.message === 'string' && data.message.trim()) {
    return data.message.trim();
  }

  if (status === 401) return 'Correo o contraseña incorrectos, o la sesión ya no es válida.';
  if (status === 409) return 'La cuenta inició sesión, pero falta vincularla con un usuario POS activo y sus sucursales.';
  if (status === 429) return 'Se alcanzó el límite de intentos. Espera antes de volver a intentarlo.';
  if (status === 503) return 'El servicio de autenticación no está configurado correctamente en este entorno.';
  if (!error.response) return 'No se pudo conectar con el servicio de autenticación.';
  return fallback;
}

export async function supabaseAuthLogin(email: string, password: string): Promise<SupabaseSession> {
  try {
    const response = await axios.post(`${EDGE}/auth/login`, { email: email.trim().toLowerCase(), password }, { timeout: 15000 });
    if (!response.data?.access_token || !response.data?.refresh_token) throw new Error('Supabase no devolvió una sesión válida.');
    return response.data;
  } catch (error) {
    throw new Error(authErrorMessage(error, 'No se pudo iniciar sesión.'));
  }
}
export async function supabaseAuthRefresh(refreshToken: string): Promise<SupabaseSession> {
  try {
    const response = await axios.post(`${EDGE}/auth/refresh`, { refresh_token: refreshToken }, { timeout: 15000 });
    if (!response.data?.access_token || !response.data?.refresh_token) throw new Error('No se pudo renovar la sesión.');
    return response.data;
  } catch (error) {
    throw new Error(authErrorMessage(error, 'No se pudo renovar la sesión.'));
  }
}
export async function supabaseAuthProfile(accessToken: string): Promise<SupabasePosProfile> {
  try {
    const response = await axios.get(`${EDGE}/auth/profile`, { headers: { Authorization: `Bearer ${accessToken}` }, timeout: 15000 });
    const profile = response.data?.profile;
    if (!profile?.id || !profile?.username || !Array.isArray(profile.sucursales) || profile.sucursales.length === 0) {
      throw new Error('El perfil POS no está vinculado correctamente o no tiene sucursales asignadas.');
    }
    return profile;
  } catch (error) {
    const status = axios.isAxiosError(error) ? error.response?.status : undefined;
    throw new SupabaseAuthError(authErrorMessage(error, 'No se pudo cargar el perfil POS.'), status);
  }
}

export async function supabaseAuthRestoreSession(
  accessToken: string,
  refreshToken?: string | null,
): Promise<{ profile: SupabasePosProfile; refreshedSession?: SupabaseSession }> {
  try {
    return { profile: await supabaseAuthProfile(accessToken) };
  } catch (error) {
    if (!(error instanceof SupabaseAuthError) || error.status !== 401 || !refreshToken) throw error;
    const refreshedSession = await supabaseAuthRefresh(refreshToken);
    const profile = await supabaseAuthProfile(refreshedSession.access_token);
    return { profile, refreshedSession };
  }
}
export async function supabaseAuthLogout(accessToken: string): Promise<void> {
  try {
    await axios.post(`${EDGE}/auth/logout`, {}, { headers: { Authorization: `Bearer ${accessToken}` }, timeout: 10000 });
  } catch (error) {
    throw new Error(authErrorMessage(error, 'No se pudo cerrar la sesión.'));
  }
}
export async function supabaseAuthRecover(email: string): Promise<void> {
  try {
    await axios.post(`${EDGE}/auth/recover`, { email: email.trim().toLowerCase() }, { timeout: 15000 });
  } catch (error) {
    throw new Error(authErrorMessage(error, 'No se pudo solicitar la recuperación.'));
  }
}

export async function supabaseAuthVerifyRecovery(tokenHash: string): Promise<SupabaseSession> {
  try {
    const response = await axios.post(`${EDGE}/auth/recovery/verify`, { token_hash: tokenHash }, { timeout: 15000 });
    if (!response.data?.access_token || !response.data?.refresh_token) {
      throw new Error('No se pudo validar el enlace de recuperación.');
    }
    return response.data;
  } catch (error) {
    throw new Error(authErrorMessage(error, 'El enlace de recuperación no es válido o ya venció.'));
  }
}

export async function supabaseAuthUpdatePassword(accessToken: string, password: string): Promise<void> {
  try {
    await axios.post(`${EDGE}/auth/recovery/update-password`, { password }, {
      headers: { Authorization: `Bearer ${accessToken}` },
      timeout: 15000,
    });
  } catch (error) {
    throw new Error(authErrorMessage(error, 'No se pudo actualizar la contraseña.'));
  }
}
