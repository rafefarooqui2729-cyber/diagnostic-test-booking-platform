import { PageShell } from "@/components/prose";
import { getLab } from "@/server/settings";

export const metadata = { title: "Privacy Policy" };
export default async function Privacy() {
  const lab = await getLab();
  return (
    <PageShell title="Privacy Policy" intro="How we handle your personal and health-related information.">
      <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">This policy describes the platform&apos;s actual data handling. The laboratory operator should have it reviewed by legal counsel for the jurisdictions in which it operates before launch.</p>
      <h2>What we collect</h2>
      <ul><li>Account details: name, email, phone number, optional date of birth and gender.</li><li>Addresses you save for sample collection.</li><li>Prescription files you upload, and the quotations, bookings, payments and reports linked to them.</li></ul>
      <h2>How we use it</h2>
      <p>Only to review your prescription, prepare quotations, schedule collection, process payments and release reports, and to operate and secure the service. Prescriptions are never used for advertising or analytics.</p>
      <h2>Who can see it</h2>
      <p>You, and authorised laboratory staff who need it for your booking. Collection staff see only what is needed for an assigned visit. Staff access to prescription files is logged.</p>
      <h2>Storage and security</h2>
      <p>Prescription and report files are stored encrypted, are not publicly accessible, and are served only after authorisation checks. Passwords are hashed.</p>
      <h2>Retention and deletion</h2>
      <p>You can delete your account from your profile. Personal identifiers are removed; prescription, order and payment records may be retained for legitimate record-keeping and legal obligations.</p>
      <h2>Your choices</h2>
      <p>You can edit your profile, manage notification preferences, and request data deletion. Contact: {lab.privacyContact}</p>
    </PageShell>
  );
}
