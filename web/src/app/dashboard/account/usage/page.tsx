import { ContentLayout } from "@/components/admin-panel/content-layout";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { getAiUsage } from "@/lib/actions/ai-usage";
import { AiUsageCard } from "../../_components/ai-usage-card";
import { SettingsNav } from "../settings-nav";

export default async function Page() {
  const usage = await getAiUsage();
  return (
    <ContentLayout
      title="Settings"
      breadcrumbs={[
        { label: "Dashboard", href: "/dashboard" },
        { label: "Settings", href: "/dashboard/account" },
        { label: "Usage" },
      ]}
    >
      <div className="mx-auto flex max-w-3xl flex-col gap-6">
        <SettingsNav current="Usage" />
        <AiUsageCard initial={usage} detailed />
        <Card>
          <CardHeader>
            <CardTitle>How credits work</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-3 text-sm">
            <p>
              Each Telegram message that needs AI uses one credit, even if it
              includes multiple expenses. A voice note and its transcription
              share one credit.
            </p>
            <p>
              Dashboard entries, commands such as /status and /report, and typed
              expenses Blipko recognizes without AI use no credits.
            </p>
            <p>
              Credits reset at midnight UTC. A request that reaches the AI
              service still counts if it fails. Automatic Telegram retries share
              the original credit within the same day.
            </p>
          </CardContent>
        </Card>
      </div>
    </ContentLayout>
  );
}
