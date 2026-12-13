import { describe, expect, it } from 'vitest';
import { isSupabaseAuthEnabled } from './authMode';

describe('modo de autenticación por entorno', () => {
  it('activa Supabase Auth en los hostnames de Preview de Cloudflare Pages', () => {
    expect(isSupabaseAuthEnabled(undefined, 'work-returns-register-1-44-7.pos-peru-pro.pages.dev')).toBe(true);
    expect(isSupabaseAuthEnabled(undefined, 'cc396df3.pos-peru-pro.pages.dev')).toBe(true);
  });

  it('mantiene desactivado el fallback en el hostname principal de producción', () => {
    expect(isSupabaseAuthEnabled(undefined, 'pos-peru-pro.pages.dev')).toBe(false);
  });

  it('no activa Supabase Auth en dominios externos sin configuración explícita', () => {
    expect(isSupabaseAuthEnabled(undefined, 'controlaventas.example.com')).toBe(false);
  });

  it('respeta la configuración explícita de Supabase Auth', () => {
    expect(isSupabaseAuthEnabled('supabase', 'controlaventas.example.com')).toBe(true);
  });
});
