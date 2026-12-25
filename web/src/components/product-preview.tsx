"use client";

import { useLayoutEffect, useRef, useState } from "react";
import Image from "next/image";
import {
  ChartPie,
  LayoutDashboard,
  Maximize2,
  Moon,
  PiggyBank,
  ReceiptText,
  Send,
  Sun,
  Tags,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

const screens = [
  {
    name: "Dashboard",
    icon: LayoutDashboard,
    title: "What’s left until payday?",
    description:
      "See income, spending and your remaining balance alongside your Needs, Wants and Savings budgets.",
    alt: "Blipko dashboard with three budget gauges, recent expenses and top spending categories",
  },
  {
    name: "Telegram",
    icon: Send,
    title: "Check your budget in chat",
    description:
      "Ask about your biggest expenses, get a daily check-in or tell Blipko to put ₹1,000 toward a trip.",
    alt: "Blipko’s Telegram chat showing a daily check-in and confirmation of a ₹1,000 transfer to a travel fund",
  },
  {
    name: "Transactions",
    icon: ReceiptText,
    title: "Find a payment in seconds",
    description:
      "Search by description or narrow your history by date, category or budget bucket. Switch between income and expenses with a tap.",
    alt: "Transaction history with search, date filters and itemized expenses by category and budget bucket",
  },
  {
    name: "Categories",
    icon: Tags,
    title: "Give each category a limit",
    description:
      "Split your Wants budget between things like eating out and entertainment. See where you have room and where you’ve gone over.",
    alt: "The Wants budget showing the amount left per day and spending limits for individual categories",
  },
  {
    name: "Analytics",
    icon: ChartPie,
    title: "See how fast you’re spending",
    description:
      "Compare your spending with the pace that keeps you on budget and see how much you can spend each day until payday.",
    alt: "A chart comparing spending so far with the budget for the current cycle",
  },
  {
    name: "Boxes",
    icon: PiggyBank,
    title: "Save for a trip, one deposit at a time",
    description:
      "Create a Box for a goal or shared fund. Set a target and carry the balance forward when your monthly budget resets.",
    alt: "New Box form for a trip to New York with a savings target and an optional linked category",
  },
] as const;

type Screen = (typeof screens)[number];
type Theme = "light" | "dark";

function Screenshot({
  screen,
  theme,
  className,
}: {
  screen: Screen;
  theme?: Theme;
  className: string;
}) {
  const path = `/screenshots/${screen.name.toLowerCase()}`;
  return (
    <picture>
      {/* Let the browser select the initial asset before hydration. */}
      {!theme && (
        <source
          media="(prefers-color-scheme: dark)"
          srcSet={`${path}-dark.webp`}
        />
      )}
      <Image
        src={`${path}-${theme ?? "light"}.webp`}
        alt={screen.alt}
        width={2000}
        height={1500}
        unoptimized
        loading="eager"
        fetchPriority="high"
        className={className}
      />
    </picture>
  );
}

function ExpandedScreenshot({
  screen,
  theme,
}: {
  screen: Screen;
  theme?: Theme;
}) {
  const [zoomed, setZoomed] = useState(false);
  const frame = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const el = frame.current;
    if (zoomed && el) {
      el.scrollLeft = (el.scrollWidth - el.clientWidth) / 2;
      el.scrollTop = (el.scrollHeight - el.clientHeight) / 2;
    }
  }, [zoomed]);

  return (
    <>
      <div className="flex items-center justify-between gap-2 pl-2 pr-10">
        <DialogTitle>{screen.name}</DialogTitle>
        <Button variant="ghost" size="sm" onClick={() => setZoomed(!zoomed)}>
          {zoomed ? (
            <ZoomOut data-icon="inline-start" />
          ) : (
            <ZoomIn data-icon="inline-start" />
          )}
          {zoomed ? "Fit image" : "Zoom in"}
        </Button>
      </div>
      <div
        ref={frame}
        tabIndex={0}
        aria-label={screen.alt}
        className="max-h-[calc(100dvh-6rem)] min-w-0 overflow-auto overscroll-contain rounded-lg"
      >
        <Screenshot
          screen={screen}
          theme={theme}
          className={
            zoomed
              ? "h-auto w-[2000px] max-w-none"
              : "mx-auto h-auto max-h-[calc(100dvh-6rem)] w-auto max-w-full"
          }
        />
      </div>
    </>
  );
}

export function ProductPreview({ pageTheme }: { pageTheme?: Theme }) {
  const [override, setOverride] = useState<Theme>();
  const theme = override ?? pageTheme;
  const dark = theme === "dark";
  const ThemeIcon = dark ? Sun : Moon;

  return (
    <section
      aria-label="Blipko product tour"
      className="mt-12 -mx-4 sm:mx-0 lg:mt-16"
    >
      <Tabs defaultValue="Dashboard" className="gap-0">
        <TabsList
          aria-label="Product screenshots"
          className="mb-4 grid h-auto w-full grid-cols-3 gap-1 p-1 md:grid-cols-6"
        >
          {screens.map(({ name, icon: Icon }) => (
            <TabsTrigger
              key={name}
              value={name}
              className="h-10 min-w-0 cursor-pointer px-0"
            >
              <Icon className="hidden lg:block" aria-hidden />
              {name}
            </TabsTrigger>
          ))}
        </TabsList>
        {screens.map((screen) => (
          <TabsContent key={screen.name} value={screen.name}>
            <Dialog>
              <DialogTrigger asChild>
                <button
                  type="button"
                  aria-label={`Enlarge ${screen.name} screenshot`}
                  className="group relative block aspect-8/5 w-full cursor-zoom-in overflow-hidden rounded-xl bg-muted shadow-lg ring-1 ring-foreground/10 focus-visible:outline-2 focus-visible:outline-offset-4 sm:rounded-2xl"
                >
                  <Screenshot
                    screen={screen}
                    theme={theme}
                    className="absolute inset-0 size-full object-cover"
                  />
                  <span className="absolute right-2 bottom-2 rounded-full bg-background/90 p-2 shadow-sm transition-transform group-hover:scale-105 sm:right-4 sm:bottom-4">
                    <Maximize2 className="size-4" aria-hidden />
                  </span>
                </button>
              </DialogTrigger>
              <DialogContent
                aria-describedby={undefined}
                className="max-w-[96vw] grid-cols-1 gap-2 p-2 sm:max-w-[min(96vw,2000px)]"
              >
                <ExpandedScreenshot screen={screen} theme={theme} />
              </DialogContent>
            </Dialog>
            <div className="mt-5 flex flex-col items-start justify-between gap-3 sm:flex-row sm:gap-8">
              <div className="max-w-2xl">
                <h2 className="text-lg font-semibold tracking-tight">
                  {screen.title}
                </h2>
                <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
                  {screen.description}
                </p>
              </div>
              <Button
                variant="outline"
                onClick={() => setOverride(dark ? "light" : "dark")}
              >
                <ThemeIcon data-icon="inline-start" aria-hidden />
                {dark ? "Light preview" : "Dark preview"}
              </Button>
            </div>
          </TabsContent>
        ))}
      </Tabs>
    </section>
  );
}
