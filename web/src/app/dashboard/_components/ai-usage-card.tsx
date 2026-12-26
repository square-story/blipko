"use client";

import Link from "next/link";
import { useCallback, useEffect, useState, useTransition } from "react";
import { ArrowRight, RefreshCw, Sparkles } from "lucide-react";
import { getAiUsage } from "@/lib/actions/ai-usage";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Meter } from "@/components/ui/meter";
import { cn } from "@/lib/utils";

type Usage = Awaited<ReturnType<typeof getAiUsage>>;

export function AiUsageCard({
  initial,
  detailed = false,
}: {
  initial: Usage;
  detailed?: boolean;
}) {
  const [usage, setUsage] = useState(initial);
  const [pending, start] = useTransition();
  const refresh = useCallback(() => {
    start(async () => {
      setUsage(await getAiUsage().catch(() => null));
    });
  }, []);

  // Returning from Telegram and crossing midnight UTC both invalidate the
  // display. Fetch only usage instead of rerunning all dashboard queries.
  const resetAt = usage?.resetAt;
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === "visible") refresh();
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", onVisible);
    const timer = resetAt
      ? window.setTimeout(
          onVisible,
          Math.max(1000, Date.parse(resetAt) - Date.now() + 500),
        )
      : undefined;
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", onVisible);
      window.clearTimeout(timer);
    };
  }, [refresh, resetAt]);

  const format = new Intl.NumberFormat(usage?.locale);
  return (
    <section
      className="flex flex-col gap-4"
      aria-label="AI usage"
      aria-busy={pending}
    >
      <Card className="gap-4">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Sparkles aria-hidden className="size-4 text-muted-foreground" /> AI
            usage
          </CardTitle>
          <CardDescription>
            One credit per AI-assisted Telegram message
          </CardDescription>
          <CardAction>
            <Button
              variant="ghost"
              size="icon"
              disabled={pending}
              onClick={refresh}
              aria-label="Refresh AI usage"
            >
              <RefreshCw className={cn(pending && "animate-spin")} />
            </Button>
          </CardAction>
        </CardHeader>
        <CardContent className="flex flex-col gap-3" aria-live="polite">
          {!usage ? (
            <p className="text-sm text-muted-foreground">
              Usage is unavailable. Try refreshing in a moment.
            </p>
          ) : usage.limit === 0 ? (
            <p className="text-sm">
              AI messages are disabled. You can still use /status, /report and
              the dashboard.
            </p>
          ) : (
            <>
              <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                <p className="font-medium">
                  <span className="text-2xl font-semibold tabular-nums">
                    {format.format(usage.remaining)}
                  </span>{" "}
                  {usage.remaining === 1 ? "credit" : "credits"} left
                </p>
                <p className="text-sm tabular-nums text-muted-foreground">
                  {format.format(usage.used)} of {format.format(usage.limit)}{" "}
                  used today
                </p>
              </div>
              <Meter
                value={(100 * usage.used) / usage.limit}
                tone={usage.remaining === 0 ? "caution" : "primary"}
                label="Daily AI credits used"
              />
              {usage.remaining === 0 && (
                <p className="text-sm">
                  Daily limit reached. You can still use /status, /report and
                  the dashboard.
                </p>
              )}
            </>
          )}
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
            {usage && usage.limit > 0 && (
              <p className="text-sm text-muted-foreground">
                Resets <time dateTime={usage.resetAt}>{usage.resetLabel}</time>
              </p>
            )}
            {!detailed && (
              <Button variant="link" size="sm" className="px-0" asChild>
                <Link href="/dashboard/account/usage">
                  View usage details <ArrowRight data-icon="inline-end" />
                </Link>
              </Button>
            )}
          </div>
        </CardContent>
      </Card>
      {detailed && usage && (
        <Card>
          <CardHeader>
            <CardTitle>Tokens processed today</CardTitle>
            <CardDescription>
              Tokens measure the text processed by AI. A message can use many
              tokens and still cost one credit.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <dl className="grid grid-cols-3 gap-3">
              {(
                [
                  ["Input", usage.inputTokens],
                  ["Output", usage.outputTokens],
                  ["Total", usage.inputTokens + usage.outputTokens],
                ] as const
              ).map(([label, value]) => (
                <div key={label} className="flex min-w-0 flex-col gap-1">
                  <dt className="text-sm text-muted-foreground">{label}</dt>
                  <dd className="break-all text-xl font-semibold tabular-nums">
                    {format.format(value)}
                  </dd>
                </div>
              ))}
            </dl>
            <p className="mt-4 text-xs text-muted-foreground">
              Includes usage reported by AI models, including conversation
              context. Voice transcription is measured separately.
            </p>
          </CardContent>
        </Card>
      )}
    </section>
  );
}
