"use client";
import { Check, Plus } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { api, ApiClientError } from "@/lib/client";
import { Button } from "./ui";

export function AddToList({ testId, size = "sm" }: { testId: string; size?: "sm" | "md" }) {
  const [state, setState] = useState<"idle" | "busy" | "done">("idle");
  return (
    <Button size={size} variant={state === "done" ? "secondary" : "accent"} loading={state === "busy"} disabled={state === "done"} onClick={async () => {
      setState("busy");
      try {
        await api("/cart", { body: { testId, quantity: 1 } });
        setState("done");
        toast.success("Added to your test list. Attach it when you upload your prescription.");
      } catch (e) {
        setState("idle");
        if (!(e instanceof ApiClientError && e.status === 401)) toast.error(e instanceof Error ? e.message : "Could not add test");
      }
    }}>
      {state === "done" ? <><Check className="h-4 w-4" />Added</> : <><Plus className="h-4 w-4" />Add</>}
    </Button>
  );
}
