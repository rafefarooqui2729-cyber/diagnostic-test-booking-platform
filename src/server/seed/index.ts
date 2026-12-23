import { eq, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  addresses, categories, invoices, notifications, orderItems, orders, orderStatusHistory, packages, packageTests, payments,
  prescriptions, quoteItems, quotes, serviceAreas, slots, supportTickets, tests, users,
} from "@/db/schema";
import type { OrderStatus } from "@/lib/constants";
import { hashPassword, sha256 } from "../auth";
import { DEFAULT_LAB, setSetting, DEFAULT_PAYMENTS } from "../settings";
import { newStorageKey, storage } from "../storage";
import { addDays, labNow, makeRef } from "../util";
import { slugify } from "../validators";

const CATS = ["Blood Tests", "Diabetes Tests", "Thyroid Tests", "Lipid Profile", "Liver Function", "Kidney Function", "Complete Blood Count", "Hormonal Tests", "Vitamin Tests", "Urine Tests", "Cardiac Tests", "Preventive Health Packages"];

// [code, name, category, price, sample, turnaround, fastingHours|0, preparation]
type T = [string, string, string, number, string, string, number, string];
const TESTS: T[] = [
  ["CBC01", "Complete Blood Count (CBC)", "Complete Blood Count", 350, "Blood (EDTA)", "Same day", 0, ""],
  ["HGB01", "Haemoglobin (Hb)", "Complete Blood Count", 120, "Blood (EDTA)", "Same day", 0, ""],
  ["ESR01", "Erythrocyte Sedimentation Rate (ESR)", "Complete Blood Count", 150, "Blood (EDTA)", "Same day", 0, ""],
  ["BLD01", "Blood Group & Rh Factor", "Blood Tests", 200, "Blood (EDTA)", "Same day", 0, ""],
  ["CRP01", "C-Reactive Protein (CRP)", "Blood Tests", 550, "Blood (Serum)", "24 hours", 0, ""],
  ["FBS01", "Fasting Blood Sugar (FBS)", "Diabetes Tests", 100, "Blood (Fluoride)", "Same day", 8, "Fasting is typically requested – confirm instructions with the laboratory."],
  ["PPBS1", "Post-Prandial Blood Sugar (PPBS)", "Diabetes Tests", 100, "Blood (Fluoride)", "Same day", 0, "Sample is collected about 2 hours after a meal, as instructed by the laboratory."],
  ["HBA1C", "HbA1c (Glycosylated Haemoglobin)", "Diabetes Tests", 500, "Blood (EDTA)", "Same day", 0, ""],
  ["RBS01", "Random Blood Sugar (RBS)", "Diabetes Tests", 80, "Blood (Fluoride)", "Same day", 0, ""],
  ["TSH01", "Thyroid Stimulating Hormone (TSH)", "Thyroid Tests", 400, "Blood (Serum)", "24 hours", 0, ""],
  ["FT301", "Free T3", "Thyroid Tests", 450, "Blood (Serum)", "24 hours", 0, ""],
  ["FT401", "Free T4", "Thyroid Tests", 450, "Blood (Serum)", "24 hours", 0, ""],
  ["THY01", "Thyroid Profile (T3, T4, TSH)", "Thyroid Tests", 650, "Blood (Serum)", "24 hours", 0, ""],
  ["LIP01", "Lipid Profile", "Lipid Profile", 600, "Blood (Serum)", "24 hours", 10, "Fasting is typically requested – confirm instructions with the laboratory."],
  ["CHL01", "Total Cholesterol", "Lipid Profile", 250, "Blood (Serum)", "24 hours", 10, ""],
  ["TRG01", "Triglycerides", "Lipid Profile", 300, "Blood (Serum)", "24 hours", 10, ""],
  ["LFT01", "Liver Function Test (LFT)", "Liver Function", 700, "Blood (Serum)", "24 hours", 0, ""],
  ["SGP01", "SGPT (ALT)", "Liver Function", 250, "Blood (Serum)", "Same day", 0, ""],
  ["SGO01", "SGOT (AST)", "Liver Function", 250, "Blood (Serum)", "Same day", 0, ""],
  ["KFT01", "Kidney Function Test (KFT)", "Kidney Function", 800, "Blood (Serum)", "24 hours", 0, ""],
  ["CRE01", "Serum Creatinine", "Kidney Function", 250, "Blood (Serum)", "Same day", 0, ""],
  ["URA01", "Serum Uric Acid", "Kidney Function", 250, "Blood (Serum)", "Same day", 0, ""],
  ["BUN01", "Blood Urea Nitrogen (BUN)", "Kidney Function", 200, "Blood (Serum)", "Same day", 0, ""],
  ["VTD01", "Vitamin D (25-OH)", "Vitamin Tests", 1200, "Blood (Serum)", "48 hours", 0, ""],
  ["VTB12", "Vitamin B12", "Vitamin Tests", 900, "Blood (Serum)", "48 hours", 0, ""],
  ["FER01", "Ferritin", "Blood Tests", 700, "Blood (Serum)", "24 hours", 0, ""],
  ["IRN01", "Serum Iron", "Blood Tests", 350, "Blood (Serum)", "24 hours", 0, ""],
  ["PRL01", "Prolactin", "Hormonal Tests", 650, "Blood (Serum)", "48 hours", 0, ""],
  ["TST01", "Total Testosterone", "Hormonal Tests", 850, "Blood (Serum)", "48 hours", 0, ""],
  ["UAN01", "Urine Routine & Microscopy", "Urine Tests", 150, "Urine", "Same day", 0, "A clean-catch mid-stream sample is usually required; the collector will advise."],
  ["UCS01", "Urine Culture & Sensitivity", "Urine Tests", 500, "Urine", "72 hours", 0, ""],
  ["TRP01", "Troponin I", "Cardiac Tests", 1100, "Blood (Serum)", "Same day", 0, ""],
  ["CKM01", "CK-MB", "Cardiac Tests", 900, "Blood (Serum)", "Same day", 0, ""],
  ["HSC01", "High-Sensitivity CRP (hs-CRP)", "Cardiac Tests", 800, "Blood (Serum)", "24 hours", 0, ""],
];

