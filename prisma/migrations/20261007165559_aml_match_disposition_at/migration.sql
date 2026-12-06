-- AlterTable
ALTER TABLE "aml_match_details" ADD COLUMN     "disposition_at" TIMESTAMP(3);

-- CreateIndex
CREATE INDEX "idx_aml_match_disposition_created" ON "aml_match_details"("disposition", "created_at" DESC);
