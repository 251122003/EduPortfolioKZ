import { type AwardPayloadSource, buildAiReviewPayload } from './ai-review.payload.js';

// FR-22: nothing but the event, place, award type and organization name reaches the model.
describe('buildAiReviewPayload', () => {
  const iin = '070101500123';
  const phone = '+77091234567';
  const fullName = 'Тестова Айгерим Ерлановна';
  const studentId = '0199a000-0000-7000-8000-000000000001';
  const documentNumber = 'DOC-SECRET-42';

  // A row carrying personal data, as if a careless query had selected it.
  const dirty = {
    iin,
    phone,
    fullName,
    studentId,
    documentNumber,
    student: { iin, phone, fullName, id: studentId },
    place: 2,
    type: 'diploma',
    event: {
      title: 'Олимпиада по математике',
      eventDate: new Date('2026-10-15T00:00:00.000Z'),
      level: 'regional',
      subject: 'mathematics',
      organization: { name: 'School 1', bin: '900000000001' },
      studentName: fullName,
    },
  } as unknown as AwardPayloadSource;

  it('contains exactly the allowed fields', () => {
    const payload = buildAiReviewPayload(dirty);
    expect(Object.keys(payload).sort()).toEqual(
      [
        'awardType',
        'eventDate',
        'eventLevel',
        'eventSubject',
        'eventTitle',
        'organizationName',
        'place',
      ].sort(),
    );
    expect(payload).toEqual({
      eventTitle: 'Олимпиада по математике',
      eventLevel: 'regional',
      eventSubject: 'mathematics',
      eventDate: '2026-10-15',
      place: 2,
      awardType: 'diploma',
      organizationName: 'School 1',
    });
  });

  it('never contains IIN, phone, full name, student id or document number', () => {
    const raw = JSON.stringify(buildAiReviewPayload(dirty));
    for (const secret of [
      iin,
      phone,
      phone.slice(1),
      fullName,
      'Айгерим',
      studentId,
      documentNumber,
    ]) {
      expect(raw).not.toContain(secret);
    }
    expect(raw).not.toContain('900000000001');
  });
});
