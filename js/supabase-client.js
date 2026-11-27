/**
 * Shared Supabase client initializer.
 * Falls back gracefully to local demo mode when placeholders are not yet replaced.
 */
(function () {
  const cfg = window.SITE_CONFIG || {};
  const url = (cfg.SUPABASE_URL || '').trim();
  const key = (cfg.SUPABASE_ANON_KEY || '').trim();

  const isConfigured =
    Boolean(url && key) &&
    !url.includes('YOUR_PROJECT_REF') &&
    !key.includes('YOUR_SUPABASE_PUBLISHABLE_ANON_KEY') &&
    url.startsWith('https://');

  let client = null;
  if (isConfigured && window.supabase && typeof window.supabase.createClient === 'function') {
    client = window.supabase.createClient(url, key, {
      auth: {
        persistSession: true,
        autoRefreshToken: true
      }
    });
  }

  window.APP_SUPABASE = {
    client,
    isConfigured,
    url
  };
})();
