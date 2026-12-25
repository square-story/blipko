'use client';

import { useSyncExternalStore } from "react";
import { useTheme } from "next-themes";
import Link from "next/link";
import { CheckCircle2 } from "lucide-react";
import type { Session } from "next-auth";
import { AvatarGroup } from "@/components/animate-ui/primitives/animate/avatar-group";
import { signInWithGoogle } from "@/actions/auth";
import { formatDate } from "@/lib/format";
import { MetalFx } from "metal-fx";
import Image from "next/image";
import { ProductPreview } from "./product-preview";
import { ProductIcon } from "./product-icon";

// Below this, the real number reads worse than saying nothing, so the whole
// cluster is hidden. Avatars are generated art seeded by index — deliberately
// not real users' profile photos, which we have no consent to publish.
const SOCIAL_PROOF_MIN_USERS = 25;
const AVATAR_SEEDS = ["ledger", "rupee", "budget", "payday"];

// next-themes owns the subscription. Keep the server and first client render
// identical until the saved theme is available.
const subscribe = () => () => {};

interface HomeContentProps {
  session: Session | null;
  latestChangelog: { slug: string; date: string } | null;
  userCount: number;
  telegramBotUrl: string;
}

export const HomeContent = ({ session, latestChangelog, userCount, telegramBotUrl }: HomeContentProps) => {
  const { resolvedTheme } = useTheme();
  const pageTheme = useSyncExternalStore(
    subscribe,
    () => resolvedTheme === "dark" ? "dark" as const : "light" as const,
    () => undefined,
  );

  return (
    <main className="relative min-h-screen overflow-hidden bg-background">
      {/* Background glow effects */}
      <div className="fixed inset-0 pointer-events-none -z-10">
        <div className="absolute top-[-10%] left-[-10%] w-[40%] h-[40%] bg-green-500/10 blur-[120px] rounded-full animate-pulse" />
        <div className="absolute bottom-[-10%] right-[-10%] w-[40%] h-[40%] bg-purple-500/5 blur-[120px] rounded-full" />
      </div>

      <div className="px-8 py-24 mx-auto max-w-7xl md:px-12 lg:px-20 relative z-10">
        <div className="grid items-center gap-12 max-[360px]:-mx-2 lg:grid-cols-[1.5fr_1fr] xl:gap-20">
          <div>
            <p className="relative flex flex-wrap gap-x-3 gap-y-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Blipko for Telegram is here
              <Link href="/changelog" className="relative whitespace-nowrap text-foreground hover:underline">
                <span className="absolute inset-0" aria-hidden="true"></span> See what’s new
                {/* timeZone UTC: a bare YYYY-MM-DD is UTC midnight, so local
                    formatting would show the previous day west of UTC.
                    year: undefined drops the year — the eyebrow is tight. */}
                {latestChangelog &&
                  ` · ${formatDate(latestChangelog.date, {
                    timeZone: "UTC",
                    month: "short",
                    day: "numeric",
                    year: undefined,
                  })}`}
              </Link>
            </p>
            <h1 className="text-4xl max-[360px]:text-3xl md:text-5xl lg:text-6xl mt-6 sm:mt-8 font-bold tracking-tight text-foreground lg:text-balance leading-tight">
              Track spending on Telegram.<br />See what’s left until payday.
            </h1>
            <p className="mt-4 text-base sm:text-lg text-muted-foreground max-w-2xl">
              Type “chai 30” or send a voice note in Malayalam, Manglish, Hindi or English. Blipko categorizes each expense and updates your budget as you go.
            </p>
            <div className="flex flex-wrap mt-6 sm:mt-8 items-center gap-3 sm:gap-6">
              <a href={telegramBotUrl} target="_blank" rel="noopener noreferrer" className="rounded-md border px-3 sm:px-6 py-3 text-sm font-medium hover:bg-accent">Start Telegram Bot</a>
              {session?.user ? (
                <MetalFx preset="chromatic" strength={1} theme={pageTheme ?? "dark"}>
                  <Link
                    href="/dashboard"
                    className="relative flex items-center justify-center text-center font-medium transition-colors duration-200 ease-in-out select-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:z-10 rounded-md bg-primary hover:bg-primary/90 h-11 px-3 sm:px-6 text-sm shadow"
                  >
                    Open Dashboard
                  </Link>
                </MetalFx>
              ) : (
                <form action={signInWithGoogle}>
                  <MetalFx preset="chromatic" strength={1} theme={pageTheme ?? "dark"}>
                    <button
                      type="submit"
                      className="relative flex items-center justify-center gap-2 text-center font-medium transition-colors duration-200 ease-in-out select-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:z-10 rounded-md bg-primary hover:bg-primary/90 h-11 px-3 sm:px-6 text-sm shadow"
                    >
                      Set up with Google
                    </button>
                  </MetalFx>
                </form>
              )}

              {!session?.user && (
                <p className="basis-full text-sm text-muted-foreground">
                  Free during early access. Set up your budget with Google, then connect Telegram.
                </p>
              )}
              {userCount >= SOCIAL_PROOF_MIN_USERS && (
                <div className="flex flex-wrap items-center gap-3">
                  <AvatarGroup className="-space-x-3">
                    {AVATAR_SEEDS.map((seed) => (
                      <Image
                        key={seed}
                        src={`https://api.dicebear.com/10.x/glass/svg?seed=${seed}`}
                        alt=""
                        aria-hidden="true"
                        className="inline-block object-cover object-center bg-muted rounded-full size-10 outline-2 outline-border border-2 border-background shadow-sm"
                        width={40}
                        height={40}
                      />
                    ))}
                  </AvatarGroup>
                  <div className="text-xs text-muted-foreground lg:items-center pl-2">
                    <span className="block">
                      Trusted by {userCount.toLocaleString("en-IN")} people
                    </span>
                    <span className="block">tracking their spending</span>
                  </div>
                </div>
              )}
            </div>
          </div>
          <ExpenseExample />
        </div>

        <section id="features" className="scroll-mt-24">
          <ProductPreview pageTheme={pageTheme} />

          <div className="mt-20 gap-x-6 gap-y-14 lg:gap-12 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3">
            {PILLARS.map((pillar) => (
              <div key={pillar.title} className="flex flex-col justify-between h-full">
                <div>
                  <ProductIcon name={pillar.icon} className="mb-3 size-14 drop-shadow-sm" />
                  <h3 className="text-lg font-semibold text-foreground">
                    {pillar.title}
                  </h3>
                  <p className="text-sm mt-3 text-muted-foreground leading-relaxed">
                    {pillar.body}
                  </p>
                </div>
                <ul role="list" className="mt-8 font-medium space-y-3 text-muted-foreground">
                  {pillar.bullets.map((bullet) => (
                    <li key={bullet}>
                      <div className="flex items-center gap-3">
                        <CheckCircle2 className="size-5 text-primary shrink-0" />
                        <span className="text-sm">{bullet}</span>
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </section>
      </div>
    </main>
  );
};

const exampleExpenses = [
  { icon: "chai", name: "Chai", amount: 30 },
  { icon: "auto", name: "Auto", amount: 60 },
  { icon: "biryani", name: "Biryani", amount: 180 },
] as const;

function ExpenseExample() {
  return (
    <figure aria-label="Example of logging three expenses in Telegram" className="mx-auto flex w-full max-w-sm flex-col gap-4">
      <div className="relative mr-3 self-end rounded-2xl rounded-br-sm bg-success py-3 pl-3 pr-12 text-sm font-medium">
        chai 30, auto 60, biryani 180
        <ProductIcon name="plane" className="absolute -right-4 -top-4 size-14 drop-shadow-md" />
      </div>
      <div className="w-[92%] max-w-xs rounded-3xl rounded-bl-md border bg-card px-5 py-4 shadow-xl shadow-foreground/5">
        <div className="flex items-center gap-2 text-sm font-medium">
          <CheckCircle2 className="size-4 text-success-foreground" aria-hidden />
          3 expenses logged
        </div>
        <dl className="my-3 flex flex-col gap-2">
          {exampleExpenses.map(({ icon, name, amount }) => (
            <div key={icon} className="flex items-center justify-between">
              <dt className="flex items-center gap-3">
                <ProductIcon name={icon} className="size-10 sm:size-12 drop-shadow-sm" />
                {name}
              </dt>
              <dd className="font-medium tabular-nums">₹{amount}</dd>
            </div>
          ))}
        </dl>
        <div className="flex items-baseline justify-between border-t border-dashed pt-3 font-semibold">
          Total
          <span className="text-xl">₹270</span>
        </div>
      </div>
    </figure>
  );
}

const PILLARS = [
  {
    icon: "mic",
    title: "Just say it",
    body:
      "Send \"chai 30\" and it's logged. Type or speak in English, Hindi, Manglish or Malayalam — code-mixed is fine, because that's how people actually write.",
    bullets: ["Text or voice notes", "Several spends in one message"],
  },
  {
    icon: "house",
    title: "A budget that fits real life",
    body:
      "Every spend lands in Needs, Wants or Savings, and the cycle follows your payday instead of resetting on the 1st. Rent and subscriptions post themselves.",
    bullets: ["50/30/20, fully adjustable", "Recurring bills and income"],
  },
  {
    icon: "piggyBank",
    title: "See the whole picture",
    body:
      "The dashboard stays in sync with your chat. Filter your history, watch each category, and set money aside for goals you're actually saving towards.",
    bullets: ["Analytics and CSV export", "Savings boxes with a ledger"],
  },
] as const;
