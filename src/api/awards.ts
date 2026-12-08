import type { Language } from '../stores/languageStore';
import type { StudentAwardsResponse } from '../types/api';
import { type DownloadedFile, request, requestBlob } from './http';

/** All awards of the signed-in student (FR-12). Organizations and admins get 403 FORBIDDEN. */
export function getMyAwards(): Promise<StudentAwardsResponse> {
  return request<StudentAwardsResponse>('/me/awards');
}

/**
 * Confirmation PDF of one own award (BE-33). Every call also creates a 365-day share link
 * for its QR code. Errors: 403 GUARDIAN_CONSENT_REQUIRED, 404 NOT_FOUND, 409 AWARD_REVOKED.
 */
export function downloadAwardCertificate(id: string, language: Language): Promise<DownloadedFile> {
  return requestBlob(`/me/awards/${encodeURIComponent(id)}/certificate.pdf?lang=${language}`);
}
