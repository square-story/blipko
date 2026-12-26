import { ContentLayout } from "@/components/admin-panel/content-layout";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/components/ui/card";
import { getCategories } from "@/lib/actions/categories";
import { getIncomeCategories } from "@/lib/actions/income";
import { getLatestImportReceipt } from "@/lib/actions/import";
import { getBudgetSettings } from "@/lib/actions/budget";
import { ImportWizard } from "../../import/_components/import-wizard";
import { SettingsNav } from "../settings-nav";
import { DownloadArchiveButton } from "../data-card";
import { TransactionExport } from "./transaction-export";

export default async function Page() {
  const [categories, incomeCategories, receipt, settings] = await Promise.all([
    getCategories(), getIncomeCategories(), getLatestImportReceipt(), getBudgetSettings(),
  ]);
  return (
    <ContentLayout title="Settings" breadcrumbs={[
      { label: "Dashboard", href: "/dashboard" },
      { label: "Settings", href: "/dashboard/account" },
      { label: "Data" },
    ]}>
      <div className="mx-auto max-w-4xl space-y-6">
        <SettingsNav current="Data" />
        <section id="import" aria-label="Import bank statement" className="scroll-mt-20">
          <ImportWizard currency={settings.currency} categories={categories} incomeCategories={incomeCategories} initialReceipt={receipt} />
        </section>
        <TransactionExport timezone={settings.timezone} revision={JSON.stringify(receipt)} />
        <Card id="archive" tabIndex={-1} className="scroll-mt-20">
          <CardHeader>
            <CardTitle>Account archive</CardTitle>
            <CardDescription>Get a JSON copy of your Blipko records, settings and chat history.</CardDescription>
          </CardHeader>
          <CardContent><DownloadArchiveButton /></CardContent>
        </Card>
      </div>
    </ContentLayout>
  );
}
