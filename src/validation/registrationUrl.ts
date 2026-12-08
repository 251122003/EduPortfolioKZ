/** The VARCHAR(2048) column of the server. */
export const MAX_REGISTRATION_URL = 2048;

// The same rule as the server (isHttpsUrl in backend/src/organization-awards/
// organization-awards.contracts.ts) and the CHECK events_registration_url_https:
// https:// in any case, a non-empty host part, no whitespace.
const httpsUrlShape = /^https:\/\/[^/?#\s]+([/?#]\S*)?$/i;

/** True for an absolute HTTPS link the server accepts: parsed by URL, with a non-empty hostname. */
export function isHttpsRegistrationUrl(value: string): boolean {
  if (value.length > MAX_REGISTRATION_URL || !httpsUrlShape.test(value)) return false;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && url.hostname !== '';
  } catch {
    return false;
  }
}
