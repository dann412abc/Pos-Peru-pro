import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const layout = await readFile(new URL('../../src/components/layout/Layout.tsx', import.meta.url), 'utf8');
const sidebar = await readFile(new URL('../../src/components/layout/Sidebar.tsx', import.meta.url), 'utf8');
const styles = await readFile(new URL('../../src/index.css', import.meta.url), 'utf8');

test('el contenedor de la aplicación limita el scroll global al viewport', () => {
  assert.match(layout, /className="pos-app-shell[^"]*h-screen h-dvh[^"]*overflow-hidden/);
  assert.match(layout, /className="pos-workspace[^"]*h-full min-h-0 min-w-0 flex-1 flex-col overflow-hidden/);
});

test('el área de trabajo tiene scroll vertical propio y contiene el desplazamiento', () => {
  assert.match(layout, /className="pos-content[^"]*min-h-0 flex-1 overflow-y-auto overflow-x-hidden overscroll-contain/);
  assert.match(layout, /<Header[\s\S]*?<main className="pos-content/);
});

test('la barra lateral mantiene sus extremos fijos y desplaza solo el menú', () => {
  assert.match(sidebar, /className=\{\x60pos-sidebar fixed inset-y-0 left-0[^\x60]*h-screen h-dvh[^\x60]*overflow-hidden[^\x60]*lg:sticky/);
  assert.match(styles, /\.pos-app-shell,[\\s\\S]*?\.pos-sidebar \\{[\\s\\S]*?height: 100vh;[\\s\\S]*?height: 100dvh;/);
  assert.match(styles, /@media print[\\s\\S]*?\.pos-app-shell[\\s\\S]*?overflow: visible !important;/);
  assert.match(sidebar, /<nav className="flex-1 min-h-0 overflow-x-hidden overflow-y-auto overscroll-contain/);
  assert.match(sidebar, /Tu punto de venta, siempre contigo/);
});
