import { PageShell } from "@/components/prose";

export const metadata = { title: "Terms & Conditions" };
export default function Terms() {
  return (
    <PageShell title="Terms & Conditions">
      <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">These terms describe how the platform works. The laboratory operator should have them reviewed by legal counsel before launch.</p>
      <h2>Service</h2>
      <p>This platform lets you submit a doctor&apos;s prescription, receive a quotation for the prescribed tests, and book sample collection. It is a booking service, not a medical service. Nothing here is medical advice, diagnosis or treatment.</p>
      <h2>Prescriptions</h2>
      <p>You confirm that you are uploading a genuine prescription for diagnostic tests that you are entitled to submit. Unclear, incomplete or unsupported prescriptions may be rejected or returned for clarification.</p>
      <h2>Quotations and payment</h2>
      <p>A quotation lists tests, quantities, charges and discounts. You are charged only after you accept it and book. Payment methods depend on what the laboratory has enabled.</p>
      <h2>Cancellation and rescheduling</h2>
      <p>You can cancel or reschedule online until shortly before the slot (the cut-off is shown when you cancel). After that, contact support. Refunds follow the payment method used.</p>
      <h2>Your account</h2>
      <p>Keep your credentials confidential. You are responsible for activity on your account.</p>
    </PageShell>
  );
}
