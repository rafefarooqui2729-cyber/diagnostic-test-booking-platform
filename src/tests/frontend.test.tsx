// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FieldsForm } from "@/components/forms";
import { OrderTimeline } from "@/components/order-timeline";
import { Pagination, StatusBadge } from "@/components/ui";
import { api, ApiClientError } from "@/lib/client";

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push, refresh: vi.fn() }), useSearchParams: () => new URLSearchParams("next=/dashboard/upload"), usePathname: () => "/" }));
vi.mock("next/link", () => ({ default: ({ href, children, ...p }: { href: string; children: React.ReactNode }) => <a href={href} {...p}>{children}</a> }));

const jsonResponse = (body: unknown, status = 200) => Promise.resolve(new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } }));

beforeEach(() => push.mockReset());
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe("login form", () => {
  it("submits credentials to the backend and redirects to the requested page", async () => {
    const { LoginForm } = await import("@/app/(site)/auth-forms");
    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(() => jsonResponse({ success: true, data: { role: "patient" } }));
    render(<LoginForm />);
    await userEvent.type(screen.getByLabelText("Email"), "patient@example.com");
    await userEvent.type(screen.getByLabelText("Password"), "Demo@12345");
    await userEvent.click(screen.getByRole("button", { name: "Sign in" }));
    await waitFor(() => expect(push).toHaveBeenCalledWith("/dashboard/upload"));
    expect(fetchMock).toHaveBeenCalledWith("/api/v1/auth/login", expect.objectContaining({ method: "POST", body: JSON.stringify({ email: "patient@example.com", password: "Demo@12345" }) }));
  });
  it("redirects super_admin straight to /admin even when ?next=/dashboard/upload is present", async () => {
    const { LoginForm, resolvePostLoginTarget } = await import("@/app/(site)/auth-forms");
    expect(resolvePostLoginTarget("super_admin", "/dashboard/upload")).toBe("/admin");
    expect(resolvePostLoginTarget("super_admin", "/admin/users")).toBe("/admin/users");
    expect(resolvePostLoginTarget("admin", "/dashboard")).toBe("/admin");
    expect(resolvePostLoginTarget("staff", "/dashboard")).toBe("/staff");
    expect(resolvePostLoginTarget("patient", "/dashboard/upload")).toBe("/dashboard/upload");
    expect(resolvePostLoginTarget("patient", "//evil.example")).toBe("/dashboard");

    vi.spyOn(globalThis, "fetch").mockImplementation(() => jsonResponse({ success: true, data: { role: "super_admin" } }));
    render(<LoginForm />);
    await userEvent.type(screen.getByLabelText("Email"), "owner@example.com");
    await userEvent.type(screen.getByLabelText("Password"), "Str0ng!Passw0rd");
    await userEvent.click(screen.getByRole("button", { name: "Sign in" }));
    await waitFor(() => expect(push).toHaveBeenCalledWith("/admin"));
  });

  it("AdminLoginForm routes admin/super_admin to /admin, staff to /staff, and denies patients clearly", async () => {
    const { AdminLoginForm } = await import("@/app/(site)/auth-forms");

    // Patient rejected with clear access denied message + Patient Login link
    vi.spyOn(globalThis, "fetch").mockImplementationOnce(() =>
      jsonResponse({ success: false, message: "Access denied. This portal is for laboratory administrators and collection staff only. Please use Patient Login." }, 403),
    );
    const { unmount } = render(<AdminLoginForm />);
    await userEvent.type(screen.getByLabelText("Work email"), "patient@example.com");
    await userEvent.type(screen.getByLabelText("Password"), "Demo@12345");
    await userEvent.click(screen.getByRole("button", { name: "Sign in to Portal" }));
    expect((await screen.findByRole("alert")).textContent).toMatch(/access denied/i);
    expect(screen.getByRole("link", { name: "Go to Patient Login" }).getAttribute("href")).toBe("/login");
    expect(push).not.toHaveBeenCalled();
    unmount();

    // Staff redirected to /staff
    vi.spyOn(globalThis, "fetch").mockImplementationOnce(() => jsonResponse({ success: true, data: { role: "staff" } }));
    const rStaff = render(<AdminLoginForm />);
    await userEvent.type(screen.getByLabelText("Work email"), "staff@example.com");
    await userEvent.type(screen.getByLabelText("Password"), "Demo@12345");
    await userEvent.click(screen.getByRole("button", { name: "Sign in to Portal" }));
    await waitFor(() => expect(push).toHaveBeenCalledWith("/staff"));
    rStaff.unmount();
    push.mockReset();

    // Super Admin redirected to /admin (ignoring ?next=/dashboard/upload from mock)
    vi.spyOn(globalThis, "fetch").mockImplementationOnce(() => jsonResponse({ success: true, data: { role: "super_admin" } }));
    render(<AdminLoginForm />);
    await userEvent.type(screen.getByLabelText("Work email"), "owner@example.com");
    await userEvent.type(screen.getByLabelText("Password"), "Str0ng!Passw0rd");
    await userEvent.click(screen.getByRole("button", { name: "Sign in to Portal" }));
    await waitFor(() => expect(push).toHaveBeenCalledWith("/admin"));
  });

  it("DemoCredentials displays Patient, Staff, and Admin accounts, warning notice, and copies values", async () => {
    const { DemoCredentials } = await import("@/components/demo-credentials");
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    render(<DemoCredentials password="Demo@12345" highlight="patient" />);
    expect(screen.getByText("Demo Login Credentials")).toBeTruthy();
    expect(screen.getByText("Demo accounts are for testing only. Do not upload real patient information.")).toBeTruthy();
    expect(screen.getByText("patient@example.com")).toBeTruthy();
    expect(screen.getByText("staff@example.com")).toBeTruthy();
    expect(screen.getByText("admin@example.com")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Copy email for Patient" }));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith("patient@example.com"));
    fireEvent.click(screen.getByRole("button", { name: "Copy password for Lab Admin" }));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith("Demo@12345"));
    fireEvent.click(screen.getByRole("button", { name: "Copy email for Collection Staff" }));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith("staff@example.com"));
  });

  it("keeps demoLoginEnabled disabled in production unless ALLOW_DEMO_LOGIN=true", async () => {
    const { config } = await import("@/server/config");
    const env = process.env as Record<string, string | undefined>;
    const prevNodeEnv = env.NODE_ENV;
    const prevDemo = env.ALLOW_DEMO_LOGIN;
    try {
      env.NODE_ENV = "production";
      delete env.ALLOW_DEMO_LOGIN;
      expect(config.demoLoginEnabled).toBe(false);
      env.ALLOW_DEMO_LOGIN = "false";
      expect(config.demoLoginEnabled).toBe(false);
      env.ALLOW_DEMO_LOGIN = "true";
      expect(config.demoLoginEnabled).toBe(true);
    } finally {
      env.NODE_ENV = prevNodeEnv;
      if (prevDemo === undefined) delete env.ALLOW_DEMO_LOGIN; else env.ALLOW_DEMO_LOGIN = prevDemo;
    }
  });

  it("shows the server error and never redirects on failure", async () => {
    const { LoginForm } = await import("@/app/(site)/auth-forms");
    vi.spyOn(globalThis, "fetch").mockImplementation(() => jsonResponse({ success: false, message: "Invalid email or password" }, 401));
    render(<LoginForm />);
    await userEvent.type(screen.getByLabelText("Email"), "a@b.co");
    await userEvent.type(screen.getByLabelText("Password"), "x");
    await userEvent.click(screen.getByRole("button", { name: "Sign in" }));
    expect((await screen.findByRole("alert")).textContent).toContain("Invalid email or password");
    expect(push).not.toHaveBeenCalled();
  });
});

