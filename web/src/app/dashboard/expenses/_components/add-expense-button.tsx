"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { CategoryStat } from "@/lib/actions/categories";
import { EditExpenseModal } from "./edit-expense-modal";

export function AddExpenseButton({ categories, initiallyOpen = false }: {
  categories: CategoryStat[];
  initiallyOpen?: boolean;
}) {
  const [open, setOpen] = useState(initiallyOpen);
  return <>
    <Button onClick={() => setOpen(true)}><Plus className="size-4" />Add Expense</Button>
    <EditExpenseModal categories={categories} open={open} onOpenChange={setOpen} />
  </>;
}
