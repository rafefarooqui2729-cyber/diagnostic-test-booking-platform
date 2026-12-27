import { redirect } from "next/navigation";
import { Suspense } from "react";
import { AdminLoginForm } from "@/app/(site)/auth-forms";
import { SiteFooter, SiteHeader } from "@/components/site";
import { currentUser, homeFor } from "@/server/guard";

export const dynamic = "force-dynamic";
export const metadata = { title: "Admin / Staff Login" };

export default async function AdminLoginPage() {
  const user = await currentUser();
  if (user && (user.role === "super_admin" || user.role === "admin" || user.role === "staff")) {
    redirect(homeFor(user.role));
  }
  return (
    <>
      <SiteHeader />
      <main className="bg-gradient-to-b from-slate-50 to-white">
        <Suspense>
          <AdminLoginForm signedInPatientEmail={user?.role === "patient" ? user.email : null} />
        </Suspense>
      </main>
      <SiteFooter />
    </>
  );
}