describe("registration form", () => {
  it("renders field-level validation errors returned by the API and does not claim success", async () => {
    const { RegisterForm } = await import("@/app/(site)/auth-forms");
    vi.spyOn(globalThis, "fetch").mockImplementation(() => jsonResponse({ success: false, message: "Validation failed", errors: [{ field: "password", message: "Include a symbol" }] }, 422));
    render(<RegisterForm />);
    await userEvent.type(screen.getByLabelText("Full name"), "Test User");
    await userEvent.type(screen.getByLabelText("Email"), "t@example.com");
    await userEvent.type(screen.getByLabelText("Password"), "Abcdefghij1");
    await userEvent.click(screen.getByRole("button", { name: "Create account" }));
    expect(await screen.findByText("Include a symbol")).toBeTruthy();
    expect(push).not.toHaveBeenCalled();
  });
});

describe("api client", () => {
  it("maps network failures to a friendly error and retries safe GETs once", async () => {
    const f = vi.spyOn(globalThis, "fetch").mockRejectedValue(new TypeError("fetch failed"));
    await expect(api("/catalog/tests")).rejects.toMatchObject({ status: 0, message: expect.stringContaining("Network error") });
    expect(f).toHaveBeenCalledTimes(2);
  });
  it("does not retry writes", async () => {
    const f = vi.spyOn(globalThis, "fetch").mockRejectedValue(new TypeError("fetch failed"));
    await expect(api("/orders", { body: {} })).rejects.toBeInstanceOf(ApiClientError);
    expect(f).toHaveBeenCalledTimes(1);
  });
});

describe("shared components", () => {
  it("FieldsForm blocks double submits and shows loading state", async () => {
    let resolve!: () => void;
    const onSubmit = vi.fn(() => new Promise<void>((r) => (resolve = r)));
    render(<FieldsForm fields={[{ name: "name", label: "Name" }]} onSubmit={onSubmit} submitLabel="Save" />);
    await userEvent.type(screen.getByLabelText("Name"), "x");
    const btn = screen.getByRole("button", { name: "Save" });
    await userEvent.click(btn);
    await userEvent.click(btn);
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect((btn as HTMLButtonElement).disabled).toBe(true);
    resolve();
    await waitFor(() => expect((btn as HTMLButtonElement).disabled).toBe(false));
  });
  it("Pagination calls back with the next page", async () => {
    const on = vi.fn();
    render(<Pagination meta={{ page: 1, totalPages: 3, total: 30 }} onPage={on} />);
    await userEvent.click(screen.getByLabelText("Next page"));
    expect(on).toHaveBeenCalledWith(2);
  });
  it("StatusBadge humanises statuses", () => {
    render(<StatusBadge status="pending_confirmation" />);
    expect(screen.getByText("Pending Confirmation")).toBeTruthy();
  });
  it("OrderTimeline shows progress and the cancelled state, skipping staff steps for lab visits", () => {
    const h = [{ id: "1", toStatus: "pending_confirmation" as const, remarks: null, createdAt: new Date().toISOString() }, { id: "2", toStatus: "confirmed" as const, remarks: null, createdAt: new Date().toISOString() }];
    const { rerender } = render(<OrderTimeline status="confirmed" method="lab" history={h} />);
    expect(screen.queryByText("Staff On The Way")).toBeNull();
    expect(screen.getByLabelText("Order progress").querySelector("[aria-current=step]")?.textContent).toContain("Confirmed");
    rerender(<OrderTimeline status="cancelled" method="home" history={h} />);
    expect(screen.getByText(/was cancelled/)).toBeTruthy();
  });
});