const PACKS: { name: string; desc: string; price: number; codes: string[] }[] = [
  { name: "Basic Health Check", desc: "A starter panel covering blood count, sugar, lipids, liver and kidney markers.", price: 1499, codes: ["CBC01", "FBS01", "LIP01", "LFT01", "KFT01"] },
  { name: "Diabetes Care Panel", desc: "Blood sugar markers commonly monitored for diabetes follow-up.", price: 599, codes: ["FBS01", "PPBS1", "HBA1C"] },
  { name: "Thyroid Panel", desc: "Thyroid function markers in a single booking.", price: 799, codes: ["TSH01", "FT301", "FT401"] },
  { name: "Heart Health Panel", desc: "Lipid and cardiac markers.", price: 2299, codes: ["LIP01", "HSC01", "TRP01", "CKM01"] },
  { name: "Vitamin Screen", desc: "Vitamin D and B12 levels.", price: 1799, codes: ["VTD01", "VTB12"] },
  { name: "Liver & Kidney Panel", desc: "Liver and kidney function tests together.", price: 1299, codes: ["LFT01", "KFT01", "URA01"] },
];

const AREAS: [string, string, string][] = [
  ["560001", "MG Road", "Bengaluru"], ["560034", "Koramangala", "Bengaluru"], ["560102", "HSR Layout", "Bengaluru"],
  ["560038", "Indiranagar", "Bengaluru"], ["400001", "Fort", "Mumbai"], ["400050", "Bandra West", "Mumbai"],
  ["110001", "Connaught Place", "New Delhi"], ["600001", "Parry's Corner", "Chennai"],
];

const SLOTS: [string, string, number][] = [["07:00", "09:00", 6], ["09:00", "11:00", 6], ["11:00", "13:00", 5], ["14:00", "16:00", 5], ["16:00", "18:00", 4]];

/** Minimal valid PDF clearly marked as synthetic demo data. */
function demoPdf(title: string): Buffer {
  const content = `BT /F1 18 Tf 50 750 Td (DEMO DATA - SYNTHETIC SAMPLE PRESCRIPTION) Tj 0 -30 Td /F1 12 Tf (${title}) Tj 0 -24 Td (Not a real prescription. For software demonstration only.) Tj ET`;
  const objs = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
    `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];
  let pdf = "%PDF-1.4\n";
  const offs: number[] = [];
  objs.forEach((o, i) => {
    offs.push(pdf.length);
    pdf += `${i + 1} 0 obj\n${o}\nendobj\n`;
  });
  const xref = pdf.length;
  pdf += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` + offs.map((o) => String(o).padStart(10, "0") + " 00000 n \n").join("");
  pdf += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return Buffer.from(pdf, "latin1");
}

export async function resetDatabase() {
  await db.execute(sql`truncate table users, categories, tests, packages, slots, service_areas, settings, webhook_events, audit_logs restart identity cascade`);
}

