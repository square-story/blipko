"use client";

import { useEffect, useTransition } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DatePicker, fromDatePickerValue, toDatePickerValue } from "@/components/date-picker";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import {
  ResponsiveModal,
  ResponsiveModalContent,
  ResponsiveModalHeader,
  ResponsiveModalTitle,
  ResponsiveModalDescription,
  ResponsiveModalFooter,
} from "@/components/ui/responsive-modal";
import { createExpense, updateExpense, type ExpenseData } from "@/lib/actions/expenses";
import {
  expenseCreateSchema,
  type ExpenseCreateInput,
} from "@/lib/validations/expense";
import type { CategoryStat } from "@/lib/actions/categories";
import { CategoryCombobox } from "@/components/category-combobox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "@/lib/toast";

interface EditExpenseModalProps {
  expense?: ExpenseData;
  categories: CategoryStat[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function EditExpenseModal({
  expense,
  categories,
  open,
  onOpenChange,
}: EditExpenseModalProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const form = useForm<ExpenseCreateInput>({
    resolver: zodResolver(expenseCreateSchema),
    defaultValues: {
      amount: expense?.amount ?? 0,
      date: expense?.date ?? new Date(),
      categoryId: expense?.categoryId ?? undefined,
      note: expense?.note ?? "",
      bucket: expense?.bucket ?? "NEEDS",
    },
  });

  useEffect(() => {
    if (open) {
      form.reset({
        amount: expense?.amount ?? 0,
        date: expense?.date ?? new Date(),
        categoryId: expense?.categoryId ?? undefined,
        note: expense?.note ?? "",
        bucket: expense?.bucket ?? "NEEDS",
      });
    }
  }, [open, expense, form]);

  const onSubmit = (data: ExpenseCreateInput) => {
    startTransition(async () => {
      const res = expense ? await updateExpense(expense.id, data) : await createExpense(data);
      if (!res.success) {
        toast.error(res.message ?? "Failed to update expense");
        return;
      }
      const movedToBox = "movedToBox" in res ? res.movedToBox : undefined;
      toast.success(
        movedToBox ? `Moved to "${movedToBox}"` : expense ? "Expense updated" : "Expense added",
      );
      onOpenChange(false);
      router.refresh();
    });
  };

  return (
    <ResponsiveModal open={open} onOpenChange={onOpenChange}>
      <ResponsiveModalContent>
        <ResponsiveModalHeader>
          <ResponsiveModalTitle>{expense ? "Edit Expense" : "Add Expense"}</ResponsiveModalTitle>
          <ResponsiveModalDescription>
            {expense ? "Update the amount, date, category, or note for this expense." : "Record a one-off expense. A chosen category sets its budget bucket."}
          </ResponsiveModalDescription>
        </ResponsiveModalHeader>
        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <FormField
                control={form.control}
                name="amount"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Amount</FormLabel>
                    <FormControl>
                      <Input
                        type="number"
                        step="0.01"
                        {...field}
                        onChange={(e) => field.onChange(Number(e.target.value))}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="date"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Date</FormLabel>
                    <FormControl>
                      <DatePicker
                        label="Date"
                        value={toDatePickerValue(field.value)}
                        onChange={(value) => field.onChange(fromDatePickerValue(value))}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              {!expense && <FormField
                control={form.control}
                name="bucket"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Bucket (when uncategorised)</FormLabel>
                    <Select value={field.value} onValueChange={field.onChange}>
                      <FormControl><SelectTrigger><SelectValue /></SelectTrigger></FormControl>
                      <SelectContent>
                        <SelectItem value="NEEDS">Needs</SelectItem>
                        <SelectItem value="WANTS">Wants</SelectItem>
                        <SelectItem value="SAVINGS">Savings</SelectItem>
                      </SelectContent>
                    </Select>
                    <FormMessage />
                  </FormItem>
                )}
              />}

              <FormField
                control={form.control}
                name="categoryId"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Category</FormLabel>
                    <CategoryCombobox
                      categories={categories}
                      value={field.value}
                      onChange={(id) => field.onChange(id)}
                    />
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>

            <FormField
              control={form.control}
              name="note"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Note (Optional)</FormLabel>
                  <FormControl>
                    <Input placeholder="chai, groceries, etc." {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <ResponsiveModalFooter>
              <Button type="submit" disabled={isPending} className="w-full sm:w-auto">
                {isPending ? "Saving…" : expense ? "Save Changes" : "Add Expense"}
              </Button>
            </ResponsiveModalFooter>
          </form>
        </Form>
      </ResponsiveModalContent>
    </ResponsiveModal>
  );
}
