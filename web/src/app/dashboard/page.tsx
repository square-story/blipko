import { telegramBotUrl } from "@/lib/telegram-link";
import { Suspense } from "react";
import Link from "next/link";
import { ContentLayout } from "@/components/admin-panel/content-layout";
import { getBudgetOverview } from "@/lib/actions/budget";
import { getAiUsage } from "@/lib/actions/ai-usage";
import { AiUsageCard } from "./_components/ai-usage-card";
import { getLatestImportReceipt } from "@/lib/actions/import";
import { getIncomeCategories } from "@/lib/actions/income";
import { getOnboardingTaxonomy } from "@/lib/actions/onboarding";
import { getNeedsReviewExpenses } from "@/lib/actions/expenses";
import { getCategories } from "@/lib/actions/categories";
import { getBoxes } from "@/lib/actions/boxes";
import { getWrappedStats } from "@/lib/actions/wrapped";
import { NeedsReviewInbox } from "./_components/needs-review-inbox";
import { WrappedLauncher } from "./_components/wrapped-launcher";
import { CarryForwardPrompt } from "@/components/carry-forward-prompt";
import { BoxesSummaryCard } from "./_components/boxes-summary-card";
import { ConnectTelegramBanner } from "@/components/connect-telegram-banner";
import {
    Stat,
    StatLabel,
    StatValue,
    StatDescription,
    StatIndicator,
} from "@/components/ui/stat";
import {
    Card,
    CardContent,
    CardDescription,
    CardHeader,
    CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { format } from "date-fns";
import { AnimatedNumber } from "@/components/animated-number";
import { SetupExtras } from "@/components/setup-extras";
import Onboarding from "@/components/onboarding";
import { Skeleton } from "@/components/ui/skeleton";
import { Wallet, TrendingDown, Scale, ArrowRight } from "lucide-react";
import { BUCKET_META, formatMoney } from "@/lib/budget";
import { MeterStrip } from "@/components/ui/meter";
import { BudgetGauge } from "@/components/analytics/charts/budget-gauge";
import { TONE, seriesClass, toneForBucket } from "@/lib/chart-palette";

// Cards that navigate: the Link is the grid item, so it carries the reveal
// animation and the hover/focus affordance.
const CARD_LINK =
    "reveal-rise transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [&>*]:h-full [&>*]:transition-colors hover:[&>*]:border-primary/40";

async function OverviewSection({
    overviewPromise,
}: {
    overviewPromise: ReturnType<typeof getBudgetOverview>;
}) {
    const {
        monthlyIncome,
        expectedIncome,
        incomeThisMonth,
        periodLabel,
        currency,
        buckets,
        totalSpent,
        balance, anchor, balanceTimezone,
        cycleFrom,
        cycleTo,
        recentExpenses,
        categoryBreakdown,
        hasOnboarded,
        onboardingStep,
        offerFirstExpense,
        telegramConnected,
        carryPrompt,
        locale,
    } = await overviewPromise;

    const extras = !hasOnboarded && onboardingStep === "extras";
    const needsReviewPromise = getNeedsReviewExpenses();
    const categoriesPromise = getCategories();

    const [needsReview, categories, boxes, wrapped, taxonomy, incomeCategories, receipt, usage] = await Promise.all([
        needsReviewPromise,
        categoriesPromise,
        getBoxes(),
        hasOnboarded ? getWrappedStats() : Promise.resolve(null),
        !hasOnboarded && !extras ? getOnboardingTaxonomy() : [],
        extras ? getIncomeCategories() : [],
        extras ? getLatestImportReceipt() : null,
        hasOnboarded ? getAiUsage() : null,
    ]);

    const currencyFormat = {
        style: "currency" as const,
        currency,
        trailingZeroDisplay: "stripIfInteger" as const,
    };

    // Transaction links stay scoped to the cycle the cards are reporting on.
    const cycleQs = new URLSearchParams({
        from: String(cycleFrom),
        to: String(cycleTo),
    }).toString();

    return (
        <>
            {!hasOnboarded && !extras && (
                <Onboarding taxonomy={taxonomy} initialCurrency={currency} restarting={onboardingStep === "restart"} />
            )}
            {extras && (
                <SetupExtras
                    initialReceipt={receipt}
                    buckets={buckets}
                    offerFirstExpense={offerFirstExpense}
                    trackedBalance={anchor ? balance : null}
                    categories={categories}
                    incomeCategories={incomeCategories}
                    currency={currency}
                    telegramConnected={telegramConnected}
                />
            )}
            {hasOnboarded && <ConnectTelegramBanner />}
            {wrapped && <WrappedLauncher stats={wrapped} />}
            {hasOnboarded && carryPrompt && (
                <CarryForwardPrompt
                    prompt={carryPrompt}
                    boxes={boxes}
                    currency={currency}
                    locale={locale}
                />
            )}

            <NeedsReviewInbox
                expenses={needsReview} 
                categories={categories} 
                currency={currency} 
            />

            {/* Headline stats */}
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                <Link href={`/dashboard/transactions?type=income&${cycleQs}`} className={`${CARD_LINK} rounded-lg`}>
                    <Stat>
                        <StatLabel>Income This Cycle</StatLabel>
                        <StatValue>
                            <AnimatedNumber value={incomeThisMonth} locales={locale} format={currencyFormat} />
                        </StatValue>
                        <StatDescription>
                            Logged this cycle · budget on{" "}
                            <span data-money>{formatMoney(monthlyIncome, currency)}</span>
                            {monthlyIncome > incomeThisMonth ? (
                                <>
                                    {" "}(expected{" "}
                                    <span data-money>{formatMoney(expectedIncome, currency)}</span>)
                                </>
                            ) : null}
                        </StatDescription>
                        <StatIndicator color="success">
                            <Wallet className="h-4 w-4" />
                        </StatIndicator>
                    </Stat>
                </Link>

                <Link
                    href={`/dashboard/transactions?type=expense&${cycleQs}`}
                    className={`${CARD_LINK} rounded-lg`}
                    style={{ animationDelay: "40ms" }}
                >
                    <Stat>
                        <StatLabel>Spent This Cycle</StatLabel>
                        <StatValue>
                            <AnimatedNumber value={totalSpent} locales={locale} format={currencyFormat} />
                        </StatValue>
                        <StatDescription>{periodLabel}</StatDescription>
                        <StatIndicator color="warning">
                            <TrendingDown className="h-4 w-4" />
                        </StatIndicator>
                    </Stat>
                </Link>

                <Link
                    href="/dashboard/analytics"
                    className={`${CARD_LINK} rounded-lg`}
                    style={{ animationDelay: "80ms" }}
                >
                    <Stat>
                        <StatLabel>{anchor ? "Tracked Balance" : "Balance This Cycle"}</StatLabel>
                        <StatValue className={balance < 0 ? "text-destructive" : undefined}>
                            <span data-money aria-label={new Intl.NumberFormat(locale, currencyFormat).format(balance)}><AnimatedNumber value={balance} locales={locale} format={currencyFormat} /></span>
                        </StatValue>
                        <StatDescription>
                            {anchor ? <>
                                From <span data-money>{new Intl.NumberFormat(locale, currencyFormat).format(anchor.amount)}</span> on {anchor.at.toLocaleDateString(locale, {timeZone:balanceTimezone,day:"numeric",month:"short"})} · Check with /balance
                            </> : <>
                                <span data-money>{formatMoney(incomeThisMonth, currency)}</span> in −{" "}
                                <span data-money>{formatMoney(totalSpent, currency)}</span> out
                            </>}
                        </StatDescription>
                        <StatIndicator color={balance < 0 ? "error" : "success"}>
                            <Scale className="h-4 w-4" />
                        </StatIndicator>
                    </Stat>
                </Link>
            </div>

            {/* Bucket cards */}
            <div className="grid gap-4 md:grid-cols-3">
                {buckets.map((b, i) => {
                    const meta = BUCKET_META[b.bucket];
                    const isSavings = b.bucket === "SAVINGS";
                    // Savings: beating the target is a win, not a warning.
                    const savingsWin = isSavings && b.spent >= b.budget && b.budget > 0;
                    // One rule for the figure and the gauge, so they cannot
                    // disagree. Savings inverts inside toneForBucket.
                    const tone = b.budget > 0 ? toneForBucket(b.bucket, b.pct) : "neutral";
                    return (
                        <Link
                            key={b.bucket}
                            href={`/dashboard/categories?bucket=${b.bucket}`}
                            className={`${CARD_LINK} rounded-xl`}
                            style={{ animationDelay: `${i * 40}ms` }}
                        >
                            <Card>
                                <CardHeader className="pb-2">
                                    <CardTitle className="flex items-center justify-between text-base">
                                        <span>
                                            {meta.emoji} {meta.label}
                                        </span>
                                        <span
                                            className={`text-sm font-medium ${tone === "primary" || tone === "neutral" ? "text-muted-foreground" : TONE[tone]}`}
                                        >
                                            {b.pct}%
                                        </span>
                                    </CardTitle>
                                </CardHeader>
                                <CardContent className="flex flex-col items-center gap-2">
                                    <BudgetGauge
                                        pct={b.pct}
                                        tone={tone}
                                        centerValue={b.spent}
                                        label="spent"
                                        currency={currency}
                                        size={132}
                                        ariaLabel={`${meta.label} budget used`}
                                    />
                                    <div className="text-sm text-muted-foreground">
                                        of <span data-money>{formatMoney(b.budget, currency)}</span>
                                    </div>
                                    <p
                                        className={`text-xs text-center ${savingsWin ? TONE.positive : "text-muted-foreground"}`}
                                        data-money={isSavings && b.remaining === 0 ? undefined : ""}
                                    >
                                        {isSavings
                                            ? b.remaining < 0
                                                ? `🎉 ${formatMoney(Math.abs(b.remaining), currency)} above target`
                                                : b.remaining === 0
                                                    ? "🎉 Target reached"
                                                    : `${formatMoney(b.remaining, currency)} to go`
                                            : b.remaining >= 0
                                                ? `${formatMoney(b.remaining, currency)} left`
                                                : `${formatMoney(Math.abs(b.remaining), currency)} over`}
                                    </p>
                                </CardContent>
                            </Card>
                        </Link>
                    );
                })}
            </div>

            {hasOnboarded && <AiUsageCard initial={usage} />}

            {/* Recent expenses + category breakdown */}
            <div className="grid gap-4 grid-cols-1 lg:grid-cols-2">
                <Card className="reveal-rise">
                    <CardHeader>
                        <CardTitle>Recent Expenses</CardTitle>
                        <CardDescription>Latest spends this cycle</CardDescription>
                    </CardHeader>
                    <CardContent>
                        {recentExpenses.length === 0 ? (
                            <div className="space-y-3 py-8 text-center">
                                <p className="text-sm text-muted-foreground">No expenses logged yet this cycle.</p>
                                <div className="flex flex-wrap justify-center gap-2">
                                    <Button asChild size="sm"><Link href="/dashboard/transactions?add=expense">Add Expense</Link></Button>
                                    <Button asChild size="sm" variant="outline"><Link href={telegramBotUrl}>Open Telegram</Link></Button>
                                </div>
                            </div>
                        ) : (
                            <div className="space-y-3">
                                {recentExpenses.map((e) => (
                                    <div
                                        key={e.id}
                                        className="flex items-center justify-between gap-3"
                                    >
                                        <div className="min-w-0 flex-1">
                                            <div className="flex items-center gap-1.5">
                                                <span className="shrink-0">
                                                    {BUCKET_META[e.bucket].emoji}
                                                </span>
                                                <span className="truncate text-sm font-medium">
                                                    {e.categoryName ?? BUCKET_META[e.bucket].label}
                                                </span>
                                            </div>
                                            {e.note && (
                                                <p className="truncate text-xs text-muted-foreground">
                                                    {e.note}
                                                </p>
                                            )}
                                        </div>
                                        <div className="shrink-0 text-right">
                                            <div className="text-sm font-medium" data-money>
                                                {formatMoney(e.amount, currency)}
                                            </div>
                                            <div className="text-xs text-muted-foreground">
                                                {format(new Date(e.date), "MMM d")}
                                            </div>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        )}

                        <Button
                            asChild
                            variant="ghost"
                            size="sm"
                            className="mt-4 h-auto px-0 text-xs font-medium text-muted-foreground hover:bg-transparent hover:text-foreground"
                        >
                            <Link href={`/dashboard/transactions?${cycleQs}`}>
                                View all transactions
                                <ArrowRight className="h-3 w-3" />
                            </Link>
                        </Button>
                    </CardContent>
                </Card>

                <Link
                    href="/dashboard/analytics"
                    className="reveal-rise rounded-xl transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    style={{ animationDelay: "40ms" }}
                >
                    <Card className="h-full transition-colors hover:border-primary/40">
                        <CardContent className="flex h-full flex-col justify-between pt-6">
                            <div>
                                <div className="flex items-center justify-between gap-2">
                                    <h3 className="text-balance text-sm font-bold text-foreground">Top Categories</h3>
                                    <Badge
                                        variant="secondary"
                                        className="bg-amber-50 text-amber-700 ring-1 ring-amber-500/30 dark:bg-amber-400/10 dark:text-amber-300 dark:ring-amber-400/20"
                                    >
                                        This Month
                                    </Badge>
                                </div>

                                <p className="text-pretty mt-2 flex items-baseline gap-2">
                                    <span className="text-xl text-foreground" data-money>{formatMoney(totalSpent, currency)}</span>
                                    <span className="text-sm text-muted-foreground">total spent</span>
                                </p>

                                {categoryBreakdown.length === 0 ? (
                                    <p className="py-8 text-center text-sm text-muted-foreground">
                                        No category spend yet.
                                    </p>
                                ) : (
                                    <>
                                        <div className="mt-4">
                                            <p className="text-pretty text-sm font-medium text-foreground">
                                                Category breakdown
                                            </p>
                                            {/* Every category gets a segment so the bar spans the full width. */}
                                            <MeterStrip
                                                className="mt-2"
                                                segments={categoryBreakdown.map((c, index) => ({
                                                    label: c.name,
                                                    value: totalSpent > 0 ? (c.value / totalSpent) * 100 : 0,
                                                    className: seriesClass(index),
                                                }))}
                                            />
                                        </div>

                                        <ul role="list" className="mt-5 space-y-2">
                                            {categoryBreakdown.slice(0, 6).map((c, index) => {
                                                const pct = totalSpent > 0 ? (c.value / totalSpent) * 100 : 0;
                                                return (
                                                    <li key={c.name} className="flex items-center gap-2 text-xs">
                                                        <span
                                                            className={`${seriesClass(index)} size-2.5 rounded-xs`}
                                                            aria-hidden="true"
                                                        />
                                                        <span className="text-foreground flex-1">{c.name}</span>
                                                        <span className="text-muted-foreground">
                                                            <span data-money>{formatMoney(c.value, currency)}</span> / {pct.toFixed(1)}%
                                                        </span>
                                                    </li>
                                                );
                                            })}
                                        </ul>
                                    </>
                                )}
                            </div>

                            <p className="mt-5 flex items-center gap-1 text-xs font-medium text-muted-foreground">
                                {categoryBreakdown.length > 6
                                    ? `View all ${categoryBreakdown.length} categories`
                                    : "View analytics"}
                                <ArrowRight className="h-3 w-3" />
                            </p>
                        </CardContent>
                    </Card>
                </Link>
            </div>

            {/* Boxes summary */}
            {boxes.length > 0 && (
                <BoxesSummaryCard boxes={boxes} currency={currency} />
            )}
        </>
    );
}

export default function Page() {
    const overviewPromise = getBudgetOverview();

    return (
        <ContentLayout title="Dashboard">
            <div className="flex flex-col gap-4 p-4 md:p-8 pt-6">
                {/* This one boundary covers the whole section, so the fallback
                    has to stand in for both rows: the headline stats on their
                    md:2 lg:3 grid, then the buckets on md:3. It previously
                    rendered only the stat row, so the buckets popped in with no
                    placeholder at all. */}
                <Suspense
                    fallback={
                        <div className="flex flex-col gap-4">
                            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                                {[...Array(3)].map((_, i) => (
                                    <Skeleton key={i} className="h-24 rounded-lg" />
                                ))}
                            </div>
                            <div className="grid gap-4 md:grid-cols-3">
                                {[...Array(3)].map((_, i) => (
                                    <Skeleton key={i} className="h-64 rounded-xl" />
                                ))}
                            </div>
                        </div>
                    }
                >
                    <OverviewSection overviewPromise={overviewPromise} />
                </Suspense>
            </div>
        </ContentLayout>
    );
}
