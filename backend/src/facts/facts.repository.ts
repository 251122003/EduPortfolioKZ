import { Injectable } from '@nestjs/common';
import type { FactTheme } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';

/** An active fact with the fields the home page shows. */
export interface ActiveFactRow {
  id: string;
  textRu: string;
  textKk: string;
  sourceName: string;
  sourceUrl: string;
  theme: FactTheme;
  createdAt: Date;
}

// facts as the public home page reads them (BE-34). Read only.
@Injectable()
export class FactsRepository {
  constructor(private readonly prisma: PrismaService) {}

  /** All active facts in rotation order: created_at, then id. */
  findActive(): Promise<ActiveFactRow[]> {
    return this.prisma.fact.findMany({
      where: { active: true },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      select: {
        id: true,
        textRu: true,
        textKk: true,
        sourceName: true,
        sourceUrl: true,
        theme: true,
        createdAt: true,
      },
    });
  }
}
