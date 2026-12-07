import { Injectable } from '@nestjs/common';
import type {
  AiFlagStatus,
  AwardStatus,
  AwardType,
  EventLevel,
  Prisma,
} from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { DbClient } from '../prisma/transaction-runner.js';

/** An AI flag with the award data the admin needs. No student fields at all. */
export interface AdminAiFlagRow {
  id: string;
  score: Prisma.Decimal;
  reasons: Prisma.JsonValue;
  model: string | null;
  status: AiFlagStatus;
  createdAt: Date;
  award: {
    documentNumber: string;
    type: AwardType;
    place: number | null;
    status: AwardStatus;
    event: {
      title: string;
      eventDate: Date;
      level: EventLevel;
      organization: { name: string };
    };
  };
}

const flagSelect = {
  id: true,
  score: true,
  reasons: true,
  model: true,
  status: true,
  createdAt: true,
  award: {
    select: {
      documentNumber: true,
      type: true,
      place: true,
      status: true,
      event: {
        select: {
          title: true,
          eventDate: true,
          level: true,
          organization: { select: { name: true } },
        },
      },
    },
  },
} as const;

// ai_flags as the admin reviews them (BE-28, UC-5 step 4).
// It reads awards but has no method that writes them: reviewing a flag never changes the award (FR-23).
@Injectable()
export class AdminAiFlagsRepository {
  constructor(private readonly prisma: PrismaService) {}

  /** All flags. PostgreSQL sorts an enum in declaration order, so `open` comes first; then newest first. */
  listFlags(): Promise<AdminAiFlagRow[]> {
    return this.prisma.aiFlag.findMany({
      orderBy: [{ status: 'asc' }, { createdAt: 'desc' }, { id: 'desc' }],
      select: flagSelect,
    });
  }

  findById(id: string, db: DbClient = this.prisma): Promise<AdminAiFlagRow | null> {
    return db.aiFlag.findUnique({ where: { id }, select: flagSelect });
  }

  /**
   * Sets the decision only while the flag is still `open`, in one statement.
   * Returns false when another request reviewed it first.
   */
  async reviewIfOpen(
    id: string,
    status: 'confirmed' | 'dismissed',
    reviewedBy: string,
    db: DbClient = this.prisma,
  ): Promise<boolean> {
    const result = await db.aiFlag.updateMany({
      where: { id, status: 'open' },
      data: { status, reviewedBy },
    });
    return result.count > 0;
  }
}
