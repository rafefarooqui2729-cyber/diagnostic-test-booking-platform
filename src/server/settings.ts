import { eq } from "drizzle-orm";
import { db } from "@/db";
import { settings } from "@/db/schema";

export interface LabSettings {
  name: string;
  tagline: string;
  phone: string;
  email: string;
  address: string;
  hours: string;
  homeCollectionCharge: number;
  privacyContact: string;
  /** Configurable, factual "why choose us" claims. Edit in Admin → Settings. */
  claims: { title: string; text: string }[];
  /** Compliance statement shown in footer; empty by default (no unverified claims). */
  complianceNote: string;
}

export const DEFAULT_LAB: LabSettings = {
  name: "CarePoint Diagnostics",
  tagline: "Upload your prescription. We confirm the tests, you book collection.",
  phone: "+91 00000 00000",
  email: "support@carepoint.example",
  address: "Demo address – update in Admin → Settings",
  hours: "Mon–Sat 07:00–19:00",
  homeCollectionCharge: 100,
  privacyContact: "privacy@carepoint.example",
  claims: [
    { title: "Prescription-first booking", text: "Our team reads your prescription and confirms every test and price with you before anything is booked." },
    { title: "Transparent quotations", text: "You see each test, quantity and price, plus any collection charge or discount, and you choose whether to accept." },
    { title: "Home or in-lab collection", text: "Choose a date and time slot for home sample collection in serviceable areas, or visit the laboratory." },
    { title: "Private by design", text: "Prescriptions are stored encrypted, are never public, and are only visible to you and authorised laboratory staff." },
  ],
  complianceNote: "",
};

export interface PaymentSettings {
  cash_on_collection: boolean;
  pay_at_lab: boolean;
  online: boolean;
}
export const DEFAULT_PAYMENTS: PaymentSettings = { cash_on_collection: true, pay_at_lab: true, online: true };

export async function getSetting<T>(key: string, fallback: T): Promise<T> {
  const [row] = await db.select().from(settings).where(eq(settings.key, key));
  return row ? ({ ...fallback, ...(row.value as object) } as T) : fallback;
}
export async function setSetting(key: string, value: unknown) {
  await db.insert(settings).values({ key, value }).onConflictDoUpdate({ target: settings.key, set: { value, updatedAt: new Date() } });
}
export const getLab = () => getSetting<LabSettings>("lab", DEFAULT_LAB);
export const getPaymentSettings = () => getSetting<PaymentSettings>("payments", DEFAULT_PAYMENTS);
