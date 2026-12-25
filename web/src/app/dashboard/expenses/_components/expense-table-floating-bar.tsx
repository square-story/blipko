"use client";

import type { Table } from "@tanstack/react-table";
import { Trash } from "lucide-react";
import * as React from "react";

import {
    DataTableActionBar,
    DataTableActionBarAction,
    DataTableActionBarSelection,
} from "@/components/data-table/data-table-action-bar";
import { toast } from "@/lib/toast";
import { ExpenseData, deleteExpenses } from "@/lib/actions/expenses";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { useMoney } from "@/components/account-money";

interface ExpenseTableFloatingBarProps {
    table: Table<ExpenseData>;
}

export function ExpenseTableFloatingBar({
    table,
}: ExpenseTableFloatingBarProps) {
  const formatMoney = useMoney();
    const [isPending, startTransition] = React.useTransition();
    const [confirmOpen, setConfirmOpen] = React.useState(false);

    const handleDelete = React.useCallback(() => {
        startTransition(async () => {
            const selectedRows = table.getFilteredSelectedRowModel().rows;
            const ids = selectedRows.map((row) => row.original.id);

            const result = await deleteExpenses(ids);
            if (result.success) {
                toast.success(`Deleted ${ids.length} expense${ids.length !== 1 ? "s" : ""}`);
            } else {
                toast.error(result.message ?? "Failed to delete");
            }
            table.toggleAllRowsSelected(false);
        });
    }, [table]);

    const selectedTotal = table
        .getFilteredSelectedRowModel()
        .rows.reduce((sum, row) => sum + row.original.amount, 0);

    return (
        <DataTableActionBar table={table}>
            <DataTableActionBarSelection table={table} />
            <span className="whitespace-nowrap text-xs tabular-nums text-muted-foreground" data-money>
                {formatMoney(selectedTotal)}
            </span>
            <DataTableActionBarAction
                onClick={() => setConfirmOpen(true)}
                isPending={isPending}
                className="text-red-600 hover:bg-red-600/10 hover:text-red-700"
                tooltip="Delete expenses"
            >
                <Trash className="size-4" />
                <span className="sr-only">Delete</span>
            </DataTableActionBarAction>
            <ConfirmDialog
                open={confirmOpen}
                onOpenChange={setConfirmOpen}
                title="Delete selected expenses?"
                description="The selected expenses will be removed. This can't be undone."
                onConfirm={handleDelete}
            />
        </DataTableActionBar>
    );
}
