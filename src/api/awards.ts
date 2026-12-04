import type { StudentAwardsResponse } from '../types/api';
import { request } from './http';

/** All awards of the signed-in student (FR-12). Organizations and admins get 403 FORBIDDEN. */
export function getMyAwards(): Promise<StudentAwardsResponse> {
  return request<StudentAwardsResponse>('/me/awards');
}
