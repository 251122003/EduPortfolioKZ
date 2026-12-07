-- CreateEnum
CREATE TYPE "guardian_relation" AS ENUM ('mother', 'father', 'guardian');

-- AlterTable
ALTER TABLE "students" ADD COLUMN     "guardian_full_name_encrypted" BYTEA,
ADD COLUMN     "guardian_relation" "guardian_relation";
