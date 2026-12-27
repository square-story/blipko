import { Field, FieldLabel, FieldDescription } from "@/components/ui/field";
import { Switch } from "@/components/ui/switch";
import { Input } from "@/components/ui/input";
import { requireOwner } from "@/lib/admin";
import { prisma } from "@/lib/prisma";
import { Heading, Stats, Panel, Audit, usd } from "../shared";
import { Control } from "../controls";

export default async function Settings() {
  await requireOwner();
  const [settings, policy, audit] = await Promise.all([
    prisma.adminSettings.findUnique({ where: { id: 1 } }),
    prisma.aiUsagePolicy.findUnique({ where: { id: 1 } }),
    prisma.adminAudit.findMany({ orderBy: { createdAt: "desc" }, take: 25 }),
  ]);
  const voice = settings?.voice ?? true;
  const reminders = settings?.reminders ?? true;
  return (
    <>
      <Heading
        title="Settings"
        description="Operational controls for all accounts."
      />
      <Stats
        items={[
          [
            "Daily AI limit",
            settings?.dailyLimit ?? policy?.dailyLimit ?? "—",
            settings?.dailyLimit != null ? "Admin override" : "Bot default",
          ],
          [
            "Voice",
            voice ? "Allowed" : "Paused",
            "Requires transcription keys",
          ],
          [
            "Reminders",
            reminders ? "Allowed" : "Paused",
            "Scheduled notifications",
          ],
          [
            "Daily cost alert",
            usd(settings?.budgetUsd),
            settings?.budgetUsd ? "Estimated USD" : "No threshold",
          ],
        ]}
      />
      <Panel
        title="Service controls"
        description="A zero credit limit pauses AI requests for everyone. Non-AI commands and dashboard entries remain available."
      >
        <Control
          action="settings"
          title="Edit controls"
          description="Applies to all users. Leave numeric fields blank to use the bot default and disable the cost alert."
        >
          <Field>
            <FieldLabel htmlFor="dailyLimit">
              Daily AI credits per account
            </FieldLabel>
            <Input
              type="number"
              name="dailyLimit"
              id="dailyLimit"
              min={0}
              max={10000}
              placeholder={String(policy?.dailyLimit ?? "Bot default")}
              defaultValue={settings?.dailyLimit ?? ""}
            />
          </Field>
          <Field>
            <FieldLabel htmlFor="budgetUsd">
              Daily spending alert (USD)
            </FieldLabel>
            <Input
              type="number"
              name="budgetUsd"
              id="budgetUsd"
              min={0.01}
              step={0.01}
              max={1000000}
              defaultValue={settings?.budgetUsd ?? ""}
            />
            <FieldDescription>
              Requires Telegram alerts and pricing on the bot. This does not cap
              spending.
            </FieldDescription>
          </Field>
          <Field orientation="horizontal">
            <Switch id="voice" name="voice" defaultChecked={voice} />
            <FieldLabel htmlFor="voice">Voice transcription</FieldLabel>
          </Field>
          <Field orientation="horizontal">
            <Switch
              id="reminders"
              name="reminders"
              defaultChecked={reminders}
            />
            <FieldLabel htmlFor="reminders">
              Budget reminders, cycle reports and savings alerts
            </FieldLabel>
          </Field>
        </Control>
      </Panel>
      <Audit rows={audit} />
    </>
  );
}
