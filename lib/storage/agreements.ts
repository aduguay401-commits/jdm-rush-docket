import { CUSTOMER_DOCUMENTS_BUCKET } from "@/lib/storage/licenses";
import { createServerClient } from "@/lib/supabase/server";

export const SIGNED_AGREEMENTS_BUCKET = "signed-agreements";

export async function uploadSignedAgreementPdf({
  docketId,
  pdfBytes,
}: {
  docketId: string;
  pdfBytes: Uint8Array;
}) {
  const supabase = createServerClient();
  const path = `${docketId}/${crypto.randomUUID()}.pdf`;
  const { error } = await supabase.storage
    .from(SIGNED_AGREEMENTS_BUCKET)
    .upload(path, Buffer.from(pdfBytes), {
      contentType: "application/pdf",
      upsert: false,
    });

  if (error) throw new Error(error.message);
  return path;
}

export async function createSignedAgreementUrl(path: string, expiresIn = 300) {
  const supabase = createServerClient();
  const { data, error } = await supabase.storage
    .from(SIGNED_AGREEMENTS_BUCKET)
    .createSignedUrl(path, expiresIn);

  if (error) throw new Error(error.message);
  return data.signedUrl;
}

/** Deletes uploads from a submission that lost a duplicate-signing race. Best effort. */
export async function removeRejectedSigningUploads({
  pdfPath,
  documentPaths,
}: {
  pdfPath: string;
  documentPaths: string[];
}) {
  const storage = createServerClient().storage;
  await Promise.all([
    storage.from(SIGNED_AGREEMENTS_BUCKET).remove([pdfPath]),
    storage.from(CUSTOMER_DOCUMENTS_BUCKET).remove(documentPaths),
  ]);
}
