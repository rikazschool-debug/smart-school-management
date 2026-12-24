import { createFileRoute } from "@tanstack/react-router";
import { SignupRequestsPage } from "@/components/platform/signup-requests";
import { tr } from "@/i18n";

export const Route = createFileRoute("/_authenticated/app/signup-requests")({
  head: () => ({
    meta: [
      { title: tr("ws24.signupreques.1736") },
      { name: "description", content: tr("ws24.signupreques.1737") },
    ],
  }),
  component: SignupRequestsPage,
});
