import {
  awardIdParamsSchema,
  createAwardSchema,
  createEventSchema,
  eventIdParamsSchema,
  updateAwardSchema,
} from './organization-awards.contracts.js';

// Synthetic IIN with a valid check digit (belongs to nobody).
const award = {
  iin: '0803 1560 0016',
  fullName: '  Сейтқали Аружан ',
  phone: '8 (701) 000-00-01',
  type: 'diploma',
  place: 2,
  documentNumber: ' DOC-1 ',
};

const event = {
  title: 'Olympiad',
  date: '2026-10-15',
  level: 'regional',
  subject: 'mathematics',
};

describe('createAwardSchema', () => {
  it('normalizes IIN and phone and trims text', () => {
    expect(createAwardSchema.parse(award)).toEqual({
      iin: '080315600016',
      fullName: 'Сейтқали Аружан',
      phone: '+77010000001',
      type: 'diploma',
      place: 2,
      documentNumber: 'DOC-1',
    });
  });

  it('fills place with null when it is absent', () => {
    const { place: _, ...withoutPlace } = award;
    expect(createAwardSchema.parse(withoutPlace).place).toBeNull();
    expect(createAwardSchema.parse({ ...award, place: null }).place).toBeNull();
  });

  it.each([
    ['a wrong check digit', { iin: '080315600017' }],
    ['an impossible birth date', { iin: '081315600016' }],
    ['a short IIN', { iin: '12345' }],
    ['a non-mobile phone', { phone: '+7 627 000 00 01' }],
    ['a short phone', { phone: '701 000' }],
    ['an empty name', { fullName: '   ' }],
    ['an unknown type', { type: 'medal' }],
    ['place 0', { place: 0 }],
    ['a fractional place', { place: 1.5 }],
    ['an empty document number', { documentNumber: '  ' }],
    ['a too long document number', { documentNumber: 'x'.repeat(101) }],
  ])('rejects %s', (_, change) => {
    expect(createAwardSchema.safeParse({ ...award, ...change }).success).toBe(false);
  });

  it('rejects a missing field', () => {
    const { iin: _, ...withoutIin } = award;
    expect(createAwardSchema.safeParse(withoutIin).success).toBe(false);
  });
});

describe('createEventSchema', () => {
  it('accepts the old body with only title, date, level and subject', () => {
    const parsed = createEventSchema.parse({ ...event, title: ' Olympiad ' });
    expect(parsed).toStrictEqual({ ...event, showInAnnouncements: false });
  });

  it('accepts all announcement fields and trims text', () => {
    expect(
      createEventSchema.parse({
        ...event,
        description: '  City round for grades 9-11 ',
        registrationUrl: ' https://olymp.kz/register?round=1 ',
        registrationDeadline: '2026-10-01',
        showInAnnouncements: true,
      }),
    ).toStrictEqual({
      ...event,
      description: 'City round for grades 9-11',
      registrationUrl: 'https://olymp.kz/register?round=1',
      registrationDeadline: '2026-10-01',
      showInAnnouncements: true,
    });
  });

  it.each([
    'HTTPS://olymp.kz',
    'https://olymp.kz',
    'https://olymp.kz:8443/reg#form',
    'https://127.0.0.1/reg',
  ])('accepts the registration link %s', (registrationUrl) => {
    expect(createEventSchema.safeParse({ ...event, registrationUrl }).success).toBe(true);
  });

  it('accepts a registration link of exactly 2048 characters', () => {
    const prefix = 'https://olymp.kz/';
    const registrationUrl = prefix + 'a'.repeat(2048 - prefix.length);
    expect(createEventSchema.safeParse({ ...event, registrationUrl }).success).toBe(true);
  });

  it.each([
    ['an HTTP link', 'http://olymp.kz/reg'],
    ['https:// without a host', 'https://'],
    ['an empty host before the path', 'https:///olymp.kz'],
    ['a port without a host', 'https://:443/reg'],
    ['a query without a host', 'https://?x=1'],
    ['a space inside', 'https://olymp .kz'],
    ['another scheme', 'ftp://olymp.kz'],
    ['a javascript link', 'javascript:alert(1)'],
    ['a link without a scheme', 'olymp.kz'],
    ['a too long link', 'https://olymp.kz/' + 'a'.repeat(2048)],
  ])('rejects %s in registrationUrl', (_, registrationUrl) => {
    const result = createEventSchema.safeParse({ ...event, registrationUrl });
    expect(result.success).toBe(false);
    expect(result.error?.issues.map((issue) => issue.path.join('.'))).toEqual(['registrationUrl']);
  });

  it.each([
    ['a date in another format', { date: '15.10.2026' }, 'date'],
    ['a day that does not exist', { date: '2026-02-30' }, 'date'],
    ['an unknown level', { level: 'city' }, 'level'],
    ['an empty title', { title: ' ' }, 'title'],
    ['a too long subject', { subject: 'x'.repeat(101) }, 'subject'],
    ['an empty description', { description: '   ' }, 'description'],
    ['a too long description', { description: 'x'.repeat(2001) }, 'description'],
    ['a deadline day that does not exist', { registrationDeadline: '2026-02-30' }, 'registrationDeadline'],
    ['a deadline in another format', { registrationDeadline: '15.10.2026' }, 'registrationDeadline'],
    ['the string "false" instead of a boolean', { showInAnnouncements: 'false' }, 'showInAnnouncements'],
    ['a number instead of a boolean', { showInAnnouncements: 1 }, 'showInAnnouncements'],
  ])('rejects %s', (_, change, field) => {
    const result = createEventSchema.safeParse({ ...event, ...change });
    expect(result.success).toBe(false);
    expect(result.error?.issues.map((issue) => issue.path.join('.'))).toEqual([field]);
  });
});

