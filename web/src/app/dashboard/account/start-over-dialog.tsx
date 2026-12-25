"use client";

import { useState, useTransition } from "react";
import { RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { startOver } from "@/lib/actions/start-over";
import { DownloadArchiveButton } from "./data-card";

export function StartOverDialog() {
  const [open, setOpen] = useState(false);
  const [confirmation, setConfirmation] = useState("");
  const [error, setError] = useState("");
  const [pending, startTransition] = useTransition();

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (pending) return;
        setOpen(next);
        setConfirmation("");
        setError("");
      }}
    >
      <DialogTrigger asChild>
        <Button variant="outline" size="sm">
          <RotateCcw aria-hidden /> Start over
        </Button>
      </DialogTrigger>
      <DialogContent
        className="max-h-[calc(100dvh-2rem)] grid-cols-1 overflow-y-auto max-sm:p-4"
        showCloseButton={!pending}
      >
        <DialogHeader>
          <DialogTitle>Reset your budget?</DialogTitle>
          <DialogDescription>
            This permanently deletes your budget data and restarts setup. You
            can’t undo it.
          </DialogDescription>
        </DialogHeader>
        <ul className="flex list-disc flex-col gap-2 pl-5 text-sm">
          <li>
            All transactions, statement imports, recurring rules, savings boxes
            and their balances
          </li>
          <li>
            Your categories, learned rules, income settings, payday and budget
            split
          </li>
          <li>
            Reminders, reports, pending actions and Blipko’s copy of your bot
            chat history
          </li>
        </ul>
        <p className="text-sm text-muted-foreground">
          You keep your sign-in, currency, time zone and Telegram connection.
          Messages in Telegram stay there.
        </p>
        <div>
          <DownloadArchiveButton />
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="reset-confirm">Type RESET to confirm</Label>
          <Input
            id="reset-confirm"
            autoComplete="off"
            value={confirmation}
            disabled={pending}
            onChange={(event) => setConfirmation(event.target.value)}
          />
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
        </div>
        <DialogFooter>
          <DialogClose asChild>
            <Button variant="outline" disabled={pending}>
              Cancel
            </Button>
          </DialogClose>
          <Button
            variant="destructive"
            disabled={pending || confirmation !== "RESET"}
            onClick={() =>
              startTransition(async () => {
                const result = await startOver(confirmation);
                setError(result.error);
              })
            }
          >
            {pending ? "Resetting…" : "Delete data and restart"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
