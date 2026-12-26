"use server";

import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { FONT_SIZES, type Typography } from "@/lib/typography";

export async function saveTypography(
  key: keyof Typography,
  value: boolean | number,
) {
  const session = await auth();
  if (!session?.user?.id) throw new Error("Sign in to change font settings.");

  let data;
  if (key === "openMono" && typeof value === "boolean") {
    data = { openMono: value };
  } else if (
    key === "dashboardFontSize" &&
    typeof value === "number" &&
    FONT_SIZES.some((size) => size === value)
  ) {
    data = { dashboardFontSize: value };
  } else {
    throw new Error("Invalid font setting.");
  }

  await prisma.user.update({
    where: { id: session.user.id },
    data,
    select: { id: true },
  });
}
