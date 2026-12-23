"use client";

import { useTransition } from "react";
import { Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { exportMyData } from "@/lib/actions/user";
import { toast } from "@/lib/toast";

export function DownloadArchiveButton() {
  const [pending, startDownload] = useTransition();
  const download = () => startDownload(async () => {
    try {
      const res = await exportMyData();
      if (!res.success || !res.json) {
        toast.error(res.message ?? "Could not download the archive.");
        return;
      }
      const url = URL.createObjectURL(new Blob([res.json], { type: "application/json" }));
      const a = document.createElement("a");
      a.href = url;
      a.download = `blipko-archive-${new Date().toLocaleDateString("en-CA")}.json`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      toast.error("Could not download the archive. Please try again.");
    }
  });
  return (
    <Button variant="outline" size="sm" onClick={download} disabled={pending}>
      <Download aria-hidden="true" />
      {pending ? "Preparing archive…" : "Download account archive (JSON)"}
    </Button>
  );
}
