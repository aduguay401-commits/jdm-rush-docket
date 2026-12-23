import { beforeEach, describe, expect, it, vi } from "vitest";
import { UNIVERSAL_VERSION } from "@/lib/agreements/universal";

const mock = vi.hoisted(() => ({
  session: vi.fn(), invitation: vi.fn(), docket: vi.fn(), customer: vi.fn(), binding: vi.fn(),
  insert: vi.fn(), update: vi.fn(), sign: vi.fn(), email: vi.fn(), remove: vi.fn(),
}));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("@/lib/supabase/server-auth", () => ({
  createServerAuthClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: "user-1", email: "sam@example.com" } } }) },
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: mock.docket }) }) }),
  }),
}));
vi.mock("@/lib/supabase/server", () => ({
  createServerClient: () => ({
    from: (table: string) => ({
      select: () => ({ eq: () => ({ maybeSingle: table === "customers" ? mock.customer : mock.binding }) }),
      insert: mock.insert,
      update: (values: unknown) => ({ eq: async () => mock.update(values) }),
    }),
  }),
}));
vi.mock("@/lib/customer/auth", () => ({ getCurrentCustomerSession: mock.session }));
vi.mock("@/lib/pipeline/agreementServer", () => ({ getInvitation: mock.invitation }));
vi.mock("@/lib/agreements/sign", () => ({ signAgreementPdf: mock.sign }));
vi.mock("@/lib/email", () => ({ sendEmail: mock.email }));
vi.mock("@/lib/storage/licenses", () => ({
  MAX_LICENSE_BYTES: 10 * 1024 * 1024,
  getLicenseExtension: () => "png",
  uploadLicenseDocument: async () => "license-path",
  uploadSignatureImage: async () => "signature-path",
}));
vi.mock("@/lib/storage/agreements", () => ({
  uploadSignedAgreementPdf: async () => "pdf-path",
  removeRejectedSigningUploads: mock.remove,
}));

import { POST } from "./route";

const snapshot = {
  id: "invite-1", name: "Sam Lee", email: "Sam@example.com", phone: "204-555-0100",
  vehicle: "1995 Nissan Skyline", version: UNIVERSAL_VERSION,
};
const docket = {
  id: "docket-1", customer_first_name: "Sam", customer_last_name: "Lee",
  customer_email: "sam@example.com", customer_phone: null, vehicle_year: "1995",
  vehicle_make: "Nissan", vehicle_model: "Skyline", vehicle_description: null,
  selected_path: null, chosen_path: null, agreement_signed: false,
};

function submit(fields: Record<string, string> = {}) {
  const form = new FormData();
  const values = {
    street: "1 Main St", city: "Winnipeg", province: "MB", postalCode: "R3B 0S5",
    signedByName: "Sam Lee", signedDate: "2026-12-23", signatureDataUrl: "data:image/png;base64,AAAA",
    invitationId: snapshot.id, version: snapshot.version, ...fields,
  };
  for (const [key, value] of Object.entries(values)) form.set(key, value);
  form.set("license", new File(["x"], "license.png", { type: "image/png" }));
  return POST(new Request("http://localhost/sign", { method: "POST", body: form }), {
    params: Promise.resolve({ id: docket.id }),
  });
}

beforeEach(() => {
  vi.resetAllMocks();
  mock.session.mockResolvedValue({ user: { id: "user-1", email: "sam@example.com" }, isCustomer: true });
  mock.invitation.mockResolvedValue(snapshot);
  mock.docket.mockResolvedValue({ data: docket, error: null });
  mock.customer.mockResolvedValue({ data: { id: "customer-1" }, error: null });
  mock.binding.mockResolvedValue({ data: { customer_id: "customer-1" }, error: null });
  mock.insert.mockResolvedValue({ error: null });
  mock.update.mockResolvedValue({ error: null });
  mock.sign.mockResolvedValue({ pdfBytes: new Uint8Array([1]), sha256: "hash" });
});

describe("universal signing", () => {
  it("signs the frozen snapshot with no chosen path and sends no email", async () => {
    const response = await submit();
    expect(response.status).toBe(200);
    expect(mock.sign.mock.calls[0][0].filledAgreementMarkdown).toContain("## Schedule B: Dealer Purchases");
    expect(mock.insert).toHaveBeenCalledWith(expect.objectContaining({
      agreement_type: "universal",
      metadata: expect.objectContaining({ invitation_id: "invite-1", version: UNIVERSAL_VERSION }),
    }));
    expect(mock.update).not.toHaveBeenCalled();
    expect(mock.email).not.toHaveBeenCalled();
  });

  it.each([
    ["staff", () => mock.session.mockResolvedValue({ user: null, isCustomer: false })],
    ["another email", () => mock.invitation.mockResolvedValue({ ...snapshot, email: "other@example.com" })],
    ["another customer's docket", () => mock.binding.mockResolvedValue({ data: { customer_id: "customer-2" }, error: null })],
    ["a missing customer record", () => mock.customer.mockResolvedValue({ data: null, error: null })],
  ])("rejects %s", async (_name, arrange) => {
    arrange();
    expect((await submit()).status).toBe(403);
    expect(mock.insert).not.toHaveBeenCalled();
  });

  const rejected: Record<string, string>[] = [{ invitationId: "old" }, { version: "old" }];
  it.each(rejected)("rejects a stale submission %o", async (fields) => {
    expect((await submit(fields)).status).toBe(409);
    expect(mock.insert).not.toHaveBeenCalled();
  });

  it("rejects an invitation frozen on a different text version", async () => {
    mock.invitation.mockResolvedValue({ ...snapshot, version: "old" });
    expect((await submit({ version: "old" })).status).toBe(409);
  });

  it("removes only its own uploads when it loses a duplicate race", async () => {
    mock.insert.mockResolvedValue({ error: { code: "23505", message: "duplicate" } });
    expect((await submit()).status).toBe(409);
    expect(mock.remove).toHaveBeenCalledWith({ pdfPath: "pdf-path", documentPaths: ["license-path", "signature-path"] });
  });

  it("keeps the legacy path requirement without an invitation", async () => {
    mock.invitation.mockResolvedValue(null);
    expect((await submit()).status).toBe(400);
    expect(mock.session).not.toHaveBeenCalled();
  });

  it("does not fall back to a legacy agreement when the invitation cannot be read", async () => {
    mock.invitation.mockRejectedValue(new Error("unavailable"));
    expect((await submit()).status).toBe(500);
    expect(mock.insert).not.toHaveBeenCalled();
  });
});
