-- AlterTable
ALTER TABLE "change_requests" ADD COLUMN     "payload_encrypted" BYTEA;

-- Added by hand (BE-26), Prisma cannot express these.

-- UC-4: at most one pending change request per award; a parallel second request fails here.
CREATE UNIQUE INDEX "change_requests_one_pending_per_award" ON "change_requests" ("award_id") WHERE "status" = 'pending';

-- A pending change of IIN must carry its encrypted payload; it is cleared after the decision.
ALTER TABLE "change_requests" ADD CONSTRAINT "cr_change_iin_needs_payload"
  CHECK ("type" <> 'change_iin' OR "status" <> 'pending' OR "payload_encrypted" IS NOT NULL);
