import { AddIncomeButton } from "./_components/add-income-button";
import { ContentLayout } from "@/components/admin-panel/content-layout";
import { TransactionsTabs } from "@/components/transactions-tabs";
import { IncomeTable } from "./income-table";
import { getIncome, getIncomeCategories } from "@/lib/actions/income";

interface PageProps {
  searchParams: Promise<{
    page?: string;
    perPage?: string;
    search?: string;
    sort?: string;
    from?: string;
    to?: string;
    categoryId?: string;
  }>;
}

export default async function Page({ searchParams }: PageProps) {
  const params = await searchParams;
  const page = Number(params.page) || 1;
  const limit = Number(params.perPage) || 10;
  const search = params.search || "";
  const sort = params.sort || "date.desc";
  const from = params.from || "";
  const to = params.to || "";
  const categoryId = params.categoryId || "";

  const [{ data, total, totalAmount, pageCount }, categories] =
    await Promise.all([
      getIncome({ page, limit, search, sort, from, to, categoryId }),
      getIncomeCategories(),
    ]);

  const categoryOptions = categories.map((c) => ({
    label: c.name,
    value: c.id,
  }));

  return (
    <ContentLayout title="Transactions">
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <TransactionsTabs />
          <AddIncomeButton categories={categories} />
        </div>
        <IncomeTable
          data={data}
          pageCount={pageCount}
          total={total}
          totalAmount={totalAmount}
          categories={categories}
          categoryOptions={categoryOptions}
        />
      </div>
    </ContentLayout>
  );
}
