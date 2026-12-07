import { GUARDS_METADATA } from '@nestjs/common/constants.js';
import { ROLES_KEY } from '../auth/session/roles.decorator.js';
import { RolesGuard } from '../auth/session/roles.guard.js';
import { SessionGuard } from '../auth/session/session.guard.js';
import { MeShareLinksController } from './me-share-links.controller.js';
import type { ShareLinksService } from './share-links.service.js';
import { VerificationController } from './verification.controller.js';

const user = { userId: 'user-1', role: 'student' as const };

describe('UC-3 controllers', () => {
  const service = {
    create: vi.fn().mockResolvedValue({ id: 'link-1' }),
    list: vi.fn().mockResolvedValue({ links: [] }),
    revoke: vi.fn().mockResolvedValue(undefined),
    verify: vi.fn().mockResolvedValue({ studentName: 'x', expiresAt: 'y', awards: [] }),
  };
  const me = new MeShareLinksController(service as unknown as ShareLinksService);
  const verification = new VerificationController(service as unknown as ShareLinksService);

  it('passes the signed-in user and the validated data to the service', async () => {
    const body = { awardIds: ['award-1'], expiresInDays: 30 };
    await me.create(user, body);
    expect(service.create).toHaveBeenCalledWith('user-1', body);
    await me.list(user);
    expect(service.list).toHaveBeenCalledWith('user-1');
    await me.revoke(user, { id: 'link-1' });
    expect(service.revoke).toHaveBeenCalledWith('user-1', 'link-1');
    await verification.verify({ token: 'tok' });
    expect(service.verify).toHaveBeenCalledWith('tok');
  });

  it('opens /me/share-links only to signed-in students', () => {
    expect(Reflect.getMetadata(GUARDS_METADATA, MeShareLinksController)).toEqual([
      SessionGuard,
      RolesGuard,
    ]);
    expect(Reflect.getMetadata(ROLES_KEY, MeShareLinksController)).toEqual(['student']);
  });

  it('keeps /v/:token public and puts the strict rate limit on it', () => {
    expect(Reflect.getMetadata(GUARDS_METADATA, VerificationController)).toBeUndefined();
    const handler: unknown = Object.getOwnPropertyDescriptor(
      VerificationController.prototype,
      'verify',
    )?.value;
    const keys = Reflect.getMetadataKeys(handler as object).map(String);
    expect(keys.some((key) => key.startsWith('THROTTLER:LIMIT'))).toBe(true);
  });
});