export async function seedDemo(password = process.env.DEMO_SEED_PASSWORD || "Demo@12345") {
  const pw = await hashPassword(password);
  const mk = (email: string, name: string, role: "patient" | "admin" | "staff" | "super_admin", extra: Partial<typeof users.$inferInsert> = {}) =>
    db.insert(users).values({ email, name, role, passwordHash: pw, emailVerified: true, isDemo: true, phone: "9000000000", ...extra }).returning();
  const [patient] = await mk("patient@example.com", "Demo Patient", "patient", { dateOfBirth: "1990-05-14", gender: "female" });
  const [admin] = await mk("admin@example.com", "Demo Lab Admin", "admin");
  const [staff] = await mk("staff@example.com", "Demo Collection Staff", "staff", { designation: "Phlebotomist" });
  const [superAdmin] = await mk("superadmin@example.com", "Demo Super Admin", "super_admin");
  const [patient2] = await mk("patient2@example.com", "Second Demo Patient", "patient");
  await mk("staff2@example.com", "Demo Staff Two", "staff", { designation: "Phlebotomist" });

  const cats = await db.insert(categories).values(CATS.map((name, i) => ({ name, slug: slugify(name), sortOrder: i, description: `${name} – demo catalog category` }))).returning();
  const catId = (n: string) => cats.find((c) => c.name === n)!.id;
  const tRows = await db
    .insert(tests)
    .values(TESTS.map(([code, name, cat, price, sampleType, turnaround, fh, prep]) => ({
      code, name, categoryId: catId(cat), price, sampleType, turnaround, fastingRequired: fh > 0, fastingHours: fh || null, preparation: prep || null,
      description: `${name} – demo catalog entry. Prices and details are sample data; edit them in the admin catalog.`, isDemo: true,
    })))
    .returning();
  const tid = (code: string) => tRows.find((t) => t.code === code)!;
  for (const p of PACKS) {
    const [pk] = await db.insert(packages).values({ name: p.name, slug: slugify(p.name), description: p.desc, price: p.price, isDemo: true }).returning();
    await db.insert(packageTests).values(p.codes.map((c) => ({ packageId: pk.id, testId: tid(c).id })));
  }
  const slotRows = await db.insert(slots).values(SLOTS.map(([startTime, endTime, capacity]) => ({ startTime, endTime, capacity }))).returning();
  await db.insert(serviceAreas).values(AREAS.map(([pincode, area, city]) => ({ pincode, area, city })));
  await setSetting("lab", { ...DEFAULT_LAB, address: "Demo address, 1 Sample Street, Bengaluru (demo data)" });
  await setSetting("payments", DEFAULT_PAYMENTS);

  const [addr] = await db.insert(addresses).values({ userId: patient.id, label: "Home", line1: "12 Demo Apartments, 3rd Cross", city: "Bengaluru", state: "Karnataka", pincode: "560034", isDefault: true }).returning();
  await db.insert(addresses).values({ userId: patient2.id, label: "Home", line1: "7 Sample Road", city: "Mumbai", state: "Maharashtra", pincode: "400050", isDefault: true });

  const mkRx = async (userId: string, title: string, status: typeof prescriptions.$inferInsert["status"], notes?: string) => {
    const buf = demoPdf(title);
    const key = newStorageKey("prescriptions");
    await storage.put(key, buf);
    const [rx] = await db.insert(prescriptions).values({ reference: makeRef("RX"), userId, addressId: userId === patient.id ? addr.id : null, status, notes, fileKey: key, fileName: `demo-prescription-${title.toLowerCase().replace(/\W+/g, "-")}.pdf`, fileMime: "application/pdf", fileSize: buf.length, fileSha256: sha256(buf), consentAt: new Date(), isDemoFile: true, reviewerId: status === "submitted" ? null : admin.id }).returning();
    return rx;
  };
  const mkQuote = async (rxId: string, codes: [string, number][], status: "sent" | "accepted", collectionCharge = 100, discount = 0) => {
    const subtotal = codes.reduce((s, [c, q]) => s + tid(c).price * q, 0);
    const [q] = await db.insert(quotes).values({ reference: makeRef("QT"), prescriptionId: rxId, status, subtotal, collectionCharge, discount, total: subtotal + collectionCharge - discount, createdBy: admin.id, sentAt: new Date(), labComments: "Demo quotation – please review the tests listed." }).returning();
    await db.insert(quoteItems).values(codes.map(([c, qty]) => ({ quoteId: q.id, testId: tid(c).id, name: tid(c).name, code: c, quantity: qty, unitPrice: tid(c).price })));
    return q;
  };
  const mkOrder = async (rxId: string, q: typeof quotes.$inferSelect, codes: [string, number][], date: string, slotIdx: number, status: OrderStatus, opts: { staff?: boolean; paid?: boolean; method?: "cash_on_collection" | "pay_at_lab" } = {}) => {
    const [o] = await db.insert(orders).values({ reference: makeRef("DX"), userId: patient.id, prescriptionId: rxId, quoteId: q.id, method: "home", slotId: slotRows[slotIdx].id, collectionDate: date, addressId: addr.id, addressSnapshot: { label: "Home", line1: addr.line1, line2: "", city: addr.city, state: addr.state, pincode: addr.pincode, area: "Koramangala" }, contactPhone: "9000000000", status, subtotal: q.subtotal, collectionCharge: q.collectionCharge, discount: q.discount, total: q.total, paymentMethod: opts.method ?? "cash_on_collection", paymentStatus: opts.paid ? "paid" : "pending", staffId: opts.staff ? staff.id : null, isDemo: true }).returning();
    await db.insert(orderItems).values(codes.map(([c, qty]) => ({ orderId: o.id, testId: tid(c).id, name: tid(c).name, code: c, quantity: qty, unitPrice: tid(c).price })));
    await db.insert(orderStatusHistory).values({ orderId: o.id, toStatus: "pending_confirmation", changedBy: patient.id, remarks: "Booking placed" });
    if (status !== "pending_confirmation") await db.insert(orderStatusHistory).values({ orderId: o.id, fromStatus: "pending_confirmation", toStatus: status, changedBy: admin.id, remarks: "Demo status" });
    await db.insert(payments).values({ reference: makeRef("PAY"), orderId: o.id, userId: patient.id, method: opts.method ?? "cash_on_collection", status: opts.paid ? "paid" : "pending", amount: q.total, paidAt: opts.paid ? new Date() : null, recordedBy: opts.paid ? admin.id : null });
    return o;
  };

  const today = labNow().date;
  await mkRx(patient.id, "Pending review", "submitted", "Please confirm tests. Demo submission.");
  const rxQuote = await mkRx(patient.id, "Quote ready", "quote_ready");
  await mkQuote(rxQuote.id, [["CBC01", 1], ["TSH01", 1]], "sent");
  const rxBooked = await mkRx(patient.id, "Booked", "converted_to_order");
  const q1 = await mkQuote(rxBooked.id, [["LIP01", 1], ["HBA1C", 1]], "accepted");
  const o1 = await mkOrder(rxBooked.id, q1, [["LIP01", 1], ["HBA1C", 1]], addDays(today, 2), 1, "staff_assigned", { staff: true });
  const rxDone = await mkRx(patient.id, "Completed", "converted_to_order");
  const q2 = await mkQuote(rxDone.id, [["KFT01", 1], ["LFT01", 1]], "accepted");
  const o2 = await mkOrder(rxDone.id, q2, [["KFT01", 1], ["LFT01", 1]], addDays(today, -6), 0, "completed", { staff: true, paid: true });
  await db.insert(invoices).values({ number: `INV-${o2.reference.replace(/^DX-/, "")}`, orderId: o2.id, userId: patient.id, total: o2.total });
  const rxRej = await mkRx(patient.id, "Unreadable", "rejected");
  await db.update(prescriptions).set({ rejectionReason: "Demo: the image was too blurry to read. Please upload a clearer photo." }).where(eq(prescriptions.id, rxRej.id));
  await mkRx(patient2.id, "Patient two pending", "submitted");

  await db.insert(notifications).values([
    { userId: patient.id, type: "quote", title: "Your quotation is ready", message: "A demo quotation is waiting for your review.", link: `/dashboard/prescriptions/${rxQuote.id}` },
    { userId: patient.id, type: "order", title: "Staff assigned", message: `A collection professional was assigned to ${o1.reference}.`, link: `/dashboard/orders/${o1.id}` },
    { userId: admin.id, type: "prescription", title: "New prescription to review", message: "A demo prescription is pending review.", link: "/admin/prescriptions" },
    { userId: staff.id, type: "assignment", title: "New collection assigned", message: `You were assigned ${o1.reference}.`, link: `/staff/${o1.id}` },
  ]);
  await db.insert(supportTickets).values({ reference: makeRef("SUP"), userId: patient.id, subject: "Question about fasting", message: "Demo ticket: do I need to fast before my lipid profile?" });
  return { patient, admin, staff, superAdmin, patient2, o1, o2, rxQuote, tests: tRows, slots: slotRows };
}
