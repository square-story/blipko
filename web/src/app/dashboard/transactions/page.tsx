import { getLatestImportReceipt } from "@/lib/actions/import";
import { ImportWizard } from "../import/_components/import-wizard";
import { TransactionExport } from "../account/data/transaction-export";
import Link from "next/link";
import { redirect } from "next/navigation";
import { X } from "lucide-react";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { getLedgerCounts, getLedgerRows, ledgerDateBound } from "@/lib/transaction-ledger";
import { getCategories } from "@/lib/actions/categories";
import { getIncomeCategories } from "@/lib/actions/income";
import { zonedYmd } from "@/lib/time";
import { ContentLayout } from "@/components/admin-panel/content-layout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DatePicker } from "@/components/date-picker";
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { transactionLink, type TransactionParams } from "./legacy-link";
import { LedgerTable, AddTransaction } from "./transaction-table";

export default async function Page({ searchParams }: { searchParams: Promise<TransactionParams> }) {
  const session = await auth();
  if (!session?.user?.id) redirect("/api/auth/signin?callbackUrl=/dashboard/transactions");
  const userId = session.user.id;
  const params = await searchParams;
  const value = (key: string) => typeof params[key] === "string" ? params[key] : undefined;
  const [user, categories, incomeCategories] = await Promise.all([
    prisma.user.findUniqueOrThrow({where:{id:userId},select:{timezone:true,currency:true,locale:true}}),
    getCategories(),getIncomeCategories(),
  ]);
  const tool = value("tool");
  const receipt = tool === "import" || tool === "export" ? await getLatestImportReceipt() : null;
  const type = params.type === "expense" || params.type === "income" ? params.type : "all";
  const from = ledgerDateBound(value("from"),user.timezone);
  const to = ledgerDateBound(value("to"),user.timezone,true);
  const filters = {type, from, to, categoryId:value("categoryId"),bucket:value("bucket"),search:value("search"),sort:value("sort")} as const;
  const counts = await getLedgerCounts(userId,filters);
  const perPage = Math.max(1,Math.min(100, Math.floor(Number(value("perPage"))) || 10));
  const pages = Math.max(1,Math.ceil(counts.total/perPage));
  const page = Math.max(1, Math.min(pages, Math.floor(Number(value("page"))) || 1));
  const rows = await getLedgerRows(userId,filters,{offset:(page-1)*perPage,limit:perPage});
  const initialType = value("add") === "1" ? (type === "income" ? "income" : "expense") : value("add");
  const categoryIds = value("categoryId") || "";
  const buckets = value("bucket") || "";
  return <ContentLayout title="Transactions">
    <div className="min-w-0 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Tabs value={type}>
          <TabsList aria-label="Transaction type">
          {(["all","income","expense"] as const).map((kind) =>
            <TabsTrigger key={kind} value={kind} asChild>
              <Link href={transactionLink(params,{type:kind === "all" ? undefined : kind, page:undefined, add:undefined, categoryId:undefined,bucket:undefined})}>
              {kind === "all" ? "All" : kind === "income" ? "Income" : "Expenses"}
              </Link>
            </TabsTrigger>)}
          </TabsList>
        </Tabs>
        <div className="flex flex-wrap items-center gap-2">
          {(["import","export"] as const).map(action => (
            <Button key={action} variant="outline" asChild>
              <Link scroll={false} href={transactionLink(params, { tool: action, add: undefined })}>
                {action === "import" ? "Import CSV" : "Export CSV"}
              </Link>
            </Button>
          ))}
          <AddTransaction categories={categories} incomeCategories={incomeCategories} initialType={initialType}/>
        </div>
      </div>
      {(tool === "import" || tool === "export") && (
        <section className="flex min-w-0 flex-col gap-2" aria-label="CSV tools">
          <Button variant="ghost" className="self-end" asChild>
            <Link scroll={false} href={transactionLink(params, { tool: undefined, add: undefined })}>
              <X data-icon="inline-start" />Close CSV tools
            </Link>
          </Button>
          {tool === "import"
            ? <ImportWizard currency={user.currency} categories={categories} incomeCategories={incomeCategories} initialReceipt={receipt} />
            : <>
              <p className="text-sm text-muted-foreground">Choose what to export below. Table filters apply only to the list.</p>
              <TransactionExport timezone={user.timezone} revision={JSON.stringify(receipt)} />
            </>}
        </section>
      )}
      <form key={`filters-${transactionLink(params)}`} action="/dashboard/transactions" className="grid grid-cols-2 items-end gap-2 sm:flex sm:flex-wrap [&>label]:min-w-0">
        {type !== "all" && <input type="hidden" name="type" value={type}/>}
        {filters.sort && <input type="hidden" name="sort" value={filters.sort}/>}
        <input type="hidden" name="perPage" value={perPage}/>
        <label className="col-span-2 grid gap-1 text-xs">Search<Input className="h-10 w-full sm:h-9 sm:w-48" type="search" name="search" defaultValue={filters.search} placeholder="Search transactions"/></label>
        <label className="grid gap-1 text-xs">From<DatePicker label="From" name="from" defaultValue={from ? zonedYmd(from,user.timezone) : ""}/></label>
        <label className="grid gap-1 text-xs">To<DatePicker label="To" name="to" defaultValue={to ? zonedYmd(to,user.timezone) : ""}/></label>
        <label className="col-span-2 grid max-w-full gap-1 text-xs">Category
          <Select name="categoryId" defaultValue={categoryIds || undefined}>
            <SelectTrigger aria-label="Category" className="w-full sm:w-52"><SelectValue placeholder="All categories" /></SelectTrigger>
            <SelectContent>
              {categoryIds.includes(".") && <SelectItem value={categoryIds}>Selected categories</SelectItem>}
              {type !== "income" && <SelectGroup><SelectLabel>Expense categories</SelectLabel>{categories.map(c=><SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}</SelectGroup>}
              {type !== "expense" && <SelectGroup><SelectLabel>Income categories</SelectLabel>{incomeCategories.map(c=><SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}</SelectGroup>}
            </SelectContent>
          </Select>
        </label>
        {type !== "income" && <label className="grid gap-1 text-xs">Bucket
          <Select name="bucket" defaultValue={buckets || undefined}>
            <SelectTrigger aria-label="Bucket" className="w-full sm:w-36"><SelectValue placeholder="All buckets" /></SelectTrigger>
            <SelectContent>
              {buckets.includes(".") && <SelectItem value={buckets}>Selected buckets</SelectItem>}
              <SelectItem value="NEEDS">Needs</SelectItem><SelectItem value="WANTS">Wants</SelectItem><SelectItem value="SAVINGS">Savings</SelectItem>
            </SelectContent>
          </Select>
        </label>}
        <Button type="submit" variant="outline">Apply filters</Button>
        {(from || to || categoryIds || buckets || filters.search) && <Button type="button" variant="secondary" asChild>
          <Link href={transactionLink({type})}><X data-icon="inline-start" />Clear filters</Link>
        </Button>}
      </form>
      <LedgerTable key={`table-${transactionLink(params)}`} rows={rows} categories={categories} incomeCategories={incomeCategories} params={params} page={page} perPage={perPage} pages={pages} counts={counts} {...user}/>
    </div>
  </ContentLayout>;
}
