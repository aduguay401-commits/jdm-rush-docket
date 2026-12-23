import { notFound } from "next/navigation";
import PipelinePreview from "@/components/pipeline/PipelinePreview";

export const metadata = {
  title: "Sales pipeline preview | JDM Rush Imports",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

export default function PipelinePreviewPage() {
  if (process.env.NODE_ENV !== "development") notFound();
  return <PipelinePreview initialTime={new Date().getTime()} />;
}
