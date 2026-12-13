const PROJECT_PAGES_HOST = 'pos-peru-pro.pages.dev';

/**
 * Enables Supabase Auth explicitly when configured, and automatically on
 * Cloudflare Pages preview hostnames for this project. The canonical Pages
 * hostname is excluded so this fallback cannot switch the production site.
 */
export function isSupabaseAuthEnabled(
  configuredProvider: string | undefined,
  hostname: string,
): boolean {
  if (configuredProvider?.trim().toLowerCase() === 'supabase') return true;

  const normalizedHostname = hostname.trim().toLowerCase();
  if (!normalizedHostname || normalizedHostname === PROJECT_PAGES_HOST) return false;

  return normalizedHostname.endsWith(`.${PROJECT_PAGES_HOST}`);
}
