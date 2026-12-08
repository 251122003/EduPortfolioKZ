import { Controller, Get } from '@nestjs/common';
import { AnnouncementsService } from './announcements.service.js';
import type { AnnouncementsResponse } from './organization-awards.types.js';

// BE-32: public announcements of upcoming competitions, no session.
// The global per-IP limit applies (RATE_LIMIT_DEFAULT, NFR-7). No params or body to validate.
@Controller('announcements')
export class AnnouncementsController {
  constructor(private readonly announcements: AnnouncementsService) {}

  @Get()
  list(): Promise<AnnouncementsResponse> {
    return this.announcements.list();
  }
}