describe('eventIdParamsSchema and awardIdParamsSchema', () => {
  it.each([eventIdParamsSchema, awardIdParamsSchema])(
    'accepts a UUID and rejects anything else',
    (schema) => {
      expect(schema.safeParse({ id: '019a6f2e-1c2b-7d3e-8f40-123456789abc' }).success).toBe(true);
      expect(schema.safeParse({ id: '42' }).success).toBe(false);
    },
  );
});

describe('updateAwardSchema', () => {
  it('accepts any one field and trims text', () => {
    expect(updateAwardSchema.parse({ place: 3 })).toEqual({ place: 3 });
    expect(updateAwardSchema.parse({ place: null })).toEqual({ place: null });
    expect(updateAwardSchema.parse({ documentNumber: ' DOC-2 ' })).toEqual({
      documentNumber: 'DOC-2',
    });
    expect(updateAwardSchema.parse({ eventTitle: ' Olympiad 2 ' })).toEqual({
      eventTitle: 'Olympiad 2',
    });
  });

  it('accepts all three fields together', () => {
    expect(
      updateAwardSchema.parse({ place: 1, documentNumber: 'DOC-2', eventTitle: 'Olympiad' }),
    ).toEqual({ place: 1, documentNumber: 'DOC-2', eventTitle: 'Olympiad' });
  });

  it('rejects an empty body', () => {
    expect(updateAwardSchema.safeParse({}).success).toBe(false);
  });

  it.each([
    ['iin', { place: 1, iin: '080315600016' }],
    ['phone', { place: 1, phone: '+77010000001' }],
    ['fullName', { place: 1, fullName: 'Другой Человек' }],
    ['type', { place: 1, type: 'certificate' }],
    ['status', { status: 'active' }],
  ])('rejects the unknown field %s', (_, body) => {
    expect(updateAwardSchema.safeParse(body).success).toBe(false);
  });

  it.each([
    ['place 0', { place: 0 }],
    ['a negative place', { place: -1 }],
    ['a fractional place', { place: 1.5 }],
    ['a place as text', { place: '1' }],
    ['a place above SMALLINT', { place: 32768 }],
    ['an empty document number', { documentNumber: '  ' }],
    ['a too long document number', { documentNumber: 'x'.repeat(101) }],
    ['a null document number', { documentNumber: null }],
    ['an empty event title', { eventTitle: ' ' }],
    ['a too long event title', { eventTitle: 'x'.repeat(256) }],
  ])('rejects %s', (_, body) => {
    expect(updateAwardSchema.safeParse(body).success).toBe(false);
  });
});
