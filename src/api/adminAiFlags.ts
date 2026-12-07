import type {
  AdminAiFlag,
  AdminAiFlagsResponse,
  AiFlagDecisionName,
  UpdateAiFlagStatusRequest,
} from '../types/api';
import { request } from './http';

/** Every AI flag, `open` first, then newest first (BE-28). 401 without a session, 403 FORBIDDEN for other roles. */
export function getAdminAiFlags(): Promise<AdminAiFlagsResponse> {
  return request<AdminAiFlagsResponse>('/admin/ai-flags');
}

/**
 * Confirms or dismisses an `open` AI flag (UC-5 step 4). The award itself is not changed.
 * 409 AI_FLAG_STATUS_CONFLICT when the flag is already reviewed, 404 NOT_FOUND, 422 VALIDATION_ERROR.
 */
export function updateAiFlagStatus(id: string, status: AiFlagDecisionName): Promise<AdminAiFlag> {
  const body: UpdateAiFlagStatusRequest = { status };
  return request<AdminAiFlag>(`/admin/ai-flags/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: JSON.stringify(body),
  });
}
