import test from 'node:test';
import assert from 'node:assert/strict';
import { assertStagingDatabaseTarget, STAGING_PROJECT_REF } from './staging-project-guard.mjs';

test('accepts the direct Controla-Ventas-Staging database host', () => {
  assert.doesNotThrow(() => assertStagingDatabaseTarget({
    PGHOST: `db.${STAGING_PROJECT_REF}.supabase.co`, PGUSER: 'postgres',
  }));
});

test('accepts the Supabase pooler only when its username identifies Staging', () => {
  assert.doesNotThrow(() => assertStagingDatabaseTarget({
    PGHOST: 'aws-0-us-west-1.pooler.supabase.com', PGUSER: `postgres.${STAGING_PROJECT_REF}`,
  }));
});

test('rejects Production even if another connection field mentions Staging', () => {
  assert.throws(() => assertStagingDatabaseTarget({
    PGHOST: `db.tmbhvgwopbfbfnokwfve.supabase.co`, PGUSER: `postgres.${STAGING_PROJECT_REF}`,
  }), /configured target is Supabase Production/);
});

test('rejects unidentified databases, including a generic pooler account', () => {
  assert.throws(() => assertStagingDatabaseTarget({
    PGHOST: 'aws-0-us-west-1.pooler.supabase.com', PGUSER: 'postgres',
  }), /must identify Controla-Ventas-Staging/);
});
