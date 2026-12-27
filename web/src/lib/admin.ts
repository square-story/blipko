import { cache } from "react";
import { auth } from "@/auth";
import { notFound } from "next/navigation";

export function isOwner(id?: string) {
  const owner = process.env.ADMIN_USER_ID?.trim();
  return Boolean(owner && id === owner);
}

// Layouts can be reused on navigation. Guard every page and mutation too.
export const requireOwner = cache(async function requireOwner() {
  const user = (await auth())?.user;
  if (!user?.id || !isOwner(user.id)) notFound();
  return user.id;
});
