import { createFileRoute } from "@tanstack/react-router";

import { RatsmonitorDashboard } from "@/components/RatsmonitorDashboard";

export const Route = createFileRoute("/")({
  component: RatsmonitorDashboard,
});
