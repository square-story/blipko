import { Prisma, PrismaClient } from "@prisma/client";
import { IProcessedMessageRepository } from "../../domain/repositories/IProcessedMessageRepository";
import { IMessagingPlatform } from "../../application/interfaces/IMessagingPlatform";
import {
  TelegramReply,
  TelegramReplyQueue,
} from "../messaging/TelegramReplyQueue";

export class PrismaProcessedMessageRepository implements IProcessedMessageRepository<IMessagingPlatform> {
  constructor(private readonly prisma: PrismaClient) {}

  async isProcessed(messageId: string) {
    return !!(await this.prisma.processedMessage.findUnique({
      where: { messageId },
      select: { id: true },
    }));
  }

  // The unique insert waits for a concurrent delivery. If its transaction
  // rolls back the waiter can take over, even after a process crash.
  async processOnce<T>(
    messageId: string,
    telegramId: string,
    expectedUserId: string | undefined,
    apply: (
      tx: Prisma.TransactionClient,
      replies: IMessagingPlatform,
    ) => Promise<T>,
  ): Promise<T | undefined> {
    return this.prisma.$transaction(
      async (tx) => {
        const { count } = await tx.processedMessage.createMany({
          data: [{ messageId }],
          skipDuplicates: true,
        });
        if (!count) return undefined;
        if (expectedUserId) {
          // The chat may have been unlinked while the parser was running.
          const [owner] = await tx.$queryRaw<{ id: string }[]>`
          SELECT id FROM "User" WHERE "telegramId" = ${telegramId}
          AND NOT EXISTS (SELECT 1 FROM "AccountControl" WHERE "userId" = "User".id AND suspended)
          FOR UPDATE`;
          if (owner?.id !== expectedUserId) return undefined;
        }
        const queue = new TelegramReplyQueue();
        const result = await apply(tx, queue);
        if (queue.replies.length) {
          const ownerId =
            expectedUserId ??
            (
              await tx.user.findUnique({
                where: { telegramId },
                select: { id: true },
              })
            )?.id;
          await tx.processedMessage.update({
            where: { messageId },
            data: {
              userId: ownerId ?? null,
              replies: queue.replies as unknown as Prisma.InputJsonValue,
            },
          });
        }
        return result;
      },
      { timeout: 45_000 },
    );
  }

  // Flush one reply per commit. Concurrent retries serialize on the receipt,
  // and a failed send only retries that reply, never the financial operation.
  async deliverPending(
    messageId: string,
    service: IMessagingPlatform,
  ): Promise<void> {
    let more = true;
    while (more) {
      more = await this.prisma.$transaction(
        async (tx) => {
          const [row] = await tx.$queryRaw<
            { userId: string | null; replies: TelegramReply[] }[]
          >`
          SELECT "userId", "replies" FROM "ProcessedMessage"
          WHERE "messageId" = ${messageId} AND "replies" IS NOT NULL FOR UPDATE`;
          if (!row) return false;
          const [reply, ...rest] = row.replies;
          if (!reply) return false;
          const { to, body, editId, rows, opts, reference } = reply;
          const owner =
            row.userId &&
            (await tx.user.findUnique({
              where: { id: row.userId },
              select: {
                telegramId: true,
                control: { select: { suspended: true } },
              },
            }));
          if (
            row.userId &&
            (!owner || owner.control?.suspended || owner.telegramId !== to)
          ) {
            // Never send a pending financial reply to a disconnected chat.
            rest.length = 0;
          } else if (editId) {
            await service.editInteractiveMessage?.(
              to,
              editId,
              body,
              rows ?? [],
            );
          } else if (rows) {
            const id = await service.sendInteractiveMessage(
              to,
              body,
              rows,
              opts,
            );
            if (reference && row.userId && id) {
              const where = {
                userId: row.userId,
                confirmationMessageId: reference,
              };
              const data = { confirmationMessageId: id };
              await tx.expense.updateMany({ where, data });
              await tx.income.updateMany({ where, data });
            }
          } else {
            await service.sendMessage({ to, body });
          }
          await tx.processedMessage.update({
            where: { messageId },
            data: rest.length
              ? { replies: rest as unknown as Prisma.InputJsonValue }
              : { replies: Prisma.DbNull, userId: null },
          });
          return rest.length > 0;
        },
        { timeout: 15_000 },
      );
    }
  }
}
