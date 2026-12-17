/**
 * Native Capacitor & Web API / Public URL helpers.
 *
 * On web, `VITE_API_BASE_URL` is unset so relative `/api/...` paths work as-is.
 * In Capacitor native shells (`capacitor://localhost` / `https://localhost`),
 * set `VITE_API_BASE_URL` to your deployed backend origin (e.g. `https://api.example.com`)
 * and `VITE_PUBLIC_WEB_URL` to your public storefront origin so shared links and
 * payment return URLs never point to `localhost`.
 */

function getEnvString(key: 'VITE_API_BASE_URL' | 'VITE_PUBLIC_WEB_URL'): string {
  try {
    const val = (import.meta as { env?: Record<string, string | undefined> }).env?.[key];
    return typeof val === 'string' ? val.trim() : '';
  } catch {
    return '';
  }
}

/**
 * Resolves a relative API path (e.g. `/api/createOrder`) against `VITE_API_BASE_URL` when set.
 * Returns `path` unchanged when `VITE_API_BASE_URL` is not configured or `path` is already absolute.
 */
export function apiUrl(path: string): string {
  if (!path) return path;
  if (/^https?:\/\//i.test(path)) return path;

  const base = getEnvString('VITE_API_BASE_URL').replace(/\/+$/, '');
  if (!base) return path;

  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  return `${base}${normalizedPath}`;
}

/**
 * Returns the public web origin (`VITE_PUBLIC_WEB_URL` if configured, else `window.location.origin`),
 * optionally concatenated with a relative `path` / query string.
 */
export function publicWebUrl(path?: string): string {
  const configured = getEnvString('VITE_PUBLIC_WEB_URL').replace(/\/+$/, '');
  const fallbackOrigin =
    typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin.replace(/\/+$/, '')
      : '';
  const base = configured || fallbackOrigin;

  if (!path) return base;
  if (/^https?:\/\//i.test(path)) return path;
  if (path.startsWith('/') || path.startsWith('?') || path.startsWith('#')) {
    return `${base}${path}`;
  }
  return `${base}/${path}`;
}
