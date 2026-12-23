import { Suspense } from "react";
import { CatalogBrowser } from "./browser";

export const metadata = { title: "Diagnostic tests" };
export default function TestsPage() {
  return (
    <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6">
      <h1 className="text-3xl font-semibold tracking-tight text-brand-950">Diagnostic tests</h1>
      <p className="mt-2 max-w-2xl text-slate-600">Search the laboratory&apos;s catalogue by name or code. Listing a test here isn&apos;t a recommendation — book the tests your doctor has prescribed.</p>
      <Suspense><CatalogBrowser /></Suspense>
    </div>
  );
}
