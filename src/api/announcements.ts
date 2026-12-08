import type { AnnouncementsResponse } from '../types/api';
import { request } from './http';

/**
 * Public announcements of upcoming competitions (BE-32); needs no session.
 * The server sends them nearest first; the order is kept as it is.
 */
export function getAnnouncements(): Promise<AnnouncementsResponse> {
  return request<AnnouncementsResponse>('/announcements');
}
