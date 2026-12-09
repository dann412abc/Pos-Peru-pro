import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const authContext = readFileSync(new URL('../../src/context/AuthContext.tsx', import.meta.url), 'utf8');
const login = readFileSync(new URL('../../src/pages/Login.tsx', import.meta.url), 'utf8');
const client = readFileSync(new URL('../../src/api/client.ts', import.meta.url), 'utf8');

test('el proveedor de autenticación coincide entre Login, AuthContext y el cliente API', () => {
  assert.match(login, /ES_SUPABASE_AUTH/);
  assert.match(authContext, /ES_SUPABASE_AUTH/);
  assert.match(authContext, /const AUTH_SUPABASE = ES_SUPABASE_AUTH/);
  assert.doesNotMatch(authContext, /import\.meta\.env\.VITE_AUTH_PROVIDER === 'supabase'/);
  assert.match(client, /isSupabaseAuthEnabled\(import\.meta\.env\.VITE_AUTH_PROVIDER, CURRENT_HOSTNAME\)/);
});

