import { Suspense } from "react";
import { RegisterForm } from "../auth-forms";

export const metadata = { title: "register" };
export default function Page() {
  return <Suspense><RegisterForm /></Suspense>;
}
