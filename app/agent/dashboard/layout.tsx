import { redirect } from "next/navigation";

import { pipelineActor } from "@/lib/pipeline/access";

export const dynamic = "force-dynamic";

export default async function AgentDashboardLayout({ children }: { children: React.ReactNode }) {
  if (await pipelineActor()) redirect("/agent/pipeline");
  return children;
}
