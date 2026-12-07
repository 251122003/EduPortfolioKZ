import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';

// Per-IP rate limits (BE-15). The limits are lowered here; other e2e files run with high ones.
// Every request comes from the test runner, so the client IP is set with X-Forwarded-For,
// the way the Render proxy does it ('trust proxy' = 1 in configureApp).
const TOO_MANY = {
  error: { code: 'TOO_MANY_REQUESTS', message: 'Too many requests, try again later' },
};

describe('Rate limits (e2e)', () => {
  let app: NestExpressApplication;

  beforeAll(async () => {
    vi.stubEnv('RATE_LIMIT_DEFAULT', '5');
    vi.stubEnv('RATE_LIMIT_STRICT', '3');
    vi.stubEnv('RATE_LIMIT_SMS', '2');
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication<NestExpressApplication>();
    configureApp(app);
    await app.init();
  });

  afterAll(async () => {
    await app.close();
    vi.unstubAllEnvs();
  });

  // An empty body gets 422 from validation; the guard runs first, so no database work is done.
  function login(ip: string): request.Test {
    return request(app.getHttpServer()).post('/api/auth/login').set('X-Forwarded-For', ip).send({});
  }

  it('answers 429 TOO_MANY_REQUESTS with Retry-After after 3 logins from one IP', async () => {
    for (let i = 0; i < 3; i++) {
      await login('203.0.113.1').expect(422);
    }
    const blocked = await login('203.0.113.1').expect(429);
    expect(blocked.body).toEqual(TOO_MANY);
    expect(Number(blocked.headers['retry-after'])).toBeGreaterThan(0);
  });

  it('counts every IP from X-Forwarded-For separately', async () => {
    await login('203.0.113.2').expect(422);
  });

  it('applies the strict limit to organization registration', async () => {
    const registerOrganization = (): request.Test =>
      request(app.getHttpServer())
        .post('/api/organizations')
        .set('X-Forwarded-For', '203.0.113.5')
        .send({});
    for (let i = 0; i < 3; i++) {
      await registerOrganization().expect(422);
    }
    const blocked = await registerOrganization().expect(429);
    expect(blocked.body).toEqual(TOO_MANY);
    expect(Number(blocked.headers['retry-after'])).toBeGreaterThan(0);
  });

  it('applies the strict limit to public verification', async () => {
    // An unknown token gets 404 from the database lookup; the 4th request is blocked.
    const verify = (): request.Test =>
      request(app.getHttpServer())
        .get('/api/v/unknown-token-for-rate-limit')
        .set('X-Forwarded-For', '203.0.113.6');
    for (let i = 0; i < 3; i++) {
      await verify().expect(404);
    }
    const blocked = await verify().expect(429);
    expect(blocked.body).toEqual(TOO_MANY);
    expect(Number(blocked.headers['retry-after'])).toBeGreaterThan(0);
  });

  it('limits the SMS routes to 2 requests per IP', async () => {
    const resend = (): request.Test =>
      request(app.getHttpServer())
        .post('/api/auth/resend-otp')
        .set('X-Forwarded-For', '203.0.113.3')
        .send({});
    await resend().expect(422);
    await resend().expect(422);
    const blocked = await resend().expect(429);
    expect(blocked.body).toEqual(TOO_MANY);
  });

  it('applies the default limit to every other route', async () => {
    const health = (): request.Test =>
      request(app.getHttpServer()).get('/api/health').set('X-Forwarded-For', '203.0.113.4');
    for (let i = 0; i < 5; i++) {
      await health().expect(200);
    }
    const blocked = await health().expect(429);
    expect(blocked.body).toEqual(TOO_MANY);
  });
});
