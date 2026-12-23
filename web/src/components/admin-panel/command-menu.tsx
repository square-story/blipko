"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
    Eye,
    EyeOff,
    Search,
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
import { cn } from "@/lib/utils";
import { getMenuList } from "@/lib/menu-list";
import { searchTransactions, type TransactionSearchResult } from "@/lib/actions/search";
import { usePrivacyStore } from "@/hooks/use-privacy-store";

export function CommandMenu() {
    const [open, setOpen] = React.useState(false);
    const router = useRouter();
    const [query, setQuery] = React.useState("");
    const [results, setResults] = React.useState<TransactionSearchResult[]>([]);
    const [searching, setSearching] = React.useState(false);
    const [searchError, setSearchError] = React.useState(false);

    React.useEffect(() => {
        let active = true;
        setResults([]);
        setSearchError(false);
        if (!open || query.trim().length < 2) { setSearching(false); return; }
        setSearching(true);
        const timer = setTimeout(() => {
            searchTransactions(query).then((rows) => {
                if (active) setResults(rows);
            }).catch(() => {
                if (active) setSearchError(true);
            }).finally(() => { if (active) setSearching(false); });
        }, 250);
        return () => { active = false; clearTimeout(timer); };
    }, [open, query]);
    const menuList = getMenuList();
    const privacyOn = usePrivacyStore((s) => s.on);
    const setPrivacyOn = usePrivacyStore((s) => s.setOn);

    React.useEffect(() => {
        const down = (e: KeyboardEvent) => {
            if (e.key === "k" && (e.metaKey || e.ctrlKey)) {
                e.preventDefault();
                setOpen((open) => !open);
            }
        };

        document.addEventListener("keydown", down);
        return () => document.removeEventListener("keydown", down);
    }, []);

    const runCommand = React.useCallback((command: () => unknown) => {
        setOpen(false);
        command();
    }, []);

    return (
        <>
            <Button
                variant="outline"
                className={cn(
                    "relative h-8 w-8 justify-center rounded-full sm:rounded-[0.5rem] bg-background text-sm font-normal text-muted-foreground shadow-none lg:w-64 lg:justify-start lg:pr-12"
                )}
                aria-label="Search dashboard"
                onClick={() => setOpen(true)}
            >
                <Search className="h-4 w-4 lg:hidden" />
                <span className="hidden lg:inline-flex">Search dashboard...</span>
                <span className="hidden lg:hidden">Search...</span>
                <kbd className="pointer-events-none absolute right-[0.3rem] top-[0.3rem] hidden h-5 select-none items-center gap-1 rounded border bg-muted px-1.5 font-mono text-[10px] font-medium opacity-100 lg:flex">
                    <span className="text-xs">⌘</span>K
                </kbd>
            </Button>
            <CommandDialog open={open} onOpenChange={setOpen}>
                <CommandInput placeholder="Search pages or transaction notes..." value={query} onValueChange={setQuery} />
                <CommandList>
                    <CommandEmpty>{searching ? "Searching transactions…" : searchError ? "Transaction search unavailable. Try again." : "No results found."}</CommandEmpty>
                    {results.length > 0 && (
                        <CommandGroup heading="Transactions">
                            {results.map((result) => (
                                <CommandItem key={result.id} value={`${query} ${result.id}`} onSelect={() => runCommand(() => router.push(result.href))}>
                                    <span className="text-muted-foreground">{result.kind}</span>
                                    <span className="truncate">{result.note}</span>
                                </CommandItem>
                            ))}
                        </CommandGroup>
                    )}
                    {menuList.map((group, index) => (
                        <React.Fragment key={index}>
                            <CommandGroup heading={group.groupLabel || "General"}>
                                {group.menus.map((menu, menuIndex) => (
                                    <CommandItem
                                        key={menuIndex}
                                        onSelect={() => {
                                            runCommand(() => router.push(menu.href));
                                        }}
                                    >
                                        <menu.icon className="mr-2 h-4 w-4" />
                                        <span>{menu.label}</span>
                                    </CommandItem>
                                ))}
                            </CommandGroup>
                            {index < menuList.length - 1 && <CommandSeparator />}
                        </React.Fragment>
                    ))}
                    <CommandSeparator />
                    <CommandGroup heading="Settings">
                        <CommandItem value="Settings Data Import bank statement Export transactions CSV Archive" onSelect={() => runCommand(() => router.push("/dashboard/account/data"))}>
                            Import and export data
                        </CommandItem>
                        <CommandItem
                            onSelect={() => {
                                runCommand(() => setPrivacyOn(!privacyOn));
                            }}
                        >
                            {privacyOn ? (
                                <EyeOff className="mr-2 h-4 w-4" />
                            ) : (
                                <Eye className="mr-2 h-4 w-4" />
                            )}
                            <span>
                                {privacyOn ? "Show amounts" : "Hide amounts"}
                            </span>
                        </CommandItem>
                    </CommandGroup>
                </CommandList>
            </CommandDialog>
        </>
    );
}
