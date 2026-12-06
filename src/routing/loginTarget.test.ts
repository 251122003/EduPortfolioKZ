import { describe, expect, it } from 'vitest';
import { homePathFor, loginTargetFor } from './loginTarget';

describe('homePathFor', () => {
  it.each([
    ['student', '/me'],
    ['organization', '/org'],
    ['admin', '/admin'],
  ] as const)('%s goes to %s', (role, path) => {
    expect(homePathFor(role)).toBe(path);
  });
});

describe('loginTargetFor', () => {
  it('returns the role home without state', () => {
    expect(loginTargetFor('student', null)).toBe('/me');
    expect(loginTargetFor('organization', undefined)).toBe('/org');
    expect(loginTargetFor('admin', undefined)).toBe('/admin');
  });

  it('returns to from when the role may open it', () => {
    expect(loginTargetFor('student', { from: '/me' })).toBe('/me');
    expect(loginTargetFor('organization', { from: '/org' })).toBe('/org');
    expect(loginTargetFor('admin', { from: '/admin' })).toBe('/admin');
    expect(loginTargetFor('admin', { from: '/v/abc' })).toBe('/v/abc');
  });

  it('ignores from that belongs to another role', () => {
    expect(loginTargetFor('organization', { from: '/me' })).toBe('/org');
    expect(loginTargetFor('student', { from: '/org' })).toBe('/me');
    expect(loginTargetFor('admin', { from: '/me' })).toBe('/admin');
    expect(loginTargetFor('admin', { from: '/org' })).toBe('/admin');
    expect(loginTargetFor('student', { from: '/admin' })).toBe('/me');
    expect(loginTargetFor('organization', { from: '/admin' })).toBe('/org');
  });

  it.each([42, 'text', { from: 42 }, { from: '//evil.com' }, { from: 'http://evil.com' }, { from: '/login' }])(
    'ignores bad state %j',
    (state) => {
      expect(loginTargetFor('student', state)).toBe('/me');
      expect(loginTargetFor('admin', state)).toBe('/admin');
    },
  );
});
