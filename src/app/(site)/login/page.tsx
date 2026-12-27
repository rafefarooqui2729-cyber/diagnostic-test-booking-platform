import { Suspense } from "react";
import { DemoCredentials } from "@/components/demo-credentials";
import { config } from "@/server/config";
import { LoginForm } from "../auth-forms";

export const dynamic = "force-dynamic";
export const metadata = { title: "login" };
export default function Page() {
  const showDemo = config.demoLoginEnabled;
  return (
    <>
      <Suspense><LoginForm /></Suspense>
      {showDemo && (
        <div className="mx-auto -mt-8 max-w-md px-4 pb-12">
          <DemoCredentials password={config.demoSeedPassword} highlight="patient" />
        </div>
      )}
    </>
  );
}
