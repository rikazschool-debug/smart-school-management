import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Bath,
  Briefcase,
  Building2,
  Coffee,
  Cpu,
  Dumbbell,
  FlaskConical,
  Landmark,
  Library,
  Package,
  Pencil,
  Plus,
  Presentation,
  School,
  Search,
  Square,
  Stethoscope,
  Trash2,
  UserRound,
  UtensilsCrossed,
  Wrench,
  Lock,
  CheckCircle2,
  Printer,
  type LucideIcon,
} from "lucide-react";
import { toast } from "sonner";
import {
  EmptyState,
  ErrorState,
  ForbiddenState,
  LoadingState,
  PageHeader,
} from "@/components/states";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { selectCls } from "@/components/ui/native-select";
import { ask } from "@/components/confirm";
import { PeoplePicker, rolesLabel, usePeopleByIds } from "@/components/people-picker";
import { rpc } from "@/components/hr/shared";
import { arabicError, useSession } from "@/lib/session";
import { printReport } from "@/lib/export";
import {
  CATS,
  CAT_ORDER,
  ROOM_STATUS,
  filterRooms,
  floorLabel,
  floorsOf,
  mapPrintScope,
  mapStats,
  roomProblems,
  type Building,
  type Caps,
  type MapData,
  type Room,
  type RoomCat,
} from "./model";
import { useT, t, t as tt } from "@/i18n";

const ICON: Record<RoomCat, LucideIcon> = {
  classroom: School,
  lab: FlaskConical,
  workshop: Cpu,
  hall: Presentation,
  library: Library,
  office: Briefcase,
  staff: Coffee,
  clinic: Stethoscope,
  prayer: Landmark,
  sports: Dumbbell,
  canteen: UtensilsCrossed,
  storage: Package,
  restroom: Bath,
  other: Square,
};
const STATUS_ICON: Record<string, LucideIcon> = {
  ready: CheckCircle2,
  maintenance: Wrench,
  closed: Lock,
};

