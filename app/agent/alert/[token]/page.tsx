import { notFound, redirect } from "next/navigation";

import { getCurrentUserRole } from "@/lib/admin/auth";
import { pipelineActor } from "@/lib/pipeline/access";
import { alertTarget } from "@/lib/pipeline/alerts";
import { alertPath } from "@/lib/pipeline/alertsPath";

export const dynamic = "force-dynamic";

export default async function AlertPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!alertPath(token)) notFound();
  if (!(await getCurrentUserRole()).user) redirect("/agent/login?alert=" + token);
  if ((await pipelineActor())?.role !== "Adam") notFound();
  const id = await alertTarget(token);
  redirect("/agent/pipeline?focus=" + (id ?? "missing"));
}
