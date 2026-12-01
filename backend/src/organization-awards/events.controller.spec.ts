import { GUARDS_METADATA } from '@nestjs/common/constants.js';
import { ROLES_KEY } from '../auth/session/roles.decorator.js';
import { RolesGuard } from '../auth/session/roles.guard.js';
import { SessionGuard } from '../auth/session/session.guard.js';
import { EventsController } from './events.controller.js';
import { OrganizationAwardsController } from './organization-awards.controller.js';
import type { OrganizationAwardsService } from './organization-awards.service.js';

const user = { userId: 'user-1', role: 'organization' as const };

describe('UC-2 controllers', () => {
  const service = {
    createEvent: vi.fn().mockResolvedValue({ id: 'event-1' }),
    listEvents: vi.fn().mockResolvedValue({ events: [] }),
    createAward: vi.fn().mockResolvedValue({ id: 'award-1' }),
    listAwards: vi.fn().mockResolvedValue({ awards: [] }),
  };
  const events = new EventsController(
    service as unknown as OrganizationAwardsService,
  );
  const awards = new OrganizationAwardsController(
    service as unknown as OrganizationAwardsService,
  );

  it('passes the signed-in user and the validated data to the service', async () => {
    const event = {
      title: 'T',
      date: '2026-10-15',
      level: 'school' as const,
      subject: 'S',
    };
    await events.create(user, event);
    expect(service.createEvent).toHaveBeenCalledWith('user-1', event);

    await events.list(user);
    expect(service.listEvents).toHaveBeenCalledWith('user-1');

    const award = {
      iin: '080315600016',
      fullName: 'Name',
      phone: '+77010000001',
      type: 'diploma' as const,
      place: null,
      documentNumber: 'DOC-1',
    };
    await events.createAward(user, { id: 'event-1' }, award);
    expect(service.createAward).toHaveBeenCalledWith(
      'user-1',
      'event-1',
      award,
    );

    await awards.list(user);
    expect(service.listAwards).toHaveBeenCalledWith('user-1');
  });

  it.each([EventsController, OrganizationAwardsController])(
    '%o is protected by SessionGuard and RolesGuard and open only to organizations',
    (controller) => {
      expect(Reflect.getMetadata(GUARDS_METADATA, controller)).toEqual([
        SessionGuard,
        RolesGuard,
      ]);
      expect(Reflect.getMetadata(ROLES_KEY, controller)).toEqual([
        'organization',
      ]);
    },
  );
});