function StatusTag({ s }: { s: string }) {
  const I = STATUS_ICON[s] ?? CheckCircle2;
  const tone =
    s === "ready"
      ? "bg-primary/10 text-primary"
      : s === "maintenance"
        ? "bg-accent text-accent-foreground"
        : "bg-destructive/10 text-destructive";
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] ${tone}`}>
      <I className="size-3" aria-hidden />
      {ROOM_STATUS[s] ?? s}
    </span>
  );
}

export function SchoolMap() {
  const t = useT();
  const { active } = useSession();
  const org = active?.orgId ?? null;
  const caps = useQuery({
    queryKey: ["fm-caps", org],
    enabled: !!org,
    queryFn: () => rpc<Caps>("fm_caps", { _org: org }),
  });
  const visible = (caps.data?.schools ?? []).filter((s) => s.view);
  const [school, setSchool] = useState("");
  useEffect(() => {
    if (!visible.length || visible.some((s) => s.id === school)) return;
    setSchool(visible.find((s) => s.id === active?.schoolId)?.id ?? visible[0]!.id);
  }, [visible, school, active?.schoolId]);
  if (!org) return <EmptyState title={t("w28.941")} />;
  if (caps.isLoading) return <LoadingState />;
  if (caps.error || !caps.data) return <ErrorState message={arabicError(caps.error)} />;
  if (!visible.length) return <ForbiddenState />;
  const cap = visible.find((s) => s.id === school);
  return (
    <div>
      <PageHeader
        eyebrow={t("w28.1355")}
        title={t("w28.1410")}
        desc={t("w28.1411")}
        action={
          visible.length > 1 ? (
            <select
              aria-label={t("w28.307")}
              className={selectCls("w-56")}
              value={school}
              onChange={(e) => setSchool(e.target.value)}
            >
              {visible.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          ) : undefined
        }
      />
      {cap && (
        <Board
          org={org}
          school={cap.id}
          schoolName={cap.name}
          canCreate={cap.create}
          canEdit={cap.edit}
        />
      )}
    </div>
  );
}

function Board({
  org,
  school,
  schoolName,
  canCreate,
  canEdit,
}: {
  org: string;
  school: string;
  schoolName: string;
  canCreate: boolean;
  canEdit: boolean;
}) {
  const t = useT();
  const q = useQuery({
    queryKey: ["fm", org, school],
    queryFn: () => rpc<MapData>("fm_get", { _org: org, _school: school }),
  });
  const [bid, setBid] = useState("");
  const [search, setSearch] = useState("");
  const [cat, setCat] = useState<RoomCat | "">("");
  const [status, setStatus] = useState("");
  const [editB, setEditB] = useState<Partial<Building> | null>(null);
  const [editR, setEditR] = useState<Partial<Room> | null>(null);
  const [view, setView] = useState<Room | null>(null);
  const data = q.data;
  useEffect(() => {
    if (data && !data.buildings.some((b) => b.id === bid)) setBid(data.buildings[0]?.id ?? "");
  }, [data, bid]);
  const building = data?.buildings.find((b) => b.id === bid);
  const inBuilding = useMemo(
    () => (data?.rooms ?? []).filter((r) => r.building_id === bid),
    [data, bid],
  );
  const shown = useMemo(
    () => filterRooms(inBuilding, search, cat, status),
    [inBuilding, search, cat, status],
  );
  const stats = useMemo(() => mapStats(data?.rooms ?? []), [data]);
  if (q.isLoading) return <LoadingState />;
  if (q.error || !data)
    return <ErrorState message={arabicError(q.error)} onRetry={() => void q.refetch()} />;

  return (
    <div className="space-y-5">
      {!!data.buildings.length && (
        <div className="flex justify-end">
          <Button
            variant="outline"
            disabled={!!cat && !stats.byCat.some((c) => c.cat === cat)}
            onClick={() => {
              try {
                printMap(mapPrintScope(data, cat), schoolName, cat);
              } catch (error) {
                toast.error(arabicError(error));
              }
            }}
          >
            <Printer className="size-4" />
            {cat ? t("w28.1412", { p0: CATS[cat] }) : t("w28.1413")}
          </Button>
        </div>
      )}
      <StatsPanel
        stats={stats}
        buildings={data.buildings.length}
        onCat={(c) => setCat(c === cat ? "" : c)}
        cat={cat}
      />
      {!data.buildings.length ? (
        <EmptyState
          title={t("w28.1414")}
          hint={canCreate ? t("w28.1415") : t("w28.1416")}
          action={
            canCreate ? (
              <Button onClick={() => setEditB({ floors: 1, has_basement: false })}>
                <Plus className="size-4" />
                {t("w28.1417")}
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div className="grid gap-5 lg:grid-cols-[1fr_320px]">
          <div className="min-w-0 space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              {data.buildings.map((b) => (
                <Button
                  key={b.id}
                  size="sm"
                  variant={b.id === bid ? "default" : "outline"}
                  onClick={() => setBid(b.id)}
                >
                  <Building2 className="size-4" />
                  {b.name}
                </Button>
              ))}
              {canCreate && (
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => setEditB({ floors: 1, has_basement: false })}
                >
                  <Plus className="size-4" />
                  {t("w28.1418")}
                </Button>
              )}
              <span className="ms-auto" />
              {canCreate && building && (
                <Button
                  size="sm"
                  onClick={() =>
                    setEditR({
                      building_id: building.id,
                      category: "classroom",
                      floor: 0,
                      status: "ready",
                    })
                  }
                >
                  <Plus className="size-4" />
                  {t("w28.1419")}
                </Button>
              )}
            </div>
            <div className="flex flex-wrap gap-2">
              <div className="relative min-w-48 flex-1">
                <Search className="absolute start-3 top-3 size-4 text-muted-foreground" />
                <Input
                  aria-label={t("w28.1420")}
                  className="ps-9"
                  placeholder={t("w28.1421")}
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>
              <select
                aria-label={t("w28.958")}
                className={selectCls("w-44")}
                value={cat}
                onChange={(e) => setCat(CAT_ORDER.find((k) => k === e.target.value) ?? "")}
              >
                <option value="">{t("w28.959")}</option>
                {CAT_ORDER.map((k) => (
                  <option key={k} value={k}>
                    {CATS[k]}
                  </option>
                ))}
              </select>
              <select
                aria-label={t("w28.63")}
                className={selectCls("w-36")}
                value={status}
                onChange={(e) => setStatus(e.target.value)}
              >
                <option value="">{t("w28.64")}</option>
                {Object.entries(ROOM_STATUS).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </div>
            {building && (
              <FloorMap
                building={building}
                rooms={shown}
                filtered={shown.length !== inBuilding.length}
                onOpen={setView}
              />
            )}
          </div>
          {building && (
            <BuildingPanel
              building={building}
              rooms={inBuilding}
              canEdit={canEdit}
              onEdit={() => setEditB(building)}
            />
          )}
        </div>
      )}
      {editB && (
        <BuildingDialog
          org={org}
          school={school}
          init={editB}
          onClose={() => setEditB(null)}
          onSaved={(id) => {
            setBid(id);
            setEditB(null);
          }}
        />
      )}
      {editR && data.buildings.length > 0 && (
        <RoomDialog
          org={org}
          school={school}
          buildings={data.buildings}
          init={editR}
          onClose={() => setEditR(null)}
        />
      )}
      {view && (
        <RoomView
          room={view}
          building={data.buildings.find((b) => b.id === view.building_id)}
          canEdit={canEdit}
          org={org}
          school={school}
          onClose={() => setView(null)}
          onEdit={() => {
            setEditR(view);
            setView(null);
          }}
        />
      )}
    </div>
  );
}

function printMap(data: MapData, school: string, category: RoomCat | "") {
  const stats = mapStats(data.rooms);
  const rows = data.buildings.flatMap((b) =>
    floorsOf(b).flatMap((floor) => {
      const location = [b.name, floorLabel(floor)];
      const rooms = data.rooms.filter((r) => r.building_id === b.id && r.floor === floor);
      return rooms.length
        ? rooms.map((r) => [
            ...location,
            [r.name, r.code, CATS[r.category]].filter(Boolean).join(" · "),
            ROOM_STATUS[r.status] ?? r.status,
            [
              r.capacity != null && t("w28.1422", { capacity: r.capacity }),
              r.area != null && t("w28.1423", { area: r.area }),
            ]
              .filter(Boolean)
              .join(" · ") || "—",
            [
              r.resp_name,
              r.resp_roles.length > 0 && rolesLabel(r.resp_roles),
              r.resp_title,
              r.resp_notes && t("w28.1424", { resp_notes: r.resp_notes }),
            ]
              .filter(Boolean)
              .join(" · ") || "—",
            [
              r.equipment && t("w28.1425", { equipment: r.equipment }),
              r.notes && t("w28.1426", { notes: r.notes }),
            ]
              .filter(Boolean)
              .join(" · ") || "—",
          ])
        : category
          ? []
          : [[...location, t("w28.1427"), "—", "—", "—", "—"]];
    }),
  );
  printReport(
    {
      title: t("w28.1410"),
      school,
      filters: category ? [CATS[category]] : [],
      count: false,
      details: [
        t("w28.1428", {
          length: data.buildings.length,
          rooms: stats.rooms,
          maintenance: stats.maintenance,
          closed: stats.closed,
          noResp: stats.noResp,
        }),
        t("w28.1429", {
          p0: stats.withCapacity
            ? tt("w28.2377", {
                capacity: stats.capacity,
                withCapacity: stats.withCapacity,
              })
            : tt("w28.1441"),
        }),
        ...stats.byCat.map(({ cat, count }) => `${CATS[cat]}: ${count}`),
        ...data.buildings.map((b) =>
          t("w28.1430", {
            name: b.name,
            floors: b.floors,
            p2: b.has_basement ? tt("w28.1451") : "",
            p3: b.notes ? tt("w28.2378", { notes: b.notes }) : "",
          }),
        ),
      ],
    },
    [
      t("w28.1431"),
      t("w28.1432"),
      t("w28.1433"),
      t("w28.63"),
      t("w28.1434"),
      t("w28.1435"),
      t("w28.1436"),
    ],
    rows,
  );
}

function StatsPanel({
  stats,
  buildings,
  cat,
  onCat,
}: {
  stats: ReturnType<typeof mapStats>;
  buildings: number;
  cat: string;
  onCat: (c: RoomCat) => void;
}) {
  const t = useT();
  const tiles: [string, string, (string | undefined)?][] = [
    [t("w28.1437"), String(buildings)],
    [t("w28.1438"), String(stats.rooms)],
    [
      t("w28.1439"),
      stats.withCapacity ? t("w28.1440", { capacity: stats.capacity }) : t("w28.1441"),
      stats.withCapacity && stats.withCapacity < stats.rooms
        ? t("w28.1442", { withCapacity: stats.withCapacity })
        : undefined,
    ],
    [t("w28.1443"), String(stats.noResp)],
    [t("w28.1399"), String(stats.maintenance)],
    [t("w28.1400"), String(stats.closed)],
  ];
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {tiles.map(([l, v, h]) => (
          <div key={l} className="rounded-xl border bg-card p-3">
            <div className="text-xs text-muted-foreground">{l}</div>
            <div className="mt-1 text-xl font-bold">{v}</div>
            {h && <div className="text-[11px] text-muted-foreground">{h}</div>}
          </div>
        ))}
      </div>
      {stats.byCat.length > 0 && (
        <div className="flex flex-wrap gap-2" aria-label={t("w28.1444")}>
          {stats.byCat.map((c) => {
            const I = ICON[c.cat];
            return (
              <button
                key={c.cat}
                type="button"
                aria-pressed={cat === c.cat}
                onClick={() => onCat(c.cat)}
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs transition ${cat === c.cat ? "border-primary bg-primary text-primary-foreground" : "bg-card hover:bg-muted"}`}
              >
                <I className="size-3.5" aria-hidden />
                {CATS[c.cat]} <b>{c.count}</b>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

