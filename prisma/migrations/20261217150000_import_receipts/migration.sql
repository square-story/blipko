CREATE TABLE "ImportReceipt" (
    "userId" TEXT NOT NULL,
    "batchId" TEXT NOT NULL,
    "payloadHash" TEXT NOT NULL,
    "expenses" INTEGER NOT NULL,
    "income" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "undoneAt" TIMESTAMP(3),
    PRIMARY KEY ("userId", "batchId"),
    FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "ImportReceipt_userId_createdAt_idx" ON "ImportReceipt"("userId", "createdAt");
