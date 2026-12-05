export const STAGING_PROJECT_REF = 'wcmlpsofikffcwijnuut';
const PRODUCTION_PROJECT_REF = 'tmbhvgwopbfbfnokwfve';

/** Reject database connection settings unless they identify the isolated Staging project. */
export function assertStagingDatabaseTarget(env = process.env) {
  const identity = `${String(env.PGHOST || '')} ${String(env.PGUSER || '')}`.trim().toLowerCase();
  if (identity.includes(PRODUCTION_PROJECT_REF)) {
    throw new Error('Refusing database connection: the configured target is Supabase Production.');
  }
  if (!identity.includes(STAGING_PROJECT_REF)) {
    throw new Error('Refusing database connection: PGHOST or PGUSER must identify Controla-Ventas-Staging.');
  }
}
