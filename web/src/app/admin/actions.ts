"use server";

import { Prisma } from "@prisma/client";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { requireOwner } from "@/lib/admin";
import { prisma } from "@/lib/prisma";

const reason = z.string().trim().min(3).max(160);
const limit = z
  .string()
  .regex(/^\d+$/)
  .transform(Number)
  .pipe(z.number().int().max(10000));
const account = z.object({
  targetId: z.string().min(1).max(100),
  reason,
  action: z.enum(["suspend", "reactivate", "disconnect", "allowance", "reset"]),
});
const settings = z.object({
  reason,
  dailyLimit: z.union([z.literal("").transform(() => null), limit]),
  budgetUsd: z.union([
    z.literal("").transform(() => null),
    z.coerce.number().positive().max(1000000),
  ]),
  voice: z.literal("on").optional().transform(Boolean),
  reminders: z.literal("on").optional().transform(Boolean),
});

export async function changeAccount(data: FormData) {
  const actorId = await requireOwner();
  const parsed = account.safeParse(Object.fromEntries(data));
  if (!parsed.success)
    return "Check the action and enter a reason (3–160 characters).";
  const { action, targetId, reason } = parsed.data;
  if (targetId === actorId && (action === "suspend" || action === "disconnect"))
    return "You cannot suspend or disconnect the admin account.";
  const allowance = limit.safeParse(data.get("limit"));
  if (action === "allowance" && !allowance.success)
    return "Enter a whole number from 0 to 10,000.";
  const change =
    action === "allowance"
      ? {
          dailyLimit: allowance.data!,
          limitUntil: new Date(Date.now() + 86400000),
        }
      : action === "reset"
        ? { dailyLimit: null, limitUntil: null }
        : { suspended: action === "suspend" };

  await prisma.$transaction(async (tx) => {
    const rows =
      (await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${targetId} FOR UPDATE`) as {
        id: string;
      }[];
    if (!rows.length) throw new Error("Account unavailable");
    if (action === "disconnect") {
      await tx.user.update({
        where: { id: targetId },
        data: { telegramId: null },
      });
    } else {
      await tx.accountControl.upsert({
        where: { userId: targetId },
        create: { userId: targetId, ...change },
        update: change,
      });
    }
    if (action === "suspend")
      await tx.session.deleteMany({ where: { userId: targetId } });
    if (action === "suspend" || action === "disconnect") {
      await tx.telegramLinkToken.deleteMany({ where: { userId: targetId } });
      await tx.processedMessage.updateMany({
        where: { userId: targetId },
        data: { replies: Prisma.DbNull, userId: null },
      });
    }
    await tx.adminAudit.create({
      data: {
        actorId,
        targetId,
        action,
        reason,
        details:
          action === "allowance"
            ? { dailyLimit: allowance.data!, hours: 24 }
            : {},
      },
    });
  });
  revalidatePath("/admin", "layout");
  return null;
}

export async function changeSettings(data: FormData) {
  const actorId = await requireOwner();
  const parsed = settings.safeParse(Object.fromEntries(data));
  if (!parsed.success)
    return "Check your limits and enter a reason (3–160 characters).";
  const { reason, ...values } = parsed.data;
  await prisma.$transaction([
    prisma.adminSettings.upsert({
      where: { id: 1 },
      create: { id: 1, ...values },
      update: values,
    }),
    prisma.adminAudit.create({
      data: { actorId, action: "settings", reason, details: values },
    }),
  ]);
  revalidatePath("/admin", "layout");
  return null;
}
