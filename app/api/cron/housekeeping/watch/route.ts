import { housekeeping } from "@/lib/housekeeping";

export const dynamic = "force-dynamic";
export const maxDuration = 90;
export const GET = (request: Request) => housekeeping(request, true);
