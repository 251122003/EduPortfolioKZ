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
  it('accepts a valid event', () => {
    expect(createEventSchema.parse({ ...event, title: ' Olympiad ' })).toEqual(event);
  });

  it.each([
    ['a date in another format', { date: '15.10.2026' }],
    ['a day that does not exist', { date: '2026-02-30' }],
    ['an unknown level', { level: 'city' }],
    ['an empty title', { title: ' ' }],
    ['a too long subject', { subject: 'x'.repeat(101) }],
  ])('rejects %s', (_, change) => {
    expect(createEventSchema.safeParse({ ...event, ...change }).success).toBe(false);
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
