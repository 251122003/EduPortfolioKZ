import { describe, expect, it } from 'vitest';
import { isHttpsRegistrationUrl, MAX_REGISTRATION_URL } from './registrationUrl';

// The same cases as createEventSchema on the server, so the two checks do not drift apart.
describe('isHttpsRegistrationUrl', () => {
  it.each([
    'https://olymp.kz',
    'HTTPS://olymp.kz',
    'https://olymp.kz/register?round=1',
    'https://olymp.kz:8443/reg#form',
    'https://127.0.0.1/reg',
  ])('accepts %s', (value) => {
    expect(isHttpsRegistrationUrl(value)).toBe(true);
  });

  it('accepts a link of exactly the maximum length', () => {
    const prefix = 'https://olymp.kz/';
    expect(isHttpsRegistrationUrl(prefix + 'a'.repeat(MAX_REGISTRATION_URL - prefix.length))).toBe(true);
  });

  it.each([
    ['an HTTP link', 'http://olymp.kz/reg'],
    ['https:// without a host', 'https://'],
    ['an empty host before the path', 'https:///olymp.kz'],
    ['a port without a host', 'https://:443/reg'],
    ['a query without a host', 'https://?x=1'],
    ['a space inside', 'https://olymp .kz'],
    ['another scheme', 'ftp://olymp.kz'],
    ['a javascript link', 'javascript:alert(1)'],
    ['a link without a scheme', 'olymp.kz'],
    ['a too long link', 'https://olymp.kz/' + 'a'.repeat(MAX_REGISTRATION_URL)],
  ])('rejects %s', (_, value) => {
    expect(isHttpsRegistrationUrl(value)).toBe(false);
  });
});
