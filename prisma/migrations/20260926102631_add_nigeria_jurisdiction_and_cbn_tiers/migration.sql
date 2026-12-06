-- CreateEnum
CREATE TYPE "Jurisdiction" AS ENUM ('INDIA', 'NIGERIA');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "KycTier" ADD VALUE 'CBN_TIER_1';
ALTER TYPE "KycTier" ADD VALUE 'CBN_TIER_2';
ALTER TYPE "KycTier" ADD VALUE 'CBN_TIER_3';

-- AlterTable
ALTER TABLE "customers" ADD COLUMN     "jurisdiction" "Jurisdiction" NOT NULL DEFAULT 'INDIA';
