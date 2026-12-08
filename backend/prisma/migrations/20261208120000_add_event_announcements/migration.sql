-- AlterTable
ALTER TABLE "events" ADD COLUMN     "description" VARCHAR(2000),
ADD COLUMN     "registration_deadline" DATE,
ADD COLUMN     "registration_url" VARCHAR(2048),
ADD COLUMN     "show_in_announcements" BOOLEAN NOT NULL DEFAULT false;

-- CreateIndex
CREATE INDEX "events_show_in_announcements_event_date_idx" ON "events"("show_in_announcements", "event_date");

-- Added by hand (BE-32), Prisma cannot express this.

-- The registration link is an absolute HTTPS URL with a non-empty host and no whitespace.
-- The API checks the full URL (parsed, protocol https:, non-empty hostname); this is the backstop.
ALTER TABLE "events" ADD CONSTRAINT "events_registration_url_https"
  CHECK ("registration_url" IS NULL OR "registration_url" ~* '^https://[^/?#[:space:]]+([/?#][^[:space:]]*)?$');
