import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import type { Role } from "@/lib/constants";
import { COOKIE_NAME, getUserFromToken, type SessionUser } from "./auth";

export const homeFor = (role: Role) => ({ patient: "/dashboard", admin: "/admin", super_admin: "/admin", staff: "/staff" })[role];

export async function currentUser(): Promise<SessionUser | null> {
  return getUserFromToken((await cookies()).get(COOKIE_NAME)?.value);
}

/** Server-side page guard (in addition to API-level authorization). */
export async function requireRole(roles: Role[]): Promise<SessionUser> {
  const user = await currentUser();
  if (!user) redirect("/login");
  if (!roles.includes(user.role)) redirect(homeFor(user.role));
  return user;
}
