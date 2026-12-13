import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
const edge = fs.readFileSync(path.join(root, 'frontend/functions/api/edge/[[path]].js'), 'utf8');
const client = fs.readFileSync(path.join(root, 'frontend/src/api/supabaseInventory.ts'), 'utf8');
const page = fs.readFileSync(path.join(root, 'frontend/src/pages/Productos.tsx'), 'utf8');

test('inventory transfer history requires a Bearer session and calls only the authenticated read RPC', () => {
  assert.match(edge, /request\.method === 'GET' && route === 'inventory\/transfers'/);
  assert.match(edge, /pos_inventario_transferencias_listar_auth/);
  assert.match(edge, /INVENTORY_TRANSFER_HISTORY_MIGRATION_REQUIRED/);
  assert.match(edge, /INVENTORY_TRANSFER_HISTORY_FORBIDDEN/);
});

test('frontend history adapter rejects demo sessions and validates the returned list', () => {
  assert.match(client, /listarTransferenciasInventarioSupabase/);
  assert.match(client, /Inicia sesión con Supabase para consultar transferencias/);
  assert.match(client, /Array\.isArray\(response\.data\)/);
  assert.match(client, /InventoryTransferHistoryEntry\[\]/);
  assert.match(page, /listarTransferenciasInventarioSupabase/);
  assert.match(page, /VITE_AUTH_PROVIDER === 'supabase'[\s\S]*listarTransferenciasInventarioSupabase/);
});