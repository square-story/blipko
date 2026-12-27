import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";

export async function POST(request: Request) {
  if (request.headers.get("sec-fetch-site") !== "same-origin")
    return new Response(null, { status: 403 });
  const id = (await auth())?.user?.id;
  if (!id) return new Response(null, { status: 401 });
  await prisma.$executeRaw`
    INSERT INTO "DailyActivity" ("userId", day, web)
    VALUES (${id}, (CURRENT_TIMESTAMP AT TIME ZONE 'UTC')::date, true)
    ON CONFLICT ("userId", day) DO UPDATE SET web = true, "lastSeen" = CURRENT_TIMESTAMP
    WHERE NOT "DailyActivity".web OR "DailyActivity"."lastSeen" < CURRENT_TIMESTAMP - interval '5 minutes'`;
  return new Response(null, { status: 204 });
}