function FloorMap({
  building,
  rooms,
  filtered,
  onOpen,
}: {
  building: Building;
  rooms: Room[];
  filtered: boolean;
  onOpen: (r: Room) => void;
}) {
  const t = useT();
  return (
    <div className="overflow-hidden rounded-2xl border bg-card">
      {floorsOf(building).map((f) => {
        const list = rooms.filter((r) => r.floor === f);
        return (
          <section
            key={f}
            className="grid border-b last:border-b-0 sm:grid-cols-[110px_1fr]"
            aria-label={floorLabel(f)}
          >
            <div className="flex items-center gap-2 bg-muted/60 px-3 py-2 text-sm font-semibold sm:flex-col sm:items-start sm:justify-center">
              {floorLabel(f)}
              <span className="text-xs font-normal text-muted-foreground">
                {list.length} {t("w28.1445")}
              </span>
            </div>
            <div className="flex min-h-20 flex-wrap content-start gap-2 p-3">
              {!list.length && (
                <span className="self-center text-xs text-muted-foreground">
                  {filtered ? t("w28.1446") : t("w28.1427")}
                </span>
              )}
              {list.map((r) => {
                const I = ICON[r.category] ?? Square;
                return (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => onOpen(r)}
                    className={`group w-40 rounded-xl border p-2.5 text-start transition hover:border-primary hover:shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${r.status === "ready" ? "bg-background" : "bg-muted/50 border-dashed"}`}
                  >
                    <div className="flex items-center gap-2">
                      <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary">
                        <I className="size-4" aria-hidden />
                      </span>
                      <div className="min-w-0">
                        <div className="truncate text-sm font-semibold">{r.name}</div>
                        <div className="truncate text-[11px] text-muted-foreground">
                          {CATS[r.category]}
                          {r.code ? ` · ${r.code}` : ""}
                        </div>
                      </div>
                    </div>
                    <div className="mt-2 flex items-center justify-between gap-1 text-[11px] text-muted-foreground">
                      <span className="flex min-w-0 items-center gap-1 truncate">
                        <UserRound className="size-3 shrink-0" aria-hidden />
                        {r.resp_name ?? r.resp_title ?? t("w28.1443")}
                      </span>
                      {r.status !== "ready" ? (
                        <StatusTag s={r.status} />
                      ) : (
                        r.capacity != null && (
                          <span>
                            {r.capacity} {t("w28.1447")}
                          </span>
                        )
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </section>
        );
      })}
    </div>
  );
}

function BuildingPanel({
  building,
  rooms,
  canEdit,
  onEdit,
}: {
  building: Building;
  rooms: Room[];
  canEdit: boolean;
  onEdit: () => void;
}) {
  const t = useT();
  const s = mapStats(rooms);
  return (
    <aside className="space-y-3">
      <div className="space-y-2 rounded-2xl border bg-card p-4 text-sm">
        <div className="flex items-center justify-between">
          <b>{building.name}</b>
          {canEdit && (
            <Button size="icon" variant="ghost" aria-label={t("w28.1448")} onClick={onEdit}>
              <Pencil className="size-4" />
            </Button>
          )}
        </div>
        <div className="text-muted-foreground">
          {building.floors} {building.floors === 1 ? t("w28.1449") : t("w28.1450")}
          {building.has_basement ? t("w28.1451") : ""} · {s.rooms} {t("w28.1445")}
        </div>
        {building.notes && (
          <p className="whitespace-pre-wrap text-xs text-muted-foreground">{building.notes}</p>
        )}
        {s.byCat.length > 0 && (
          <ul className="space-y-1 border-t pt-2">
            {s.byCat.map((c) => {
              const I = ICON[c.cat];
              return (
                <li key={c.cat} className="flex items-center gap-2 text-xs">
                  <I className="size-3.5 text-primary" aria-hidden />
                  {CATS[c.cat]}
                  <span className="ms-auto font-semibold">{c.count}</span>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </aside>
  );
}

function BuildingDialog({
  org,
  school,
  init,
  onClose,
  onSaved,
}: {
  org: string;
  school: string;
  init: Partial<Building>;
  onClose: () => void;
  onSaved: (id: string) => void;
}) {
  const t = useT();
  const qc = useQueryClient();
  const [f, setF] = useState({
    name: init.name ?? "",
    floors: String(init.floors ?? 1),
    has_basement: !!init.has_basement,
    notes: init.notes ?? "",
  });
  const save = useMutation({
    mutationFn: () =>
      rpc<string>("fm_save_building", {
        _org: org,
        _p: {
          id: init.id ?? null,
          school_id: school,
          name: f.name,
          floors: Number(f.floors),
          has_basement: f.has_basement,
          notes: f.notes,
          image_file_id: init.image_file_id ?? null,
        },
      }),
    onSuccess: (id) => {
      toast.success(t("w28.1452"));
      void qc.invalidateQueries({ queryKey: ["fm"] });
      onSaved(id);
    },
    onError: (e) => toast.error(arabicError(e)),
  });
  const del = useMutation({
    mutationFn: () => rpc("fm_delete", { _org: org, _kind: "building", _id: init.id }),
    onSuccess: () => {
      toast.success(t("w28.1453"));
      void qc.invalidateQueries({ queryKey: ["fm"] });
      onClose();
    },
    onError: (e) => toast.error(arabicError(e)),
  });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent dir="rtl">
        <DialogHeader>
          <DialogTitle>{init.id ? t("w28.1448") : t("w28.1417")}</DialogTitle>
        </DialogHeader>
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            save.mutate();
          }}
        >
          <div className="space-y-1">
            <Label htmlFor="fb-n">{t("w28.1454")}</Label>
            <Input
              id="fb-n"
              value={f.name}
              onChange={(e) => setF({ ...f, name: e.target.value })}
              placeholder={t("w28.1455")}
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label htmlFor="fb-f">{t("w28.1456")}</Label>
              <Input
                id="fb-f"
                type="number"
                min={1}
                max={30}
                value={f.floors}
                onChange={(e) => setF({ ...f, floors: e.target.value })}
              />
            </div>
            <label className="flex items-end gap-2 pb-2 text-sm">
              <input
                type="checkbox"
                checked={f.has_basement}
                onChange={(e) => setF({ ...f, has_basement: e.target.checked })}
              />
              {t("w28.1457")}
            </label>
          </div>
          <div className="space-y-1">
            <Label htmlFor="fb-no">{t("w28.383")}</Label>
            <Textarea
              id="fb-no"
              rows={2}
              value={f.notes}
              onChange={(e) => setF({ ...f, notes: e.target.value })}
              placeholder={t("w28.1458")}
            />
          </div>
          <div className="flex gap-2">
            <Button type="submit" disabled={save.isPending}>
              {t("w28.985")}
            </Button>
            <Button type="button" variant="outline" onClick={onClose}>
              {t("w28.57")}
            </Button>
            {init.id && (
              <Button
                type="button"
                variant="ghost"
                className="ms-auto text-destructive"
                onClick={async () => {
                  if (await ask(t("w28.1459"), { destructive: true })) del.mutate();
                }}
              >
                <Trash2 className="size-4" />
                {t("w28.955")}
              </Button>
            )}
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function RoomDialog({
  org,
  school,
  buildings,
  init,
  onClose,
}: {
  org: string;
  school: string;
  buildings: Building[];
  init: Partial<Room>;
  onClose: () => void;
}) {
  const t = useT();
  const qc = useQueryClient();
  const [f, setF] = useState({
    building_id: init.building_id ?? buildings[0]!.id,
    category: (init.category ?? "classroom") as RoomCat,
    name: init.name ?? "",
    code: init.code ?? "",
    floor: init.floor ?? 0,
    capacity: init.capacity != null ? String(init.capacity) : "",
    area: init.area != null ? String(init.area) : "",
    status: init.status ?? "ready",
    resp_user: init.resp_user ?? "",
    resp_title: init.resp_title ?? "",
    resp_phone: init.resp_phone ?? "",
    resp_notes: init.resp_notes ?? "",
    equipment: init.equipment ?? "",
    notes: init.notes ?? "",
  });
  const chosen = usePeopleByIds(
    { purpose: "facility_resp", school },
    f.resp_user ? [f.resp_user] : [],
  );
  const b = buildings.find((x) => x.id === f.building_id);
  const problems = roomProblems(f, b);
  const [tried, setTried] = useState(false);
  const save = useMutation({
    mutationFn: () =>
      rpc("fm_save_room", {
        _org: org,
        _p: {
          ...f,
          id: init.id ?? null,
          resp_user: f.resp_user || null,
          resp_phone: null,
        },
      }),
    onSuccess: () => {
      toast.success(t("w28.1460"));
      void qc.invalidateQueries({ queryKey: ["fm"] });
      onClose();
    },
    onError: (e) => toast.error(arabicError(e)),
  });
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) =>
    setF({ ...f, [k]: e.target.value });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent dir="rtl" className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{init.id ? t("w28.1461") : t("w28.1419")}</DialogTitle>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            setTried(true);
            if (!problems.length) save.mutate();
          }}
        >
          <fieldset className="grid gap-3 sm:grid-cols-2">
            <legend className="mb-2 text-sm font-semibold">{t("w28.1462")}</legend>
            <div className="space-y-1">
              <Label htmlFor="fr-c">{t("w28.958")}</Label>
              <select
                id="fr-c"
                className={selectCls("w-full")}
                value={f.category}
                onChange={set("category")}
              >
                {CAT_ORDER.map((k) => (
                  <option key={k} value={k}>
                    {CATS[k]}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="fr-n">{t("w28.1463")}</Label>
              <Input id="fr-n" value={f.name} onChange={set("name")} placeholder={t("w28.1464")} />
            </div>
            <div className="space-y-1">
              <Label htmlFor="fr-code">{t("w28.1465")}</Label>
              <Input id="fr-code" value={f.code} onChange={set("code")} placeholder="A-104" />
            </div>
            <div className="space-y-1">
              <Label htmlFor="fr-s">{t("w28.63")}</Label>
              <select
                id="fr-s"
                className={selectCls("w-full")}
                value={f.status}
                onChange={set("status")}
              >
                {Object.entries(ROOM_STATUS).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="fr-b">{t("w28.1431")}</Label>
              <select
                id="fr-b"
                className={selectCls("w-full")}
                value={f.building_id}
                onChange={(e) => setF({ ...f, building_id: e.target.value, floor: 0 })}
              >
                {buildings.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="fr-f">{t("w28.1432")}</Label>
              <select
                id="fr-f"
                className={selectCls("w-full")}
                value={f.floor}
                onChange={(e) => setF({ ...f, floor: Number(e.target.value) })}
              >
                {b &&
                  floorsOf(b)
                    .slice()
                    .reverse()
                    .map((x) => (
                      <option key={x} value={x}>
                        {floorLabel(x)}
                      </option>
                    ))}
              </select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="fr-cap">{t("w28.1466")}</Label>
              <Input
                id="fr-cap"
                inputMode="numeric"
                value={f.capacity}
                onChange={set("capacity")}
                placeholder={t("w28.1467")}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="fr-a">{t("w28.1468")}</Label>
              <Input id="fr-a" inputMode="decimal" value={f.area} onChange={set("area")} />
            </div>
            <div className="space-y-1 sm:col-span-2">
              <Label htmlFor="fr-eq">{t("w28.1469")}</Label>
              <Textarea
                id="fr-eq"
                rows={2}
                value={f.equipment}
                onChange={set("equipment")}
                placeholder={t("w28.1470")}
              />
            </div>
          </fieldset>
          <fieldset className="grid gap-3 rounded-xl border p-3 sm:grid-cols-2">
            <legend className="px-1 text-sm font-semibold">{t("w28.1471")}</legend>
            <div className="space-y-2 sm:col-span-2">
              <div className="flex flex-wrap items-center gap-2 rounded-lg bg-muted/50 px-3 py-2 text-sm">
                <UserRound className="size-4 text-primary" aria-hidden />
                <span className="text-muted-foreground">{t("w28.1472")}</span>
                {f.resp_user ? (
                  <b>{chosen.data?.get(f.resp_user)?.full_name ?? init.resp_name ?? "…"}</b>
                ) : (
                  <span className="text-muted-foreground">{t("w28.1473")}</span>
                )}
                {f.resp_user && (chosen.data?.get(f.resp_user)?.roles.length ?? 0) > 0 && (
                  <span className="text-xs text-muted-foreground">
                    — {rolesLabel(chosen.data!.get(f.resp_user)!.roles)}
                  </span>
                )}
              </div>
              <PeoplePicker
                purpose="facility_resp"
                school={school}
                single
                compact
                label={t("w28.1409")}
                value={f.resp_user ? [f.resp_user] : []}
                onChange={(v) => setF({ ...f, resp_user: v[0] ?? "" })}
              />
            </div>
            <div className="space-y-1 sm:col-span-2">
              <Label htmlFor="fr-rt">{t("w28.1474")}</Label>
              <Input
                id="fr-rt"
                value={f.resp_title}
                onChange={set("resp_title")}
                placeholder={t("w28.1475")}
              />
            </div>
            <div className="space-y-1 sm:col-span-2">
              <Label htmlFor="fr-rn">{t("w28.1476")}</Label>
              <Textarea
                id="fr-rn"
                rows={2}
                value={f.resp_notes}
                onChange={set("resp_notes")}
                placeholder={t("w28.1477")}
              />
            </div>
          </fieldset>
          <div className="space-y-1">
            <Label htmlFor="fr-no">{t("w28.383")}</Label>
            <Textarea id="fr-no" rows={2} value={f.notes} onChange={set("notes")} />
          </div>
          {tried && problems.length > 0 && (
            <ul
              role="alert"
              className="list-inside list-disc rounded-md bg-destructive/10 p-2 text-sm text-destructive"
            >
              {problems.map((p) => (
                <li key={p}>{p}</li>
              ))}
            </ul>
          )}
          <div className="flex gap-2">
            <Button type="submit" disabled={save.isPending}>
              {t("w28.985")}
            </Button>
            <Button type="button" variant="outline" onClick={onClose}>
              {t("w28.57")}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function RoomView({
  org,
  room,
  building,
  canEdit,
  onClose,
  onEdit,
}: {
  org: string;
  school: string;
  room: Room;
  building: Building | undefined;
  canEdit: boolean;
  onClose: () => void;
  onEdit: () => void;
}) {
  const t = useT();
  const qc = useQueryClient();
  const del = useMutation({
    mutationFn: () => rpc("fm_delete", { _org: org, _kind: "room", _id: room.id }),
    onSuccess: () => {
      toast.success(t("w28.1478"));
      void qc.invalidateQueries({ queryKey: ["fm"] });
      onClose();
    },
    onError: (e) => toast.error(arabicError(e)),
  });
  const I = ICON[room.category] ?? Square;
  const row = (l: string, v: ReactNode) =>
    v ? (
      <div className="flex gap-3 py-1.5 text-sm">
        <span className="w-28 shrink-0 text-muted-foreground">{l}</span>
        <span className="min-w-0 whitespace-pre-wrap">{v}</span>
      </div>
    ) : null;
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent dir="rtl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <span className="grid size-8 place-items-center rounded-lg bg-primary/10 text-primary">
              <I className="size-4" />
            </span>
            {room.name}
          </DialogTitle>
        </DialogHeader>
        <div className="divide-y">
          {row(t("w28.958"), CATS[room.category])}
          {row(t("w28.971"), room.code)}
          {row(t("w28.79"), `${building?.name ?? ""} — ${floorLabel(room.floor)}`)}
          {row(t("w28.63"), <StatusTag s={room.status} />)}
          {row(
            t("w28.1305"),
            room.capacity != null ? t("w28.1440", { capacity: room.capacity }) : t("w28.1441"),
          )}
          {row(t("w28.1479"), room.area != null ? t("w28.1480", { area: room.area }) : null)}
          {row(t("w28.1469"), room.equipment)}
        </div>
        <div className="rounded-xl border bg-muted/40 p-3">
          <div className="mb-1 flex items-center gap-2 text-sm font-semibold">
            <UserRound className="size-4" />
            {t("w28.1471")}
          </div>
          {!room.resp_user && !room.resp_title ? (
            <p className="text-sm text-muted-foreground">{t("w28.1481")}</p>
          ) : (
            <>
              <div className="text-sm">
                <span className="text-muted-foreground">{t("w28.1482")} </span>
                {room.resp_name ? (
                  <>
                    <b>{room.resp_name}</b>
                    {room.resp_roles.length > 0 && (
                      <span className="text-muted-foreground">
                        {" "}
                        — {rolesLabel(room.resp_roles)}
                      </span>
                    )}
                  </>
                ) : (
                  <span className="text-destructive">{t("w28.1483")}</span>
                )}
              </div>
              {room.resp_title && (
                <div className="text-sm">
                  <span className="text-muted-foreground">{t("w28.1484")} </span>
                  {room.resp_title}
                </div>
              )}
              {room.resp_notes && (
                <p className="mt-1 whitespace-pre-wrap text-xs text-muted-foreground">
                  {room.resp_notes}
                </p>
              )}
            </>
          )}
        </div>
        {room.notes && (
          <p className="whitespace-pre-wrap text-sm text-muted-foreground">{room.notes}</p>
        )}
        {canEdit && (
          <div className="flex gap-2">
            <Button onClick={onEdit}>
              <Pencil className="size-4" />
              {t("w28.249")}
            </Button>
            <Button
              variant="ghost"
              className="ms-auto text-destructive"
              onClick={async () => {
                if (
                  await ask(t("w28.1485", { name: room.name }), {
                    destructive: true,
                  })
                )
                  del.mutate();
              }}
            >
              <Trash2 className="size-4" />
              {t("w28.955")}
            </Button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
