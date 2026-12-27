import { staffView } from "@/lib/pipeline/agentView";
import { notFound } from "next/navigation";
import StaffPipeline from "@/components/pipeline/StaffPipeline";
import { pipelineActor } from "@/lib/pipeline/access";
import { readPipeline } from "@/lib/pipeline/store";

export const dynamic = "force-dynamic";
export const metadata = {
  title: "Sales pipeline | JDM Rush Imports",
  robots: { index: false, follow: false },
};

export default async function StaffPipelinePage() {
  const actor = await pipelineActor();
  if (!actor) notFound();
  const records = await staffView(actor.role, await readPipeline());
  const initial = {
    role: actor.role,
    emailBlocked: actor.role === "Adam" && process.env.PIPELINE_ADAM_EMAIL_DISABLED === "true",
    comms: process.env.PIPELINE_COMMS_ENABLED === "true",
    records: records.map((record, i) => ({
      ...record, order: { ...record.order, id: i + 1 },
    })),
  };
  return <StaffPipeline initial={initial} initialTime={new Date().getTime()} />;
}
