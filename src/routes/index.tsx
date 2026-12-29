import { createFileRoute } from "@tanstack/react-router";
import { AppShell } from "@/components/shell";
import { StoryPage } from "@/components/story/story-page";

export const Route = createFileRoute("/")({ component: Home });

function Home() {
  return (
    <AppShell>
      <StoryPage />
    </AppShell>
  );
}
