import { loadAppBaseUrl } from './app-base-url.js';

describe('loadAppBaseUrl', () => {
  it('uses the Vite dev server address when empty in development', () => {
    expect(loadAppBaseUrl({})).toBe('http://localhost:5173');
    expect(loadAppBaseUrl({ APP_BASE_URL: '  ', NODE_ENV: 'development' })).toBe(
      'http://localhost:5173',
    );
  });

  it('removes the trailing slash', () => {
    expect(loadAppBaseUrl({ APP_BASE_URL: 'https://edu.example.kz/' })).toBe(
      'https://edu.example.kz',
    );
  });

  it('refuses to start in production without a value', () => {
    expect(() => loadAppBaseUrl({ NODE_ENV: 'production' })).toThrow(/APP_BASE_URL/);
  });

  it.each(['not a url', 'ftp://edu.example.kz'])('refuses %s', (value) => {
    expect(() => loadAppBaseUrl({ APP_BASE_URL: value })).toThrow(/http\(s\) URL/);
  });
});
