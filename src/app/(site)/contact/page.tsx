import { Clock, Mail, MapPin, Phone } from "lucide-react";
import { getLab } from "@/server/settings";
import { ContactForm } from "./form";

export const metadata = { title: "Contact us" };
export default async function Contact() {
  const lab = await getLab();
  return (
    <div className="mx-auto grid max-w-5xl gap-10 px-4 py-12 sm:px-6 md:grid-cols-2">
      <div>
        <h1 className="text-3xl font-semibold tracking-tight text-brand-950">Contact us</h1>
        <p className="mt-3 text-slate-600">Questions about a booking or a prescription? Send us a message and we&apos;ll get back to you.</p>
        <ul className="mt-6 space-y-4 text-sm text-slate-700">
          <li className="flex gap-3"><Phone className="h-5 w-5 text-teal-700" />{lab.phone}</li>
          <li className="flex gap-3"><Mail className="h-5 w-5 text-teal-700" />{lab.email}</li>
          <li className="flex gap-3"><MapPin className="h-5 w-5 text-teal-700" />{lab.address}</li>
          <li className="flex gap-3"><Clock className="h-5 w-5 text-teal-700" />{lab.hours}</li>
        </ul>
        <p className="mt-6 text-xs text-slate-500">For medical emergencies contact your local emergency services — this form is not monitored for emergencies.</p>
      </div>
      <ContactForm />
    </div>
  );
}
