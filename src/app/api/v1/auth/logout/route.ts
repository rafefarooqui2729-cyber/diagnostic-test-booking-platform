import { destroySession, sessionCookie, tokenFromCookieHeader } from "@/server/auth";
import { json, publicRoute } from "@/server/http";

export const POST = publicRoute({}, async ({ req }) => {
  await destroySession(tokenFromCookieHeader(req.headers.get("cookie")));
  return json({ message: "Signed out", headers: { "Set-Cookie": sessionCookie("", null) } });
});
