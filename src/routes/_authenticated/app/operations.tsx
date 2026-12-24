import { createFileRoute, redirect } from "@tanstack/react-router";

// The old «بوابة النقل والصيانة» page is gone; its link opens the vehicles list in «إدارة المواصلات وصيانة المركبات».
export const Route = createFileRoute("/_authenticated/app/operations")({
  beforeLoad: () => {
    throw redirect({
      to: "/app/bus-maintenance",
      search: { tab: "buses" },
      replace: true,
    });
  },
});
