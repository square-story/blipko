"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { IncomeCategoryOption } from "@/lib/actions/income";
import { EditIncomeModal } from "./edit-income-modal";

export function AddIncomeButton({ categories }: { categories: IncomeCategoryOption[] }) {
  const [open, setOpen] = useState(false);
  return <>
    <Button onClick={() => setOpen(true)}><Plus className="size-4" />Add Income</Button>
    <EditIncomeModal categories={categories} open={open} onOpenChange={setOpen} />
  </>;
}
