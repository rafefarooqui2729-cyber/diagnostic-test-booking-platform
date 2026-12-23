import { PageShell } from "@/components/prose";
import { getLab } from "@/server/settings";

export const metadata = { title: "About us" };
export default async function About() {
  const lab = await getLab();
  return (
    <PageShell title={`About ${lab.name}`} intro={lab.tagline}>
      <p>{lab.name} is a diagnostic laboratory service that makes it easier to book the tests your doctor has prescribed. Instead of searching a catalogue and guessing, you upload your prescription and our team confirms the tests and prices with you.</p>
      <h2>What we do</h2>
      <ul><li>Review prescriptions you upload and map the prescribed tests to our catalogue.</li><li>Send you a transparent quotation you can accept or decline.</li><li>Collect samples at your home in serviceable areas, or at our laboratory.</li><li>Release reports securely once they are ready.</li></ul>
      <h2>What we don&apos;t do</h2>
      <p>We do not diagnose conditions, recommend tests or treatments, or replace a consultation with your doctor.</p>
      <h2>Contact</h2>
      <p>{lab.address}<br />{lab.phone} · {lab.email}<br />{lab.hours}</p>
    </PageShell>
  );
}
