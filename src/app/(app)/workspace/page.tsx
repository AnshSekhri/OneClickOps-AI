import { Suspense } from "react";
import { Workspace } from "@/components/workspace";

export const metadata = { title: "Task workspace - OneClickOps AI" };

export default function Page() {
  return (
    <Suspense fallback={<p className="text-sm text-ink-soft">Loading workspace...</p>}>
      <Workspace />
    </Suspense>
  );
}
