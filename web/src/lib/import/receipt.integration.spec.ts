import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { PrismaClient } from "@prisma/client";
import { parseCsv } from "./csv";
import { detectColumns, toTransactions } from "./statement";
import {
  commitImport,
  getLatestImportReceipt,
  previewImport,
  undoImport,
} from "@/lib/actions/import";

const session = vi.hoisted(() => ({ user: { id: "" } }));
vi.mock("@/auth", () => ({ auth: async () => session }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("@/lib/prisma", async () => {
  const { PrismaClient } = await import("@prisma/client");
  return { prisma: new PrismaClient() };
});

// Opt in with DATABASE_URL set to a migrated local Postgres instance.
describe.runIf(process.env.RUN_IMPORT_DB_TEST === "1")(
  "confirmed statement import",
  () => {
    const users: string[] = [];
    const db = new PrismaClient();
    beforeAll(async () => {
      const host = new URL(process.env.DATABASE_URL!).hostname;
      if (!["localhost", "127.0.0.1", "[::1]"].includes(host))
        throw new Error("Use a local database");
      for (let i = 0; i < 2; i++) {
        const user = await db.user.create({
          data: { name: "Import receipt test" },
        });
        users.push(user.id);
      }
      session.user.id = users[0]!;
    });
    afterAll(async () => {
      await db.user.deleteMany({ where: { id: { in: users } } });
      await db.$disconnect();
      await (await import("@/lib/prisma")).prisma.$disconnect();
    });
    it("writes a mixed statement once across concurrent retries and recovers the receipt after undo", async () => {
      const rows = parseCsv(
        "Date,Description,Debit,Credit,Category,Bucket,Source\n2026-12-02,Tea,120.50,,Food,NEEDS,TEXT\n2026-12-02,Salary,,5000,Salary,,Payroll",
      );
      const mapping = detectColumns(rows);
      expect(mapping).not.toBeNull();
      const { txns } = toTransactions(rows, mapping!);
      const payload = txns.map((txn) => ({
        txn,
        categoryId: null,
        incomeCategoryId: null,
      }));
      const batchId = randomUUID();
      const [first, retry] = await Promise.all([
        commitImport(payload, batchId),
        commitImport(payload, batchId),
      ]);
      expect(first).toEqual({
        success: true,
        batchId,
        expenses: 1,
        income: 1,
        undoneAt: null,
      });
      expect(retry).toEqual(first);
      const where = { userId: session.user.id, batchId, isDeleted: false };
      expect(await db.expense.count({ where })).toBe(1);
      expect(await db.income.count({ where })).toBe(1);
      expect(await getLatestImportReceipt()).toMatchObject({
        batchId,
        expenses: 1,
        income: 1,
      });
      const preview = await previewImport(txns);
      expect(preview).toMatchObject({
        success: true,
        rows: [
          { duplicate: true, include: false },
          { duplicate: true, include: false },
        ],
      });
      expect(await commitImport(payload.slice(1), batchId)).toMatchObject({
        success: false,
      });
      session.user.id = users[1]!;
      expect(await getLatestImportReceipt()).toBeNull();
      expect(await undoImport(batchId)).toMatchObject({ success: false });
      session.user.id = users[0]!;
      expect(await undoImport(batchId)).toEqual({ success: true, count: 2 });
      expect(await undoImport(batchId)).toEqual({ success: true, count: 0 });
      expect(await commitImport(payload, batchId)).toMatchObject({
        success: true,
        undoneAt: expect.any(Date),
      });
      expect(await db.expense.count({ where })).toBe(0);
      expect(await db.income.count({ where })).toBe(0);
    });
  },
);
