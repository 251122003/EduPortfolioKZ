-- CreateEnum
CREATE TYPE "fact_theme" AS ENUM ('history', 'science', 'world', 'kazakhstan', 'school', 'university', 'books');

-- CreateTable
CREATE TABLE "facts" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "text_ru" VARCHAR(500) NOT NULL,
    "text_kk" VARCHAR(500) NOT NULL,
    "source_name" VARCHAR(100) NOT NULL,
    "source_url" VARCHAR(2048) NOT NULL,
    "theme" "fact_theme" NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "facts_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "facts_active_created_at_id_idx" ON "facts"("active", "created_at", "id");

-- Added by hand (BE-34), Prisma cannot express these.

-- Texts 1-500 and source name 1-100 characters, not blank; the source is an https link only.
ALTER TABLE "facts" ADD CONSTRAINT "facts_text_ru_length"     CHECK (length(btrim(text_ru)) BETWEEN 1 AND 500);
ALTER TABLE "facts" ADD CONSTRAINT "facts_text_kk_length"     CHECK (length(btrim(text_kk)) BETWEEN 1 AND 500);
ALTER TABLE "facts" ADD CONSTRAINT "facts_source_name_length" CHECK (length(btrim(source_name)) BETWEEN 1 AND 100);
ALTER TABLE "facts" ADD CONSTRAINT "facts_source_url_https"   CHECK (source_url LIKE 'https://%');
