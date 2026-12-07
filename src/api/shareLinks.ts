import type {
  CreateShareLinkRequest,
  ShareLinkCreatedResponse,
  StudentShareLinksResponse,
  VerificationResponse,
} from '../types/api';
import { request } from './http';

/** Creates a share link of own awards (FR-13, FR-14). The url carries the token and is returned only here. */
export function createShareLink(body: CreateShareLinkRequest): Promise<ShareLinkCreatedResponse> {
  return request<ShareLinkCreatedResponse>('/me/share-links', {
    method: 'POST',
    body: JSON.stringify(body),
  });
}

/** Own share links, newest first, without tokens. */
export function listShareLinks(): Promise<StudentShareLinksResponse> {
  return request<StudentShareLinksResponse>('/me/share-links');
}

/** Revokes an own link (FR-15); the server answers 204. */
export function revokeShareLink(id: string): Promise<void> {
  return request<void>(`/me/share-links/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

/** Public verification data of a link (FR-17); needs no session. */
export function getVerification(token: string): Promise<VerificationResponse> {
  return request<VerificationResponse>(`/v/${encodeURIComponent(token)}`);
}
