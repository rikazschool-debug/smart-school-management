import { createFileRoute, redirect } from "@tanstack/react-router";

// «المالية والمحاسبة» opens the student-accounts summary; the old cards page link keeps working.
export const Route = createFileRoute("/_authenticated/app/accounting")({
  beforeLoad: () => {
    throw redirect({ to: "/app/finance", replace: true });
  },
});
