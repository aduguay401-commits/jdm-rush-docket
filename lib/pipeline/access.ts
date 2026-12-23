import "server-only";
import { getCurrentUserRole } from "@/lib/admin/auth";
import type { Role } from "./types";

// The two names in the approved interface represent specific people.
// Never attribute a new staff account's actions to an existing person.
export async function pipelineActor(): Promise<{ id: string; role: Role } | null> {
  if (process.env.DOCKET_PIPELINE_ENABLED !== "true") return null;
  const { user, role } = await getCurrentUserRole();
  if (!user?.id) return null;
  const adam = process.env.PIPELINE_ADAM_USER_ID;
  const marcus = process.env.PIPELINE_MARCUS_USER_ID;
  if (adam === marcus) return null;
  if (role === "admin" && user.id === adam) return { id: user.id, role: "Adam" };
  if (role === "agent" && user.id === marcus) return { id: user.id, role: "Marcus" };
  return null;
}
