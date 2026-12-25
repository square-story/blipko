"use server";

import { Prisma } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";

export async function startOver(confirmation: string) {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) return { error: "Sign in to start over." };
  if (confirmation !== "RESET") return { error: "Type RESET to confirm." };

  // Keep identity, sessions, regional preferences and the Telegram link. Delete
  // dependents first, including soft-deleted rows and assistant references.
  const where = { userId };
  try {
    await prisma.$transaction(
      [
        prisma.user.update({
          where: { id: userId },
          data: {
            hasOnboarded: false,
            onboardingStep: "restart",
            onboardingDraft: Prisma.DbNull,
            monthlyIncome: null,
            payday: 1,
            notificationDosage: "OFF",
            carryDecidedKey: null,
            balanceAnchor: null,
            balanceAnchorAt: null,
          },
        }),
        // Preserve duplicate protection without retaining queued financial replies.
        prisma.processedMessage.updateMany({
          where,
          data: { replies: Prisma.DbNull, userId: null },
        }),
        prisma.pendingAction.deleteMany({ where }),
        prisma.conversationMessage.deleteMany({ where }),
        prisma.recurringRule.deleteMany({ where }),
        prisma.boxEntry.deleteMany({ where }),
        prisma.box.deleteMany({ where }),
        prisma.expense.deleteMany({ where }),
        prisma.income.deleteMany({ where }),
        prisma.importReceipt.deleteMany({ where }),
        prisma.parseLog.deleteMany({ where }),
        prisma.categoryMemory.deleteMany({ where }),
        prisma.category.deleteMany({ where }),
        prisma.incomeCategory.deleteMany({ where }),
        prisma.budgetNudge.deleteMany({ where }),
        prisma.clarityScore.deleteMany({ where }),
        prisma.budgetConfig.deleteMany({ where }),
      ],
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );
  } catch {
    return { error: "Couldn’t reset your budget. Please try again." };
  }
  revalidatePath("/dashboard", "layout");
  redirect("/dashboard");
}
