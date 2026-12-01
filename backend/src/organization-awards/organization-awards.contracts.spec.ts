import {
  createAwardSchema,
  createEventSchema,
  eventIdParamsSchema,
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
    expect(createAwardSchema.safeParse({ ...award, ...change }).success).toBe(
      false,
    );
  });

  it('rejects a missing field', () => {
    const { iin: _, ...withoutIin } = award;
    expect(createAwardSchema.safeParse(withoutIin).success).toBe(false);
  });
});

describe('createEventSchema', () => {
  it('accepts a valid event', () => {
    expect(createEventSchema.parse({ ...event, title: ' Olympiad ' })).toEqual(
      event,
    );
  });

  it.each([
    ['a date in another format', { date: '15.10.2026' }],
    ['a day that does not exist', { date: '2026-02-30' }],
    ['an unknown level', { level: 'city' }],
    ['an empty title', { title: ' ' }],
    ['a too long subject', { subject: 'x'.repeat(101) }],
  ])('rejects %s', (_, change) => {
    expect(createEventSchema.safeParse({ ...event, ...change }).success).toBe(
      false,
    );
  });
});

describe('eventIdParamsSchema', () => {
  it('accepts a UUID and rejects anything else', () => {
    expect(
      eventIdParamsSchema.safeParse({
        id: '019a6f2e-1c2b-7d3e-8f40-123456789abc',
      }).success,
    ).toBe(true);
    expect(eventIdParamsSchema.safeParse({ id: '42' }).success).toBe(false);
  });
});
