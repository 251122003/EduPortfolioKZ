import {
  organizationIdParamsSchema,
  registerOrganizationSchema,
} from './organizations.contracts.js';

const valid = {
  name: '  Test School  ',
  bin: '900000000001',
  type: 'school',
  contact: 'Иванова А., завуч',
  email: '  Staff@School.TEST ',
  password: 'Correct-Horse-1',
};

function fails(overrides: Record<string, unknown>): boolean {
  return !registerOrganizationSchema.safeParse({ ...valid, ...overrides }).success;
}

describe('registerOrganizationSchema', () => {
  it('accepts a valid body, trims the name and lower-cases the email', () => {
    const parsed = registerOrganizationSchema.parse({ ...valid, extra: 'dropped' });
    expect(parsed).toEqual({
      name: 'Test School',
      bin: '900000000001',
      type: 'school',
      contact: 'Иванова А., завуч',
      email: 'staff@school.test',
      password: 'Correct-Horse-1',
    });
  });

  it('accepts every organization type', () => {
    for (const type of ['school', 'university', 'organizer', 'other']) {
      expect(fails({ type })).toBe(false);
    }
  });

  it('rejects a BIN that is not exactly 12 digits', () => {
    for (const bin of ['90000000000', '9000000000011', '90000000000A', '900000 00001', '', 12]) {
      expect(fails({ bin })).toBe(true);
    }
  });

  it('rejects an unknown type, a bad email and an empty name', () => {
    expect(fails({ type: 'education_center' })).toBe(true);
    expect(fails({ email: 'not-an-email' })).toBe(true);
    expect(fails({ name: '   ' })).toBe(true);
  });

  it('rejects an empty or short password', () => {
    expect(fails({ password: '' })).toBe(true);
    expect(fails({ password: '1234567' })).toBe(true);
  });

  it('rejects a contact that holds a phone number', () => {
    expect(fails({ contact: '+7 701 000 00 01' })).toBe(true);
    expect(fails({ contact: 'ул. Абая 150, каб. 12' })).toBe(false);
    expect(fails({ contact: '' })).toBe(true);
  });
});

describe('organizationIdParamsSchema', () => {
  it('accepts a UUID and refuses anything else', () => {
    const id = '0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b';
    expect(organizationIdParamsSchema.parse({ id })).toEqual({ id });
    expect(organizationIdParamsSchema.safeParse({ id: 'not-a-uuid' }).success).toBe(false);
    expect(organizationIdParamsSchema.safeParse({}).success).toBe(false);
  });
});
