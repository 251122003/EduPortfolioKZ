import { createHash } from 'node:crypto';
import { generateShareToken, hashShareToken } from './share-token.js';

describe('share token (FR-14)', () => {
  it('is 256 random bits written as 43 base64url characters', () => {
    const token = generateShareToken();
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(Buffer.from(token, 'base64url')).toHaveLength(32);
  });

  it('is different every time', () => {
    const tokens = new Set(Array.from({ length: 100 }, () => generateShareToken()));
    expect(tokens.size).toBe(100);
  });

  it('is stored as its SHA-256 hash: 64 hex characters, never the token itself', () => {
    const token = generateShareToken();
    const hash = hashShareToken(token);
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect(hash).toBe(createHash('sha256').update(token).digest('hex'));
    expect(hash).not.toContain(token);
    expect(hashShareToken(token)).toBe(hash);
  });
});
