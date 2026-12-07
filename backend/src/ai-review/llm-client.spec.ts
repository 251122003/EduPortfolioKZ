import type { AiReviewPayload } from './ai-review.payload.js';
import { parseLlmAnswer } from './llm-answer.js';
import { createLlmClient } from './llm-client.js';
import { MockLlmClient } from './mock-llm-client.js';

const payload: AiReviewPayload = {
  eventTitle: 'Olympiad',
  eventLevel: 'school',
  eventSubject: 'physics',
  eventDate: '2026-10-15',
  place: 1,
  awardType: 'diploma',
  organizationName: 'School 1',
};

describe('createLlmClient', () => {
  it('uses the mock by default and for "mock"', () => {
    expect(createLlmClient({})).toBeInstanceOf(MockLlmClient);
    expect(createLlmClient({ LLM_PROVIDER: ' ' })).toBeInstanceOf(MockLlmClient);
    expect(createLlmClient({ LLM_PROVIDER: 'mock' })).toBeInstanceOf(MockLlmClient);
  });

  it('refuses a provider that does not exist yet', () => {
    expect(() => createLlmClient({ LLM_PROVIDER: 'openai' })).toThrow('not supported yet');
  });
});

describe('MockLlmClient', () => {
  it('gives the same valid low score every time', async () => {
    const client = new MockLlmClient();
    expect(client.model).toBe('mock');
    const signal = new AbortController().signal;
    const first = await client.assess(payload, signal);
    expect(await client.assess(payload, signal)).toEqual(first);
    expect(parseLlmAnswer(first)).toEqual({ score: 0.1, reasons: [] });
  });
});

describe('parseLlmAnswer', () => {
  it('accepts a valid answer', () => {
    expect(parseLlmAnswer({ score: 0.8, reasons: ['date looks odd'] })).toEqual({
      score: 0.8,
      reasons: ['date looks odd'],
    });
  });

  it.each([
    null,
    'flag it',
    { score: 1.5, reasons: [] },
    { score: -0.1, reasons: [] },
    { score: '0.5', reasons: [] },
    { score: 0.5 },
    { score: 0.5, reasons: ['a', 'b', 'c', 'd', 'e', 'f'] },
    { score: 0.5, reasons: ['x'.repeat(201)] },
  ])('rejects %j', (raw) => {
    expect(parseLlmAnswer(raw)).toBeNull();
  });
});
