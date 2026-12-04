import { describe, expect, it } from 'vitest';
import { homePathFor, loginTargetFor } from './loginTarget';

describe('homePathFor', () => {
  it.each([
    ['student', '/me'],
    ['organization', '/org'],
    ['admin', '/'],
  ] as const)('%s goes to %s', (role, path) => {
    expect(homePathFor(role)).toBe(path);
  });
});

describe('loginTargetFor', () => {
  it('returns the role home without state', () => {
    expect(loginTargetFor('student', null)).toBe('/me');
    expect(loginTargetFor('organization', undefined)).toBe('/org');
  });

  it('returns to from when the role may open it', () => {
    expect(loginTargetFor('student', { from: '/me' })).toBe('/me');
    expect(loginTargetFor('organization', { from: '/org' })).toBe('/org');
    expect(loginTargetFor('admin', { from: '/v/abc' })).toBe('/v/abc');
  });

  it('ignores from that belongs to another role', () => {
    expect(loginTargetFor('organization', { from: '/me' })).toBe('/org');
    expect(loginTargetFor('student', { from: '/org' })).toBe('/me');
    expect(loginTargetFor('admin', { from: '/me' })).toBe('/');
  });

  it.each([42, 'text', { from: 42 }, { from: '//evil.com' }, { from: 'http://evil.com' }, { from: '/login' }])(
    'ignores bad state %j',
    (state) => {
      expect(loginTargetFor('student', state)).toBe('/me');
    },
  );
});
