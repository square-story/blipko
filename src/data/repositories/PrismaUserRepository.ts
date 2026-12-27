import { Prisma, PrismaClient, User } from "@prisma/client";
import {
  IUserRepository,
  CreateUserDTO,
  UpdateUserDTO,
} from "../../domain/repositories/IUserRepository";
import { mergeTelegramUser } from "./mergeTelegramUser";

export class PrismaUserRepository implements IUserRepository {
  constructor(
    private readonly prisma: PrismaClient | Prisma.TransactionClient,
  ) {}

  async create(data: CreateUserDTO): Promise<User> {
    return this.prisma.user.create({
      data: {
        telegramId: data.telegramId ?? null,
        email: data.email ?? null,
        name: data.name ?? null,
      },
    });
  }

  async update(id: string, data: UpdateUserDTO): Promise<User> {
    return this.prisma.user.update({
      where: { id },
      data: {
        ...(data.telegramId !== undefined && { telegramId: data.telegramId }),
        ...(data.name !== undefined && { name: data.name }),
        ...(data.monthlyIncome !== undefined && {
          monthlyIncome: data.monthlyIncome,
        }),
        ...(data.timezone !== undefined && { timezone: data.timezone }),
        ...(data.hasOnboarded !== undefined && {
          hasOnboarded: data.hasOnboarded,
        }),
        ...(data.onboardingStep !== undefined && {
          onboardingStep: data.onboardingStep,
        }),
        ...(data.carryDecidedKey !== undefined && {
          carryDecidedKey: data.carryDecidedKey,
        }),
        ...(data.balanceAnchor !== undefined && {
          balanceAnchor: data.balanceAnchor,
        }),
        ...(data.balanceAnchorAt !== undefined && {
          balanceAnchorAt: data.balanceAnchorAt,
        }),
        ...(data.onboardingDraft !== undefined && {
          onboardingDraft:
            data.onboardingDraft === null
              ? Prisma.JsonNull
              : data.onboardingDraft,
        }),
        ...(data.notificationDosage !== undefined && {
          notificationDosage: data.notificationDosage,
        }),
      },
    });
  }

  async findByTelegramId(telegramId: string): Promise<User | null> {
    return this.prisma.user.findUnique({ where: { telegramId } });
  }

  async findById(id: string): Promise<User | null> {
    return this.prisma.user.findUnique({ where: { id } });
  }

  async findOnboardedWithTelegram(): Promise<User[]> {
    return this.prisma.user.findMany({
      where: {
        control: { isNot: { suspended: true } },
        hasOnboarded: true,
        telegramId: { not: null },
      },
    });
  }

  async claimCarryCycle(userId: string, cycleKey: string): Promise<boolean> {
    // `not: cycleKey` alone would skip rows where the column is still NULL —
    // SQL's <> is not true for NULL — which is every user who has never been
    // asked. The explicit OR puts them back in.
    const { count } = await this.prisma.user.updateMany({
      where: {
        id: userId,
        OR: [{ carryDecidedKey: null }, { carryDecidedKey: { not: cycleKey } }],
      },
      data: { carryDecidedKey: cycleKey },
    });
    return count === 1;
  }

  async linkTelegramByToken(
    token: string,
    telegramId: string,
  ): Promise<User | null> {
    const link = async (tx: Prisma.TransactionClient) => {
      const candidate = await tx.telegramLinkToken.findUnique({
        where: { token },
      });
      if (!candidate) return null;
      const webUserId = candidate.userId;
      // Serialize concurrent claims, and recheck the token after waiting.
      await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${webUserId}
        OR "telegramId" = ${telegramId} ORDER BY id FOR UPDATE`;
      const claimed = await tx.telegramLinkToken.deleteMany({
        where: { token, userId: webUserId, expiresAt: { gt: new Date() } },
      });
      if (!claimed.count) return null;

      const target = await tx.user.findUnique({
        where: { id: webUserId, control: { isNot: { suspended: true } } },
      });
      if (!target || (target.telegramId && target.telegramId !== telegramId))
        return null;
      const source = await tx.user.findUnique({ where: { telegramId } });
      if (source && source.id !== webUserId) {
        if (!(await mergeTelegramUser(tx, source.id, webUserId, telegramId)))
          return null;
      }

      // Budget setup has already committed. The extras screen (CSV import,
      // first expense) is optional, even if the browser never regains focus.
      return tx.user.update({
        where: { id: webUserId },
        data: {
          telegramId,
          ...(target.onboardingStep === "extras" && {
            hasOnboarded: true,
            onboardingStep: null,
          }),
        },
      });
    };
    return "$transaction" in this.prisma
      ? this.prisma.$transaction(link, { timeout: 30_000 })
      : link(this.prisma);
  }
}
