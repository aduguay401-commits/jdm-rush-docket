import "server-only";
import { randomUUID } from "node:crypto";
import { uuid } from "@/lib/dockets/workServer";
import { createServerClient } from "@/lib/supabase/server";
import { PipelineError } from "./contract";
import type { Attachment } from "./types";

export const FILE_BUCKET = "pipeline-files";
export const FILE_TABLE = "pipeline_files";
export const FILE_COLUMNS = "id,name,size,mime";
export const MAX_FILE_BYTES = 3 * 1024 * 1024;
export const MAX_FILES_PER_MESSAGE = 3;

const TYPES = [
  { mime: "application/pdf", extension: /\.pdf$/i, magic: [0x25, 0x50, 0x44, 0x46, 0x2d] },
  { mime: "image/jpeg", extension: /\.jpe?g$/i, magic: [0xff, 0xd8, 0xff] },
  { mime: "image/png", extension: /\.png$/i, magic: [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] },
];

// The declared type, the extension and the leading bytes must all agree.
export function fileType(name: string, mime: string, bytes: Uint8Array): string | null {
  // No path separators, control characters or text-direction overrides.
  if (!name || name !== name.trim() || name.length > 150 || name.startsWith(".") ||
      /[\\/\p{Cc}\u202a-\u202e\u2066-\u2069]/u.test(name)) return null;
  const type = TYPES.find(t => t.mime === mime);
  if (!type || !type.extension.test(name) || !type.magic.every((byte, i) => bytes[i] === byte))
    return null;
  return type.mime;
}

// Returns the attachments in the requested order, only if every one belongs to the docket.
export async function filesFor(docketId: string, ids: string[]): Promise<Attachment[]> {
  const invalid = () => new PipelineError("Invalid attachments.", 400);
  if (!uuid.test(docketId) || !Array.isArray(ids) || ids.length > MAX_FILES_PER_MESSAGE ||
      !ids.every(id => typeof id === "string" && uuid.test(id))) throw invalid();
  const wanted = ids.map(id => id.toLowerCase());
  if (new Set(wanted).size !== wanted.length) throw invalid();
  if (!wanted.length) return [];
  const { data, error } = await createServerClient()
    .from(FILE_TABLE)
    .select(FILE_COLUMNS)
    .eq("docket_id", docketId.toLowerCase())
    .in("id", wanted);
  if (error || !data) throw new PipelineError("File storage is unavailable.", 503);
  const found = new Map((data as Attachment[]).map(file => [file.id, file]));
  return wanted.map(id => {
    const file = found.get(id);
    if (!file) throw invalid();
    return file;
  });
}


export async function storeAttachment(docket: string, name: string, mime: string, bytes: Uint8Array, agentUpload = false) {
  if (!uuid.test(docket) || bytes.length > MAX_FILE_BYTES || !fileType(name, mime, bytes))
    throw new PipelineError("Invalid attachment.", 400);
  const db = createServerClient();
  const id = randomUUID();
  const key = `${docket}/${id}`;
  const bucket = db.storage.from(FILE_BUCKET);
  const stored = await bucket.upload(key, bytes, { contentType: mime, upsert: false });
  if (stored.error) throw stored.error;
  const attachment = { id, name, size: bytes.length, mime };
  const saved = await db.from(FILE_TABLE).insert({ ...attachment, docket_id: docket, ...(agentUpload ? { agent_visible: true } : {}) });
  if (saved.error) {
    await bucket.remove([key]);
    throw saved.error;
  }
  return attachment;
}
