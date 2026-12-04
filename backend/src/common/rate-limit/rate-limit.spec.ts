import { loadRateLimits } from './rate-limit.js';

describe('loadRateLimits', () => {
  it('uses 60 / 10 / 5 when nothing is set', () => {
    expect(loadRateLimits({})).toEqual({ default: 60, strict: 10, sms: 5 });
  });

  it('treats empty values as not set', () => {
    expect(loadRateLimits({ RATE_LIMIT_STRICT: '' })).toEqual({ default: 60, strict: 10, sms: 5 });
  });

  it('reads the limits from the environment', () => {
    expect(
      loadRateLimits({ RATE_LIMIT_DEFAULT: '100', RATE_LIMIT_STRICT: '3', RATE_LIMIT_SMS: '2' }),
    ).toEqual({ default: 100, strict: 3, sms: 2 });
  });

  it.each(['0', '-1', '1.5', 'abc'])('refuses RATE_LIMIT_DEFAULT=%s', (value) => {
    expect(() => loadRateLimits({ RATE_LIMIT_DEFAULT: value })).toThrow(/RATE_LIMIT_/);
  });
});
