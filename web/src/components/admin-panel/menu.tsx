"use client";

import Link from "next/link";
import { Ellipsis, LogOut } from "lucide-react";
import { signOut } from "next-auth/react";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { cn } from "@/lib/utils";
import { getMenuList, isMenuActive } from "@/lib/menu-list";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { CollapseMenuButton } from "@/components/admin-panel/collapse-menu-button";
import {
  Tooltip,
  TooltipTrigger,
  TooltipContent,
  TooltipProvider
} from "@/components/ui/tooltip";

interface MenuProps {
  isOpen: boolean | undefined;
}

export function Menu({ isOpen }: MenuProps) {
  const pathname = usePathname();
  const menuList = getMenuList();
  const router = useRouter();
  const [showKeys, setShowKeys] = useState(false);
  const hrefs = menuList
    .flatMap((g) => g.menus)
    .filter((m) => !m.submenus || m.submenus.length === 0)
    .map((m) => m.href)
    .slice(0, 9);
  const hrefsKey = hrefs.join("|");

  // Hold ⌃ to reveal shortcut tags, ⌃1–⌃9 to jump. ⌘ digits are reserved by browsers.
  useEffect(() => {
    const targets = hrefsKey.split("|");
    const hide = () => setShowKeys(false);
    const down = (e: KeyboardEvent) => {
      if (e.key === "Control") return setShowKeys(true);
      if (e.ctrlKey && /^[1-9]$/.test(e.key)) {
        const href = targets[Number(e.key) - 1];
        if (href) {
          e.preventDefault();
          router.push(href);
        }
        return;
      }
      hide();
    };
    const up = (e: KeyboardEvent) => {
      if (e.key === "Control") hide();
    };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", hide);
    document.addEventListener("visibilitychange", hide);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", hide);
      document.removeEventListener("visibilitychange", hide);
    };
  }, [router, hrefsKey]);

  return (
    <ScrollArea className="[&>div>div[style]]:!block">
      <nav className="mt-8 h-full w-full">
        <ul className="flex flex-col min-h-[calc(100vh-48px-36px-16px-32px)] lg:min-h-[calc(100vh-32px-40px-32px)] items-start space-y-1 px-2">
          {menuList.map(({ groupLabel, menus }, index) => (
            <li className={cn("w-full", groupLabel ? "pt-5" : "")} key={index}>
              {(isOpen && groupLabel) || isOpen === undefined ? (
                <p className="text-sm font-medium text-muted-foreground px-4 pb-2 max-w-[248px] truncate">
                  {groupLabel}
                </p>
              ) : !isOpen && isOpen !== undefined && groupLabel ? (
                <TooltipProvider>
                  <Tooltip delayDuration={100}>
                    <TooltipTrigger className="w-full">
                      <div className="w-full flex justify-center items-center">
                        <Ellipsis className="h-5 w-5" />
                      </div>
                    </TooltipTrigger>
                    <TooltipContent side="right">
                      <p>{groupLabel}</p>
                    </TooltipContent>
                  </Tooltip>
                </TooltipProvider>
              ) : (
                <p className="pb-2"></p>
              )}
              {menus.map(
                ({ href, label, icon: Icon, active, submenus }, index) =>
                  !submenus || submenus.length === 0 ? (
                    <div className="w-full" key={index}>
                      <TooltipProvider disableHoverableContent>
                        <Tooltip delayDuration={100}>
                          <TooltipTrigger asChild>
                            <Button
                              variant={
                                (active === undefined &&
                                  isMenuActive(pathname, href)) ||
                                  active
                                  ? "secondary"
                                  : "ghost"
                              }
                              className="w-full justify-start h-10 mb-1 group"
                              asChild
                            >
                              <Link href={href} className="relative" aria-current={(active ?? isMenuActive(pathname, href)) ? "page" : undefined}>
                                <span
                                  className={cn(isOpen === false ? "" : "mr-4")}
                                >
                                  <Icon size={18} className="transition-transform duration-200 ease-[var(--ease-out)] [@media(hover:hover)]:group-hover:scale-110" />
                                </span>
                                <p
                                  className={cn(
                                    "max-w-[200px] truncate transition-opacity duration-150 ease-[var(--ease-out)] motion-reduce:transition-none",
                                    isOpen === false
                                      ? "-translate-x-96 opacity-0"
                                      : showKeys
                                        ? "translate-x-0 opacity-0"
                                        : "translate-x-0 opacity-100"
                                  )}
                                >
                                  {label}
                                </p>
                                {hrefs.includes(href) && (
                                  <kbd
                                    aria-hidden
                                    className={cn(
                                      "pointer-events-none absolute right-2 top-1/2 flex h-5 -translate-y-1/2 select-none items-center gap-0.5 rounded border bg-muted px-1.5 font-mono text-[10px] font-medium text-muted-foreground transition-[opacity,filter,scale] duration-200 ease-[var(--ease-out)] motion-reduce:transition-none",
                                      showKeys
                                        ? "scale-100 opacity-100 blur-0"
                                        : "scale-95 opacity-0 blur-[4px]"
                                    )}
                                  >
                                    <span className="text-xs">⌃</span>
                                    {hrefs.indexOf(href) + 1}
                                  </kbd>
                                )}
                              </Link>
                            </Button>
                          </TooltipTrigger>
                          {isOpen === false && (
                            <TooltipContent side="right">
                              {label}
                            </TooltipContent>
                          )}
                        </Tooltip>
                      </TooltipProvider>
                    </div>
                  ) : (
                    <div className="w-full" key={index}>
                      <CollapseMenuButton
                        icon={Icon}
                        label={label}
                        active={
                          active === undefined
                            ? isMenuActive(pathname, href)
                            : active
                        }
                        submenus={submenus}
                        isOpen={isOpen}
                      />
                    </div>
                  )
              )}
            </li>
          ))}
          <li className="w-full grow flex items-end">
            <TooltipProvider disableHoverableContent>
              <Tooltip delayDuration={100}>
                <TooltipTrigger asChild>
                  <Button
                    onClick={() => signOut({ callbackUrl: "/" })}
                    variant="outline"
                    className="w-full justify-center h-10 mt-5 group"
                  >
                    <span className={cn(isOpen === false ? "" : "mr-4")}>
                      <LogOut size={18} className="transition-transform duration-200 ease-[var(--ease-out)] [@media(hover:hover)]:group-hover:scale-110" />
                    </span>
                    <p
                      className={cn(
                        "whitespace-nowrap",
                        isOpen === false ? "opacity-0 hidden" : "opacity-100"
                      )}
                    >
                      Sign out
                    </p>
                  </Button>
                </TooltipTrigger>
                {isOpen === false && (
                  <TooltipContent side="right">Sign out</TooltipContent>
                )}
              </Tooltip>
            </TooltipProvider>
          </li>
        </ul>
      </nav>
    </ScrollArea>
  );
}
