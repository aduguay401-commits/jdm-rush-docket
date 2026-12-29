import { requireAdminOrAgent } from "@/lib/admin/auth";

export async function POST() {
  if (!(await requireAdminOrAgent())) {
    return Response.json({ success: false, error: "Unauthorized" }, { status: 403 });
  }
  return Response.json({ success: false, error: "This workflow has been retired. Use the sales pipeline." }, { status: 410 });
}
