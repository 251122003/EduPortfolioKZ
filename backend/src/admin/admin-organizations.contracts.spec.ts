import {
  organizationIdParamsSchema,
  updateOrganizationStatusSchema,
} from './admin-organizations.contracts.js';

describe('organizationIdParamsSchema', () => {
  it('accepts a UUID and rejects anything else', () => {
    const id = '019ae000-0000-7000-8000-000000000001';
    expect(organizationIdParamsSchema.parse({ id })).toEqual({ id });
    expect(organizationIdParamsSchema.safeParse({ id: 'not-a-uuid' }).success).toBe(false);
  });
});

describe('updateOrganizationStatusSchema', () => {
  it.each(['pending', 'verified', 'rejected', 'suspended'])('accepts the known status %s', (s) => {
    expect(updateOrganizationStatusSchema.parse({ status: s })).toEqual({ status: s });
  });

  it('rejects an unknown or missing status and drops unknown keys', () => {
    expect(updateOrganizationStatusSchema.safeParse({ status: 'approved' }).success).toBe(false);
    expect(updateOrganizationStatusSchema.safeParse({}).success).toBe(false);
    expect(updateOrganizationStatusSchema.parse({ status: 'verified', name: 'x' })).toEqual({
      status: 'verified',
    });
  });
});
