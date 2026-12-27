"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useTransition } from "react";
import {
  Activity,
  ChartNoAxesCombined,
  Cpu,
  Users,
  SlidersHorizontal,
  RefreshCw,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const items = [
  ["/admin", "Overview", ChartNoAxesCombined],
  ["/admin/users", "Users", Users],
  ["/admin/usage", "AI & usage", Cpu],
  ["/admin/health", "System health", Activity],
  ["/admin/settings", "Settings", SlidersHorizontal],
] as const;

export function Navigation() {
  const path = usePathname();
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <nav aria-label="Admin" className="flex items-center gap-2">
      <div className="flex flex-1 gap-1 overflow-x-auto">
        {items.map(([href, label, Icon]) => {
          const current =
            path === href || (href !== "/admin" && path.startsWith(href + "/"));
          return (
            <Link
              prefetch={false}
              key={href}
              href={href}
              aria-current={current ? "page" : undefined}
              className={cn(
                "flex shrink-0 items-center gap-2 border-b-2 border-transparent px-2.5 py-3 text-sm font-medium text-muted-foreground hover:text-foreground",
                current && "border-primary text-foreground",
              )}
            >
              <Icon className="size-4" />
              {label}
            </Link>
          );
        })}
      </div>
      <Button
        size="icon-sm"
        variant="ghost"
        aria-label="Refresh data"
        disabled={pending}
        onClick={() => start(() => router.refresh())}
      >
        <RefreshCw className={cn(pending && "animate-spin")} />
      </Button>
    </nav>
  );
}
