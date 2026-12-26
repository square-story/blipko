"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Bell,
  Download,
  Eye,
  EyeOff,
  Globe,
  Palette,
  Plus,
  Search,
  Send,
  Sparkles,
  Upload,
  Wallet,
} from "lucide-react";
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from "@/components/ui/command";
import { Button } from "@/components/ui/button";
import { getMenuList } from "@/lib/menu-list";
import {
  searchTransactions,
  type TransactionSearchResult,
} from "@/lib/actions/search";
import { usePrivacyStore } from "@/hooks/use-privacy-store";

const pages = getMenuList()
  .flatMap((group) => group.menus)
  .map((menu) => ({
    ...menu,
    label: menu.href === "/dashboard/account" ? "Account settings" : menu.label,
    keywords:
      menu.href === "/dashboard/account"
        ? ["settings", "general", "profile"]
        : [],
  }));

const groups = [
  { heading: "Pages", items: pages },
  {
    heading: "Quick actions",
    items: [
      {
        label: "Add expense",
        icon: Plus,
        href: "/dashboard/transactions?add=expense",
        keywords: ["new", "log spending"],
      },
      {
        label: "Add income",
        icon: Plus,
        href: "/dashboard/transactions?add=income",
        keywords: ["new", "salary", "deposit"],
      },
    ],
  },
  {
    heading: "Settings",
    items: [
      {
        label: "Appearance",
        icon: Palette,
        href: "/dashboard/account#appearance",
        keywords: [
          "theme",
          "dark",
          "light",
          "font size",
          "typography",
          "text size",
          "OpenMono",
          "open mono",
          "sound",
          "privacy",
        ],
      },
      {
        label: "AI usage and credits",
        icon: Sparkles,
        href: "/dashboard/account/usage",
        keywords: ["tokens", "daily limit", "remaining", "reset"],
      },
      {
        label: "Budget and payday",
        icon: Wallet,
        href: "/dashboard/account#budget",
        keywords: ["monthly income", "split", "cycle", "savings"],
      },
      {
        label: "Currency and timezone",
        icon: Globe,
        href: "/dashboard/account#preferences",
        keywords: ["region", "preferences", "time zone"],
      },
      {
        label: "Notifications and reminders",
        icon: Bell,
        href: "/dashboard/account#notifications",
        keywords: ["alerts", "frequency"],
      },
      {
        label: "Telegram connection",
        icon: Send,
        href: "/dashboard/account#telegram",
        keywords: ["bot", "link", "unlink"],
      },
      {
        label: "Import bank statement",
        icon: Upload,
        href: "/dashboard/account/data#import",
        keywords: ["CSV", "data", "upload", "UPI"],
      },
      {
        label: "Export transactions",
        icon: Download,
        href: "/dashboard/account/data#export",
        keywords: ["CSV", "data", "download"],
      },
      {
        label: "Account archive",
        icon: Download,
        href: "/dashboard/account/data#archive",
        keywords: ["JSON", "data", "download", "backup"],
      },
    ],
  },
];

export function CommandMenu() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const down = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() === "k" && (event.metaKey || event.ctrlKey)) {
        event.preventDefault();
        setOpen((visible) => !visible);
      }
    };
    document.addEventListener("keydown", down);
    return () => document.removeEventListener("keydown", down);
  }, []);

  return (
    <>
      <Button
        variant="outline"
        className="relative size-8 justify-center rounded-full bg-background text-sm font-normal text-muted-foreground shadow-none sm:rounded-lg lg:w-64 lg:justify-start lg:pr-12"
        aria-label="Search dashboard"
        onClick={() => setOpen(true)}
      >
        <Search className="lg:hidden" />
        <span className="hidden truncate lg:block">Search dashboard…</span>
        <kbd className="pointer-events-none absolute right-1.5 hidden h-5 items-center gap-1 rounded border bg-muted px-1.5 font-mono text-xs lg:flex">
          ⌘ K
        </kbd>
      </Button>
      <CommandDialog open={open} onOpenChange={setOpen}>
        <DashboardSearch close={() => setOpen(false)} />
      </CommandDialog>
    </>
  );
}

// Keep the query and its outstanding lookup scoped to one dialog session.
function DashboardSearch({ close }: { close: () => void }) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [lookup, setLookup] = useState<{
    term: string;
    rows: TransactionSearchResult[] | null;
  }>();
  const privacyOn = usePrivacyStore((s) => s.on);
  const setPrivacyOn = usePrivacyStore((s) => s.setOn);
  const term = query.trim();
  const result = lookup?.term === term ? lookup : undefined;

  useEffect(() => {
    if (term.length < 2) return;
    let active = true;
    const timer = setTimeout(async () => {
      const rows = await searchTransactions(term).catch(() => null);
      if (active) setLookup({ term, rows });
    }, 250);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [term]);

  function navigate(href: string) {
    close();
    router.push(href);
  }

  return (
    <>
      <CommandInput
        placeholder="Search pages, settings, transactions…"
        className="min-w-0 pr-7"
        value={query}
        onValueChange={setQuery}
      />
      <CommandList className="max-h-[min(60dvh,28rem)]">
        <CommandEmpty>
          {term.length >= 2 && !result
            ? "Searching transactions…"
            : result?.rows === null
              ? "Transaction search unavailable. Try again."
              : "No results found."}
        </CommandEmpty>
        {groups.map(({ heading, items }) => (
          <CommandGroup key={heading} heading={heading}>
            {items.map(({ label, icon: Icon, href, keywords }) => (
              <CommandItem
                key={href}
                value={label}
                keywords={
                  heading === "Settings" ? ["settings", ...keywords] : keywords
                }
                onSelect={() => navigate(href)}
              >
                <Icon />
                <span>{label}</span>
              </CommandItem>
            ))}
            {heading === "Quick actions" && (
              <CommandItem
                keywords={["privacy", "balance"]}
                onSelect={() => {
                  close();
                  setPrivacyOn(!privacyOn);
                }}
              >
                {privacyOn ? <EyeOff /> : <Eye />}
                <span>{privacyOn ? "Show amounts" : "Hide amounts"}</span>
              </CommandItem>
            )}
          </CommandGroup>
        ))}
        {result?.rows && result.rows.length > 0 && (
          <>
            <CommandSeparator />
            <CommandGroup heading="Transactions">
              {result.rows.map((row) => (
                <CommandItem
                  key={row.kind + row.id}
                  value={`${term} ${row.kind} ${row.id}`}
                  onSelect={() => navigate(row.href)}
                >
                  <span className="text-muted-foreground">{row.kind}</span>
                  <span className="truncate">{row.note}</span>
                </CommandItem>
              ))}
            </CommandGroup>
          </>
        )}
      </CommandList>
    </>
  );
}
