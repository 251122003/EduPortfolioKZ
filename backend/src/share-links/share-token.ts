import { createHash, randomBytes } from 'node:crypto';

// FR-14: a share link is a random token of at least 128 bits; only its SHA-256 hash is stored.
// 32 random bytes = 256 bits, 43 characters of base64url (safe in a URL path).
const TOKEN_BYTES = 32;

export function generateShareToken(): string {
  return randomBytes(TOKEN_BYTES).toString('base64url');
}

/** 64 hex characters, fits share_links.token_hash CHAR(64). */
export function hashShareToken(token: string): string {
  return createHash('sha256').update(token, 'utf8').digest('hex');
}
