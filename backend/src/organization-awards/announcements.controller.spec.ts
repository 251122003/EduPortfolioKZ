import { GUARDS_METADATA } from '@nestjs/common/constants.js';
import { AnnouncementsController } from './announcements.controller.js';
import type { AnnouncementsService } from './announcements.service.js';

describe('AnnouncementsController', () => {
  const service = { list: vi.fn().mockResolvedValue({ announcements: [] }) };
  const controller = new AnnouncementsController(service as unknown as AnnouncementsService);

  it('only delegates to the service', async () => {
    await expect(controller.list()).resolves.toEqual({ announcements: [] });
    expect(service.list).toHaveBeenCalledWith();
  });

  it('is public: no session or role guard on the class or the method', () => {
    expect(Reflect.getMetadata(GUARDS_METADATA, AnnouncementsController)).toBeUndefined();
    // Nest keeps method guards on the method function itself.
    const method: unknown = Object.getOwnPropertyDescriptor(
      AnnouncementsController.prototype,
      'list',
    )?.value;
    expect(typeof method).toBe('function');
    expect(Reflect.getMetadata(GUARDS_METADATA, method as object)).toBeUndefined();
  });
});
