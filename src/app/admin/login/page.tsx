import { redirect } from "next/navigation";
import { Suspense } from "react";
import { AdminLoginForm } from "@/app/(site)/auth-forms";
import { DemoCredentials } from "@/components/demo-credentials";
import { SiteFooter, SiteHeader } from "@/components/site";
import { config } from "@/server/config";
import { currentUser, homeFor } from "@/server/guard";

export const dynamic = "force-dynamic";
export const metadata = { title: "Admin / Staff Login" };

export default async function AdminLoginPage() {
  const user = await currentUser();
  if (user && (user.role === "super_admin" || user.role === "admin" || user.role === "staff")) {
    redirect(homeFor(user.role));
  }
  const showDemo = config.demoLoginEnabled;
  return (
    <>
      <SiteHeader />
      <main className="bg-gradient-to-b from-slate-50 to-white">
        <Suspense>
          <AdminLoginForm signedInPatientEmail={user?.role === "patient" ? user.email : null} />
        </Suspense>
        {showDemo && (
          <div className="mx-auto -mt-8 max-w-md px-4 pb-12">
            <DemoCredentials password={config.demoSeedPassword} highlight="staff_admin" />
          </div>
        )}
      </main>
      <SiteFooter />
    </>
  );
}
