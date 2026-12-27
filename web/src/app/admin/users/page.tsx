import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import {
  NativeSelect,
  NativeSelectOption,
} from "@/components/ui/native-select";
import { requireOwner } from "@/lib/admin";
import { prisma } from "@/lib/prisma";
import {
  Heading,
  GridTable,
  Panel,
  type Query,
  today,
  dateTime,
  period,
  usd,
} from "../shared";

export default async function Users({ searchParams }: { searchParams: Query }) {
  await requireOwner();
  const params = await searchParams;
  const q = String(params.q ?? "")
    .trim()
    .slice(0, 100);
  const filter = String(params.filter ?? "");
  const sort = String(params.sort ?? "");
  const search = { contains: q, mode: "insensitive" as const };
  const where: Prisma.UserWhereInput = {
    ...(q && { OR: [{ id: q }, { email: search }, { name: search }] }),
    ...(filter === "suspended" && { control: { is: { suspended: true } } }),
    ...(filter === "linked" && { telegramId: { not: null } }),
    ...(filter === "onboarding" && { hasOnboarded: false }),
    ...(filter === "limited" && {
      activity: { some: { day: today(), blocked: { gt: 0 } } },
    }),
  };
  const total = await prisma.user.count({ where });
  const pages = Math.max(1, Math.ceil(total / 20));
  const page = Math.max(
    1,
    Math.min(pages, Math.floor(Number(params.page) || 1)),
  );
  const users = await prisma.user.findMany({
    where,
    take: 20,
    skip: (page - 1) * 20,
    orderBy: [
      sort === "name"
        ? { name: "asc" }
        : { createdAt: sort === "oldest" ? "asc" : "desc" },
      { id: "asc" },
    ],
    select: {
      id: true,
      name: true,
      email: true,
      hasOnboarded: true,
      control: true,
      activity: {
        orderBy: { day: "desc" },
        take: 1,
        select: { day: true, credits: true, lastSeen: true },
      },
      _count: {
        select: {
          expenses: { where: { isDeleted: false } },
          incomes: { where: { isDeleted: false } },
        },
      },
    },
  });
  const linked = await prisma.user.findMany({
    where: { id: { in: users.map((u) => u.id) }, telegramId: { not: null } },
    select: { id: true },
  });
  const costs = await prisma.providerCall.groupBy({
    by: ["userId"],
    where: {
      userId: { in: users.map((u) => u.id) },
      createdAt: { gte: period(30).start },
    },
    _sum: { estimatedUsd: true },
  });
  const url = (page: number) =>
    "/admin/users?" +
    new URLSearchParams({ q, filter, sort, page: String(page) });
  return (
    <>
      <Heading
        title="Users"
        description="Search by name, email or account ID. Times are in UTC."
      />
      <form className="flex flex-wrap items-center gap-2">
        <Input
          className="min-w-44 flex-1"
          aria-label="Search users"
          name="q"
          defaultValue={q}
          placeholder="Find an account…"
          maxLength={100}
        />
        <NativeSelect
          aria-label="User filter"
          name="filter"
          defaultValue={filter}
        >
          <NativeSelectOption value="">All users</NativeSelectOption>
          <NativeSelectOption value="linked">
            Telegram linked
          </NativeSelectOption>
          <NativeSelectOption value="onboarding">
            Setup incomplete
          </NativeSelectOption>
          <NativeSelectOption value="limited">Limited today</NativeSelectOption>
          <NativeSelectOption value="suspended">Suspended</NativeSelectOption>
        </NativeSelect>
        <NativeSelect aria-label="Sort users" name="sort" defaultValue={sort}>
          <NativeSelectOption value="">Newest first</NativeSelectOption>
          <NativeSelectOption value="oldest">Oldest first</NativeSelectOption>
          <NativeSelectOption value="name">Name A–Z</NativeSelectOption>
        </NativeSelect>
        <Button type="submit">Search</Button>
        {(q || filter || sort) && (
          <Button variant="ghost" asChild>
            <Link href="/admin/users">Clear</Link>
          </Button>
        )}
      </form>
      <Panel title={total === 1 ? "1 account" : total + " accounts"}>
        <GridTable
          headers={[
            "Account",
            "Status",
            "Telegram",
            "Last active",
            "Credits today",
            "30d est.",
            "Entries",
          ]}
          rows={users.map((u) => {
            const last = u.activity[0];
            return [
              <Link
                key={u.id}
                prefetch={false}
                href={`/admin/users/${u.id}`}
                className="block max-w-60 truncate font-medium hover:underline"
              >
                {u.name || u.email || u.id}
                {u.name && (
                  <span className="block truncate text-xs text-muted-foreground">
                    {u.email || u.id}
                  </span>
                )}
              </Link>,
              <Badge
                key={u.id}
                variant={u.control?.suspended ? "destructive" : "secondary"}
              >
                {u.control?.suspended
                  ? "Suspended"
                  : u.hasOnboarded
                    ? "Active"
                    : "Onboarding"}
              </Badge>,
              linked.some((row) => row.id === u.id) ? "Linked" : "—",
              dateTime(last?.lastSeen),
              last && +last.day === +today() ? last.credits : 0,
              usd(costs.find((c) => c.userId === u.id)?._sum.estimatedUsd),
              u._count.expenses + u._count.incomes,
            ];
          })}
          empty="No matching accounts"
        />
        {pages > 1 && (
          <div className="mt-4 flex items-center justify-end gap-3 text-sm">
            {page > 1 && (
              <Button asChild size="sm" variant="outline">
                <Link href={url(page - 1)}>Previous</Link>
              </Button>
            )}
            Page {page} of {pages}
            {page < pages && (
              <Button asChild size="sm" variant="outline">
                <Link href={url(page + 1)}>Next</Link>
              </Button>
            )}
          </div>
        )}
      </Panel>
    </>
  );
}
