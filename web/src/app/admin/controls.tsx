"use client";

import { useState, useTransition, useId, type ReactNode } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogCancel,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { changeAccount, changeSettings } from "./actions";

export function Control({
  action,
  targetId,
  title,
  description,
  children,
}: {
  action: string;
  targetId?: string;
  title: string;
  description: string;
  children?: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  const [error, setError] = useState("");
  const id = useId();
  return (
    <AlertDialog
      open={open}
      onOpenChange={(value) => {
        if (!pending) {
          setError("");
          setOpen(value);
        }
      }}
    >
      <AlertDialogTrigger asChild>
        <Button
          variant={
            action === "suspend"
              ? "destructive"
              : action === "settings"
                ? "default"
                : "outline"
          }
        >
          {title}
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent className="max-h-[90dvh] overflow-y-auto">
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>{description}</AlertDialogDescription>
        </AlertDialogHeader>
        <form
          className="flex flex-col gap-5"
          onSubmit={(event) => {
            event.preventDefault();
            const data = new FormData(event.currentTarget);
            start(async () => {
              try {
                const message = await (targetId
                  ? changeAccount(data)
                  : changeSettings(data));
                if (message) return setError(message);
                setOpen(false);
                toast.success("Changes saved");
              } catch {
                setError("Could not save changes. Refresh and try again.");
              }
            });
          }}
        >
          <input type="hidden" name="action" value={action} />
          {targetId && <input type="hidden" name="targetId" value={targetId} />}
          <FieldGroup>
            {children}
            {action === "allowance" && (
              <Field>
                <FieldLabel htmlFor={id + "limit"}>
                  Daily credits for the next 24 hours
                </FieldLabel>
                <Input
                  id={id + "limit"}
                  type="number"
                  name="limit"
                  required
                  min={0}
                  max={10000}
                />
              </Field>
            )}
            <Field>
              <FieldLabel htmlFor={id}>Reason for change</FieldLabel>
              <Input
                id={id}
                name="reason"
                placeholder="Keep personal information out of the log"
                minLength={3}
                maxLength={160}
                required
              />
            </Field>
          </FieldGroup>
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <AlertDialogFooter>
            <AlertDialogCancel type="button" disabled={pending}>
              Cancel
            </AlertDialogCancel>
            <Button type="submit" disabled={pending}>
              {pending ? "Saving…" : "Confirm change"}
            </Button>
          </AlertDialogFooter>
        </form>
      </AlertDialogContent>
    </AlertDialog>
  );
}
