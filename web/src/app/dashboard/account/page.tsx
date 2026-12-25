import { auth } from "@/auth";
import { ContentLayout } from "@/components/admin-panel/content-layout";
import { TelegramCard } from "@/components/telegram-card";
import { getBudgetSettings } from "@/lib/actions/budget";
import { AccountSettings, AppearanceCard } from "./account-settings";
import { SettingsNav } from "./settings-nav";
import { StartOverDialog } from "./start-over-dialog";
import { DeleteAccountDialog } from "./delete-account-dialog";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/components/ui/card";

export default async function Page() {
    const [settings, session] = await Promise.all([getBudgetSettings(), auth()]);

    return (
        <ContentLayout title="Settings">
            <div className="mx-auto max-w-3xl space-y-6">
                <SettingsNav current="General" />
                <AccountSettings initial={settings} />
                <AppearanceCard />
                <TelegramCard />
                <Card>
                    <CardHeader>
                        <CardTitle>Restart setup</CardTitle>
                        <CardDescription>Clear your budget, categories and financial history while keeping your account.</CardDescription>
                    </CardHeader>
                    <CardContent><StartOverDialog /></CardContent>
                </Card>
                <Card>
                    <CardHeader>
                        <CardTitle>Account deletion</CardTitle>
                        <CardDescription>Permanently erase your account and its records.</CardDescription>
                    </CardHeader>
                    <CardContent><DeleteAccountDialog email={session?.user?.email ?? null} /></CardContent>
                </Card>
            </div>
        </ContentLayout>
    );
}
