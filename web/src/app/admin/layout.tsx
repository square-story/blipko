import Link from "next/link";
import { ArrowUpRight, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { requireOwner } from "@/lib/admin";
import { Navigation } from "./navigation";

export const metadata = {
  title: "Blipko Admin",
  robots: { index: false, follow: false },
};

export default async function Layout({
  children,
}: {
  children: React.ReactNode;
}) {
  await requireOwner();
  return (
    <div className="min-h-dvh bg-muted/30">
      <header className="border-b bg-background">
        <div className="mx-auto max-w-6xl px-4 sm:px-8">
          <div className="flex items-center gap-3 pt-5 pb-3">
            <Link className="text-xl font-bold tracking-tight" href="/admin">
              Blipko
            </Link>
            <Badge variant="secondary">
              <ShieldCheck />
              Admin
            </Badge>
            <Button asChild className="ml-auto" size="sm" variant="outline">
              <Link href="/dashboard">
                Dashboard
                <ArrowUpRight data-icon="inline-end" />
              </Link>
            </Button>
          </div>
          <Navigation />
        </div>
      </header>
      <main className="mx-auto flex max-w-6xl flex-col gap-5 px-4 py-7 tabular-nums sm:px-8 sm:py-9">
        {children}
      </main>
    </div>
  );
}
