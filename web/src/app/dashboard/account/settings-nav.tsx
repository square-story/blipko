import Link from "next/link";
import { cn } from "@/lib/utils";

const sections = {
  General: "/dashboard/account",
  Usage: "/dashboard/account/usage",
  Data: "/dashboard/account/data",
};

export function SettingsNav({ current }: { current: keyof typeof sections }) {
  return (
    <nav aria-label="Settings sections" className="flex gap-4 border-b">
      {Object.entries(sections).map(([label, href]) => (
        <Link
          key={label}
          href={href}
          aria-current={current === label ? "page" : undefined}
          className={cn(
            "border-b-2 border-transparent px-1 pb-2 text-sm font-medium text-muted-foreground hover:text-foreground",
            current === label && "border-foreground text-foreground",
          )}
        >
          {label}
        </Link>
      ))}
    </nav>
  );
}
