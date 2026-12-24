import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { MeetingRoom } from "@/components/admin/meeting-room";
import { ForbiddenState, PageHeader } from "@/components/states";
import { useSession } from "@/lib/session";
import { NAV_BY_ROLE } from "@/lib/roles";

import { useT, tr } from "@/i18n";
export const Route = createFileRoute("/_authenticated/app/virtual-classes/room/$id")({
  head: () => ({
    meta: [{ title: tr("ws23.vcr.1") }, { name: "description", content: tr("ws23.vcr.2") }],
  }),
  component: Room,
});

function Room() {
  const t = useT();
  const { id } = Route.useParams();
  const { active } = useSession();
  const nav = useNavigate();
  // the database decides who may enter (course teacher hosts, currently enrolled students join)
  if (!active || !NAV_BY_ROLE[active.role].includes("virtual")) return <ForbiddenState />;
  return (
    <div className="space-y-3">
      <PageHeader title={t("ws23.vcr.3")} desc={t("ws23.vcr.4")} />
      <MeetingRoom meetingId={id} onExit={() => nav({ to: "/app/virtual-classes" })} />
    </div>
  );
}
