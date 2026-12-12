import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const page = await readFile(new URL('../../src/pages/Mermas.tsx', import.meta.url), 'utf8');

test('Mermas uses the Edge health state to disable Preview writes', () => {
  assert.match(page, /api\.get\('\/edge\/health'\)/);
  assert.match(
    page,
    /setInventoryWritesEnabled\(healthData\?\.previewStagingOnly===false \|\| \(healthData\?\.previewStagingOnly===true && healthData\?\.inventoryWritesEnabled===true\)\)/,
  );
  assert.match(page, /role="status"/);
  assert.match(
    page,
    /disabled=\{guardando\|\|!lote\|\|\(import\.meta\.env\.VITE_AUTH_PROVIDER === 'supabase'&&!inventoryWritesEnabled\)\}/,
  );
  assert.match(page, /El registro de mermas está deshabilitado en este Preview\. No se modificará el inventario\./);
});

test('The form handler checks the Preview gate before requesting confirmation', () => {
  const disabledGuard = page.indexOf('El registro de mermas está deshabilitado en este Preview. No se modificó el inventario.');
  const confirmation = page.indexOf('window.confirm');
  assert.ok(disabledGuard >= 0 && confirmation > disabledGuard);
});

const countPage = await readFile(new URL('../../src/pages/ConteoFisico.tsx', import.meta.url), 'utf8');

test('Physical inventory writes are unavailable in Preview while the server gate is off', () => {
  assert.match(countPage, /api\.get\('\/edge\/health'\)/);
  assert.match(
    countPage,
    /setInventoryWritesEnabled\(data\?\.previewStagingOnly===false\|\|\(data\?\.previewStagingOnly===true&&data\?\.inventoryWritesEnabled===true\)\)/,
  );
  assert.match(countPage, /Las escrituras de inventario están deshabilitadas en este Preview/);
  assert.match(countPage, /async function abrir\(\)\{if\(ES_SUPABASE&&!inventoryWritesEnabled\)/);
  assert.match(countPage, /async function guardar\(linea:Linea\)\{if\(ES_SUPABASE&&!inventoryWritesEnabled\)/);
  assert.match(countPage, /async function cerrar\(\)\{if\(ES_SUPABASE&&!inventoryWritesEnabled\)/);
  assert.ok(countPage.includes("disabled={guardando===l.lineaId||raw===''||Number(raw)<0||(ES_SUPABASE&&!inventoryWritesEnabled)}"));
  assert.match(countPage, /disabled=\{guardando===l\.lineaId\|\|raw==='\|\|Number\(raw\)<0\|\|\(ES_SUPABASE&&!inventoryWritesEnabled\)\}/);
});
