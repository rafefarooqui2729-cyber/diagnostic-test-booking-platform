import { Suspense } from "react";
import { VerifyView } from "../auth-forms";

export const metadata = { title: "verify email" };
export default function Page() {
  return <Suspense><VerifyView /></Suspense>;
}
