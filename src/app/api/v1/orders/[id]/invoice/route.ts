import { route } from "@/server/http";
import { invoiceHtml } from "@/server/services/invoices";
import { uuidSchema } from "@/server/validators";

export const GET = route<{ id: string }>({ roles: ["patient", "admin", "super_admin"] }, async ({ user, params }) => {
  const html = await invoiceHtml(user, uuidSchema.parse(params.id));
  return new Response(html, { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "private, no-store", "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'" } });
});
