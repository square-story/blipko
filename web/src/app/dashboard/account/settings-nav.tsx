import Link from "next/link";
import { cn } from "@/lib/utils";

export function SettingsNav({ current }: { current: "General" | "Data" }) {
  return (
    <nav aria-label="Settings sections" className="flex gap-4 border-b">
      {(["General", "Data"] as const).map((label) => (
        <Link
          key={label}
          href={label === "Data" ? "/dashboard/account/data" : "/dashboard/account"}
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
