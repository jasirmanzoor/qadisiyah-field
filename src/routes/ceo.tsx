import { createFileRoute } from "@tanstack/react-router";
import { CeoPage } from "@/components/ceo/ceo-page";
import { AppShell } from "@/components/shell";

export const Route = createFileRoute("/ceo")({ component: Ceo });

function Ceo() {
  return (
    <AppShell>
      <CeoPage />
    </AppShell>
  );
}
