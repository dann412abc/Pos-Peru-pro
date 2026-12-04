import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Configuración de Vite para Mi Carrito POS
// El proxy hacia el backend se puede activar aquí si se desea desarrollar sin CORS.
// Esta rama de Cloudflare Preview usa Supabase Auth; Vite debe conocerlo al compilar
// porque import.meta.env se sustituye dentro del bundle del navegador.
const branch = process.env.CF_PAGES_BRANCH;
const previewUsesSupabaseAuth =
  process.env.CF_PAGES === '1' &&
  branch === 'work/returns-register-1.44.79';

export default defineConfig({
  plugins: [react()],
  define: previewUsesSupabaseAuth
    ? { 'import.meta.env.VITE_AUTH_PROVIDER': JSON.stringify('supabase') }
    : undefined,
  test: {
    // La suite de Vitest cubre pruebas unitarias del frontend.
    // Los contratos de Cloudflare/Edge y Supabase se ejecutan por sus pasos Node dedicados en CI.
    include: [
      'src/**/*.{test,spec}.{js,ts,jsx,tsx}',
      'tests/api/edge/edge.test.js',
      'tests/api/edge/inventory-count-lock-errors.test.mjs',
    ],
    environment: 'node',
  },
  server: {
    port: 5173,
    host: true,
  },
  build: {
    outDir: 'dist',
    sourcemap: false,
  },
});
