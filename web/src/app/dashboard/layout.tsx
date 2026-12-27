import { AccountMoney } from "@/components/account-money";
import { TypographyProvider } from "@/components/providers/typography-provider";
import { prisma } from "@/lib/prisma";
import AdminPanelLayout from "@/components/admin-panel/admin-panel-layout";
import { isOwner } from "@/lib/admin";
import { ActivityTracker } from "./activity-tracker";
import { auth } from "@/auth";
import { redirect } from "next/navigation";

// Applies privacy mode before first paint so amounts never flash visible.
// Scoped to the dashboard: the root layout also serves marketing, which has no
// money on it. Keyed to the `privacy-settings` zustand persist blob.
const PRIVACY_PREPAINT = `try{if(JSON.parse(localStorage.getItem("privacy-settings")).state.on)document.documentElement.dataset.privacy="on"}catch(e){}`;

export default async function Layout({
    children,
}: Readonly<{
    children: React.ReactNode;
}>) {
    const session = await auth();

    if (!session?.user?.id) {
        redirect("/api/auth/signin?callbackUrl=/dashboard");
    }

    const { openMono, dashboardFontSize, ...money } = await prisma.user.findUniqueOrThrow({
        where: { id: session.user.id },
        select: { currency: true, locale: true, openMono: true, dashboardFontSize: true },
    });

    return (
        <>
            <script dangerouslySetInnerHTML={{ __html: PRIVACY_PREPAINT }} />
            <TypographyProvider key={session.user.id} initial={{ openMono, dashboardFontSize }}>
                <ActivityTracker />
                <AdminPanelLayout user={{ ...session.user, isAdmin: isOwner(session.user.id) }}>
                    <AccountMoney {...money}>{children}</AccountMoney>
                </AdminPanelLayout>
            </TypographyProvider>
        </>
    );
}
