import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import packageJson from '../package.json';
import { APP_VERSION } from './version';

const sidebar = readFileSync(resolve(process.cwd(), 'src/components/layout/Sidebar.tsx'), 'utf8');

describe('APP_VERSION', () => {
  it('uses the frontend package version', () => {
    expect(APP_VERSION).toBe(packageJson.version);
  });

  it('shows the shared version in the sidebar instead of a stale literal', () => {
    expect(sidebar).toMatch(/Tu punto de venta, siempre contigo · v\{APP_VERSION\}/);
    expect(sidebar).not.toMatch(/v1\.35\.0/);
  });
});
