-- DropIndex
DROP INDEX "Expense_confirmationMessageId_key";

-- DropIndex
DROP INDEX "Income_confirmationMessageId_key";

-- AlterTable
ALTER TABLE "ProcessedMessage" ADD COLUMN     "replies" JSONB,
ADD COLUMN     "userId" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "Expense_userId_confirmationMessageId_key" ON "Expense"("userId", "confirmationMessageId");

-- CreateIndex
CREATE UNIQUE INDEX "Income_userId_confirmationMessageId_key" ON "Income"("userId", "confirmationMessageId");

-- CreateIndex
CREATE INDEX "ProcessedMessage_userId_idx" ON "ProcessedMessage"("userId");

-- AddForeignKey
ALTER TABLE "ProcessedMessage" ADD CONSTRAINT "ProcessedMessage_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
