import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { Toaster } from "sonner";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "CarePoint Diagnostics – Book diagnostic tests with your prescription", template: "%s · CarePoint Diagnostics" },
  description: "Upload your doctor's prescription, get a confirmed quotation, and book home sample collection or a laboratory visit.",
};
export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#0d2c4a" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body className="antialiased">
        {children}
        <Toaster position="top-right" richColors closeButton />
      </body>
    </html>
  );
}
