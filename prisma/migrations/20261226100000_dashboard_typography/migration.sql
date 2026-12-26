-- Preserve the preference on databases that tried the earlier appearance branch.
ALTER TABLE "User"
    ADD COLUMN IF NOT EXISTS "openMono" BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN "dashboardFontSize" INTEGER NOT NULL DEFAULT 100;
