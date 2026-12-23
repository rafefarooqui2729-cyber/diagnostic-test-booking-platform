import { decodeJwt } from "jose";

/** Reads the (already verified by the route wrapper) session id from the token. */
export function jwtDecode(token: string | null): string | null {
  if (!token) return null;
  try {
    return (decodeJwt(token).sid as string) ?? null;
  } catch {
    return null;
  }
}
