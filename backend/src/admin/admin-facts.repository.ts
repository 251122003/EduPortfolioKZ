import { Injectable } from '@nestjs/common';
import type { FactTheme } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { DbClient } from '../prisma/transaction-runner.js';

export interface AdminFactRow {
  id: string;
  textRu: string;
  textKk: string;
  sourceName: string;
  sourceUrl: string;
  theme: FactTheme;
  active: boolean;
  createdAt: Date;
}

export interface FactData {
  textRu: string;
  textKk: string;
  sourceName: string;
  sourceUrl: string;
  theme: FactTheme;
  active: boolean;
}

const factSelect = {
  id: true,
  textRu: true,
  textKk: true,
  sourceName: true,
  sourceUrl: true,
  theme: true,
  active: true,
  createdAt: true,
} as const;

// facts as the admin manages them (BE-34). Facts are never deleted: the admin turns one off.
@Injectable()
export class AdminFactsRepository {
  constructor(private readonly prisma: PrismaService) {}

  /** All facts, newest first. */
  listFacts(): Promise<AdminFactRow[]> {
    return this.prisma.fact.findMany({
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      select: factSelect,
    });
  }

  findById(id: string, db: DbClient = this.prisma): Promise<AdminFactRow | null> {
    return db.fact.findUnique({ where: { id }, select: factSelect });
  }

  create(data: FactData, db: DbClient = this.prisma): Promise<AdminFactRow> {
    return db.fact.create({ data, select: factSelect });
  }

  update(id: string, data: Partial<FactData>, db: DbClient = this.prisma): Promise<AdminFactRow> {
    return db.fact.update({ where: { id }, data, select: factSelect });
  }
}
