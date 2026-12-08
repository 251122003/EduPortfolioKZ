import { type MiddlewareConsumer, Module, type NestModule } from '@nestjs/common';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import cookieParser from 'cookie-parser';
import { AdminModule } from './admin/admin.module.js';
import { AiReviewModule } from './ai-review/ai-review.module.js';
import { AuthModule } from './auth/auth.module.js';
import { AwardsModule } from './awards/awards.module.js';
import { ChangeRequestsModule } from './change-requests/change-requests.module.js';
import { AllExceptionsFilter } from './common/errors/all-exceptions.filter.js';
import { IdentityModule } from './common/identity/identity.module.js';
import { loadRateLimits, RATE_LIMIT_TTL_MS } from './common/rate-limit/rate-limit.js';
import { FactsModule } from './facts/facts.module.js';
import { HealthModule } from './health/health.module.js';
import { OrganizationAwardsModule } from './organization-awards/organization-awards.module.js';
import { OrganizationsModule } from './organizations/organizations.module.js';
import { PrismaModule } from './prisma/prisma.module.js';
import { ShareLinksModule } from './share-links/share-links.module.js';

// Root module: connects the feature modules. New modules (auth, awards, ...) are added to imports.
// The global filter and the cookie parser are registered here (not in main.ts),
// so e2e tests built from AppModule get them too.
@Module({
  imports: [
    // Per-IP limit on every route; stricter ones are set on auth routes (common/rate-limit).
    ThrottlerModule.forRoot({
      throttlers: [{ ttl: RATE_LIMIT_TTL_MS, limit: () => loadRateLimits().default }],
      errorMessage: 'Too many requests, try again later',
    }),
    PrismaModule,
    IdentityModule,
    HealthModule,
    AuthModule,
    AwardsModule,
    OrganizationAwardsModule,
    AdminModule,
    OrganizationsModule,
    ShareLinksModule,
    ChangeRequestsModule,
    AiReviewModule,
    FactsModule,
  ],
  providers: [
    { provide: APP_FILTER, useClass: AllExceptionsFilter },
    { provide: APP_GUARD, useClass: ThrottlerGuard },
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    // Fills req.cookies; SessionGuard reads the session cookie from it.
    consumer.apply(cookieParser()).forRoutes('{*path}');
  }
}
