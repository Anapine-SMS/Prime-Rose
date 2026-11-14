ALTER TABLE "ReportCardConfig" ALTER COLUMN "showWatermark" SET DEFAULT true;
UPDATE "ReportCardConfig" SET "showWatermark" = true WHERE NOT "showWatermark";
