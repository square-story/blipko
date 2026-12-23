import { redirect } from "next/navigation";
import { transactionLink, type TransactionParams } from "../transactions/legacy-link";

export default async function Page({ searchParams }: { searchParams: Promise<TransactionParams> }) {
  redirect(transactionLink(await searchParams, { type: "expense" }));
}
