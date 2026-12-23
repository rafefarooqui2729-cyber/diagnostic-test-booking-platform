import { z } from "zod";

export const passwordSchema = z
  .string()
  .min(10, "Password must be at least 10 characters")
  .max(128)
  .regex(/[a-z]/, "Include a lowercase letter")
  .regex(/[A-Z]/, "Include an uppercase letter")
  .regex(/[0-9]/, "Include a number")
  .regex(/[^A-Za-z0-9]/, "Include a symbol");

export const emailSchema = z.string().trim().toLowerCase().email("Enter a valid email address").max(200);
export const phoneSchema = z.string().trim().regex(/^[+]?[0-9 \-]{8,15}$/, "Enter a valid phone number");
export const pincodeSchema = z.string().trim().regex(/^[0-9]{6}$/, "Pincode must be 6 digits");
export const uuidSchema = z.string().uuid("Invalid identifier");
export const dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Date must be YYYY-MM-DD");
export const nameSchema = z.string().trim().min(2, "Name is too short").max(100);
export const text = (max = 2000) => z.string().trim().max(max);

export const registerSchema = z.object({
  name: nameSchema,
  email: emailSchema,
  phone: phoneSchema.optional().or(z.literal("")),
  password: passwordSchema,
  acceptTerms: z.literal(true, { error: "You must accept the Terms and Privacy Policy" }),
});

export const addressSchema = z.object({
  label: text(40).min(1).default("Home"),
  line1: text(200).min(3, "Enter the street address"),
  line2: text(200).optional().or(z.literal("")),
  city: text(80).min(2),
  state: text(80).min(2),
  pincode: pincodeSchema,
  isDefault: z.boolean().optional(),
});

export const testInputSchema = z.object({
  code: z.string().trim().toUpperCase().regex(/^[A-Z0-9-]{2,20}$/, "Code: 2–20 letters, digits or dashes"),
  name: text(150).min(2),
  categoryId: uuidSchema,
  description: text(2000).optional().or(z.literal("")),
  preparation: text(1000).optional().or(z.literal("")),
  sampleType: text(60).min(1).default("Blood"),
  turnaround: text(60).min(1).default("24 hours"),
  price: z.coerce.number().int().min(0).max(1_000_000),
  available: z.boolean().default(true),
  homeCollection: z.boolean().default(true),
  fastingRequired: z.boolean().default(false),
  fastingHours: z.coerce.number().int().min(0).max(24).nullable().optional(),
  active: z.boolean().default(true),
});

export const slugify = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
