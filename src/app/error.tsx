"use client";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui";

export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const router = useRouter();
  return (
    <div className="mx-auto flex min-h-[60vh] max-w-md flex-col items-center justify-center px-6 text-center">
      <h1 className="text-2xl font-semibold">Something went wrong</h1>
      <p className="mt-2 text-sm text-slate-600">An unexpected error occurred. Your data is safe. Please try again.</p>
      {error.digest && <p className="mt-1 text-xs text-slate-400">Reference: {error.digest}</p>}
      <div className="mt-5 flex gap-2"><Button onClick={reset}>Try again</Button><Button variant="secondary" onClick={() => router.push("/")}>Go home</Button></div>
    </div>
  );
}
