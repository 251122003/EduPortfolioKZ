// The public address of the web app; share links are APP_BASE_URL + /v/<token>.
const DEVELOPMENT_BASE_URL = 'http://localhost:5173';

/**
 * Reads APP_BASE_URL from backend/.env: an http(s) URL, without the trailing slash.
 * Empty: the Vite dev server address in development; in production the app refuses to start,
 * because links to localhost would be useless.
 */
export function loadAppBaseUrl(env: NodeJS.ProcessEnv = process.env): string {
  const value = env.APP_BASE_URL?.trim() ?? '';
  if (value === '') {
    if (env.NODE_ENV === 'production') {
      throw new Error('APP_BASE_URL must be set in production (base of share links)');
    }
    return DEVELOPMENT_BASE_URL;
  }
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error('APP_BASE_URL must be an http(s) URL');
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new Error('APP_BASE_URL must be an http(s) URL');
  }
  return value.replace(/\/+$/, '');
}

/** Injection token for the base URL, so tests can set their own. */
export const APP_BASE_URL = Symbol('APP_BASE_URL');
