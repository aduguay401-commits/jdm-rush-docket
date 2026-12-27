import { mentionsSource } from "@/lib/pipeline/sourcePrivacy";
import { requireAdminOrAgent } from "@/lib/admin/auth";
import { deny, fail, uuid } from "@/lib/dockets/workServer";
import { pipelineActor } from "@/lib/pipeline/access";
import { FILE_BUCKET, FILE_TABLE, MAX_FILE_BYTES, fileType, storeAttachment } from "@/lib/pipeline/files";
import { createServerClient } from "@/lib/supabase/server";

const PRIVATE = { "Cache-Control": "private, no-store" };
const tooLarge = () => fail("Files must be 3 MB or smaller.", 413);

async function staff() {
  if (process.env.PIPELINE_COMMS_ENABLED !== "true") return null;
  if (!(await requireAdminOrAgent())) return null;
  return pipelineActor();
}

export async function POST(request: Request) {
  const actor = await staff();
  if (!actor) return deny();
  // A stale tab must never upload under a newly signed-in account.
  if (request.headers.get("x-pipeline-role") !== actor.role)
    return fail("Staff account changed. Reload before continuing.", 403);
  if (request.headers.get("content-type")?.split(";")[0].trim() !== "multipart/form-data")
    return fail("Expected a file upload.", 415);
  // Refuse obviously oversized bodies before buffering them.
  if (Number(request.headers.get("content-length")) > MAX_FILE_BYTES + 64 * 1024) return tooLarge();

  const form = await request.formData().catch(() => null);
  const file = form?.get("file");
  const docketId = form?.get("docketId");
  if (!form || [...form.keys()].length !== 2 || !(file instanceof File) ||
      typeof docketId !== "string" || !uuid.test(docketId)) return fail("Invalid upload.");
  if (mentionsSource(file.name)) return fail("Use a neutral filename.", 400);
  if (file.size > MAX_FILE_BYTES) return tooLarge();
  const bytes = new Uint8Array(await file.arrayBuffer());
  const mime = fileType(file.name, file.type, bytes);
  if (!mime) return fail("Upload a PDF, JPEG or PNG with a matching file name.", 415);

  try {
    const db = createServerClient();
    const docket = docketId.toLowerCase();
    const { data, error } = await db.from("dockets").select("id").eq("id", docket).maybeSingle();
    if (error) throw error;
    if (!data) return fail("Order not found.", 404);

    const attachment = await storeAttachment(docket, file.name, mime, bytes, actor.role === "Marcus");
    return Response.json({ file: attachment }, { headers: PRIVATE });
  } catch {
    return fail("Could not upload the file.", 503);
  }
}

export async function GET(request: Request) {
  const actor = await staff();
  if (!actor) return deny();
  const id = new URL(request.url).searchParams.get("id");
  if (!id || !uuid.test(id)) return fail("Invalid file.");

  try {
    const db = createServerClient();
    const { data, error } = await db
      .from(FILE_TABLE)
      .select("id,docket_id,name,mime,agent_visible")
      .eq("id", id.toLowerCase())
      .maybeSingle<{ id: string; docket_id: string; name: string; mime: string; agent_visible: boolean }>();
    if (error) throw error;
    if (!data || (actor.role !== "Adam" && (data.agent_visible !== true || mentionsSource(data.name))))
      return fail("File not found.", 404);
    const stored = await db.storage.from(FILE_BUCKET).download(`${data.docket_id}/${data.id}`);
    if (stored.error || !stored.data) throw stored.error;
    // encodeURIComponent leaves '()* unescaped, which filename* does not allow.
    const name = encodeURIComponent(data.name)
      .replace(/['()*]/g, c => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
    // Streamed so the download is not held to the buffered response limit.
    return new Response(stored.data.stream(), {
      headers: {
        ...PRIVATE,
        "Content-Type": data.mime,
        "Content-Disposition": `attachment; filename*=UTF-8''${name}`,
        "Content-Security-Policy": "sandbox",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch {
    return fail("Could not download the file.", 503);
  }
}

// Review is explicit and per immutable object. A file extension cannot tell
// us whether the image or PDF contains a watermark or private text.
export async function PATCH(request: Request) {
  if (!(await requireAdminOrAgent())) return deny();
  const actor = await pipelineActor();
  if (actor?.role !== "Adam" || request.headers.get("x-pipeline-role") !== actor.role ||
      process.env.PIPELINE_COMMS_ENABLED !== "true") return deny();
  if (request.headers.get("content-type")?.split(";")[0] !== "application/json")
    return fail("Expected JSON.", 415);
  const input = await request.json().catch(() => null);
  if (typeof input?.id !== "string" || !uuid.test(input.id) || typeof input.visible !== "boolean")
    return fail("Invalid attachment.");
  try {
    const db = createServerClient();
    const file = await db.from(FILE_TABLE).select("id,name").eq("id",input.id).maybeSingle();
    if (file.error) throw file.error;
    if (!file.data) return fail("File not found.", 404);
    if (input.visible && mentionsSource(file.data.name))
      return fail("Upload a reviewed copy with a neutral filename.", 400);
    const { data, error } = await db.from(FILE_TABLE).update({agent_visible:input.visible})
      .eq("id",input.id).select("id").single();
    if (error || !data) throw error;
    return Response.json({visible:input.visible}, { headers: PRIVATE });
  } catch {
    return fail("Could not update file access.", 503);
  }
}
