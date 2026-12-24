import { useEffect, useRef } from "react";
import { ask } from "@/components/confirm";
import { Link, useBlocker, useNavigate, useSearch } from "@tanstack/react-router";
import { CollectionChannels, type ChannelFilters } from "./channels";
import type { Row } from "@/components/crud-page";

import { channelSearch, paymentMappingTarget } from "./channel-workspace-state";
const linkClass =
  "inline-flex min-h-11 items-center rounded-md border px-3 py-2 text-sm font-medium focus-visible:ring-2 focus-visible:ring-ring";
export function CollectionChannelPage({ orgId }: { orgId: string }) {
  const dirty = useRef(false);
  const setDirty = (value: boolean) => {
    dirty.current = value;
  };
  const blocker = useBlocker({
    shouldBlockFn: () => dirty.current,
    enableBeforeUnload: () => dirty.current,
    withResolver: true,
  });
  useEffect(() => {
    if (blocker.status !== "blocked") return;
    let live = true;
    void ask("مغادرة إعداد الوسيلة أو المنفذ دون حفظ المسودة؟", {
      destructive: true,
      ok: "مغادرة دون حفظ",
    }).then((leave) => {
      if (!live) return;
      if (leave) {
        setDirty(false);
        blocker.proceed?.();
      } else blocker.reset?.();
    });
    return () => {
      live = false;
    };
  }, [blocker.status]);
  const search = useSearch({ strict: false }) as Record<string, unknown>;
  const state = channelSearch(search),
    navigate = useNavigate();
  const filters: ChannelFilters = {
    tab: state.ch_tab || "channels",
    q: state.ch_q || "",
    school: state.ch_school || "",
    type: state.ch_type || "",
    state: state.ch_state || "",
    method: state.ch_method || "",
    outlet: state.ch_outlet || "",
  };
  const onFilters = (values: ChannelFilters) => {
    const next = Object.fromEntries(
      Object.entries(values).map(([key, value]) => [`ch_${key}`, value]),
    );
    void navigate({
      to: "/app/finance",
      search: ((prev: Record<string, unknown>) => ({
        ...prev,
        ...next,
      })) as never,
      replace: true,
    });
  };
  const renderWafeqLink = (method: Row, outlet?: Row) => (
    <Link
      className={linkClass}
      to="/app/finance"
      search={
        ((prev: Record<string, unknown>) =>
          paymentMappingTarget(
            prev,
            String(outlet?.["school_id"] || filters.school),
            String(method["id"]),
            String(outlet?.["id"] || ""),
            String(method["base_method"]),
          )) as never
      }
    >
      عرض ربط وافق
    </Link>
  );
  return (
    <CollectionChannels
      autoOpen={state.ch_edit === "1"}
      onDirty={setDirty}
      orgId={orgId}
      filters={filters}
      onFilters={onFilters}
      renderWafeqLink={renderWafeqLink}
      navigation={
        <div className="flex flex-wrap gap-3">
          <Link
            className={linkClass}
            to="/app/finance"
            search={
              ((prev: Record<string, unknown>) => ({
                ...prev,
                v: "pay",
              })) as never
            }
          >
            روابط الدفع للفروع
          </Link>
          <Link
            className={linkClass}
            to="/app/finance"
            search={
              ((prev: Record<string, unknown>) => ({
                ...prev,
                v: "boxes",
                b: filters.school || prev["b"],
              })) as never
            }
          >
            جلسات الصناديق وتسويات الأجهزة
          </Link>
        </div>
      }
    />
  );
}
