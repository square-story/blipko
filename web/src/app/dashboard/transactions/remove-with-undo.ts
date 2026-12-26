import { toast } from "@/lib/toast";
import {
  deleteSelectedTransactions,
  undoTransactionDeletion,
} from "./delete-selected";

export async function removeWithUndo(
  rows: Parameters<typeof deleteSelectedTransactions>[0],
  refresh: () => void,
) {
  try {
    const receipt = await deleteSelectedTransactions(rows);
    if (!receipt) throw new Error();
    toast.success(
      rows.length === 1 ? "Transaction deleted" : "Transactions deleted",
      {
        duration: 12000,
        action: {
          label: "Undo",
          onClick: async () => {
            try {
              if (!(await undoTransactionDeletion(rows, receipt)))
                throw new Error();
              refresh();
              toast.success("Deletion undone");
            } catch {
              toast.error(
                "Could not undo. The selection changed or the undo period ended.",
              );
            }
          },
        },
      },
    );
    refresh();
  } catch {
    toast.error("Could not delete the selection. Refresh and try again.");
  }
}
