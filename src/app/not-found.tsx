import Link from "next/link";

export default function NotFound() {
  return (
    <div className="mx-auto flex min-h-[70vh] max-w-md flex-col items-center justify-center px-6 text-center">
      <p className="text-sm font-semibold text-teal-700">404</p>
      <h1 className="mt-2 text-2xl font-semibold">Page not found</h1>
      <p className="mt-2 text-sm text-slate-600">The page you are looking for doesn&apos;t exist or has moved.</p>
      <Link href="/" className="mt-5 rounded-lg bg-brand-800 px-4 py-2 text-sm font-medium text-white">Back to home</Link>
    </div>
  );
}
