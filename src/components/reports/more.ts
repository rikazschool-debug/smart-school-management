import {
  all,
  allRpc,
  db,
  inPeriod,
  lbl,
  rday,
  within,
  type Def,
  type Row,
} from "@/components/reports/core";
import { groupCount } from "@/lib/report-builder";
import { DAY_STATUS, KIND as PICK_KIND, MOVE_KIND, PICKUP_STATUS } from "@/lib/attendance";
import { SUB_STATUS } from "@/lib/homework";
import { FAMILY_REQUEST_KINDS } from "@/components/family/requests";
import { PRIORITY as ADM_PRIORITY, REQ_STATUS, TASK_STATUS } from "@/components/admin/shared";
import { STATUS as AD_STATUS } from "@/components/admissions/shared";
import { PRIORITY as MT_PRIORITY, STATUS as MT_STATUS } from "@/components/maintenance/shared";
import { R_KIND, R_STATUS } from "@/components/procurement/requests";
import { PRIO as SP_PRIO, STATUS as SP_STATUS } from "@/components/support/support";
import { t as tt, localeOf } from "@/i18n";
import { lo } from "@/i18n/ws28";

const SUBST: Record<string, string> = {
  get active() {
    return tt("w28.1295");
  },
  get assigned() {
    return tt("w28.1296");
  },
  get cancelled() {
    return tt("w28.201");
  },
};
const FAM: Record<string, string> = {
  get processing() {
    return tt("w28.756");
  },
  get accepted() {
    return tt("w28.488");
  },
  get rejected() {
    return tt("w28.206");
  },
};
const CIRC: Record<string, string> = {
  get draft() {
    return tt("w28.202");
  },
  get published() {
    return tt("w28.523");
  },
  get archived() {
    return tt("w28.208");
  },
};
const CORR: Record<string, string> = {
  get pending() {
    return tt("w28.1297");
  },
  get approved() {
    return tt("w28.522");
  },
  get rejected() {
    return tt("w28.206");
  },
};
const POST: Record<string, string> = {
  get draft() {
    return tt("w28.202");
  },
  get published() {
    return tt("w28.523");
  },
  get archived() {
    return tt("w28.208");
  },
  get hidden() {
    return tt("w28.1298");
  },
};
const CV: Record<string, string> = {
  get draft() {
    return tt("w28.202");
  },
  get submitted() {
    return tt("w28.1299");
  },
  get approved() {
    return tt("w28.1300");
  },
  get returned() {
    return tt("w28.1301");
  },
};
const yes = (v: unknown) => (v ? tt("w28.344") : tt("w28.345"));
const n = (v: unknown) => (v == null || v === "" ? "" : Number(v));

export const MORE_REPORTS: Record<string, Def> = {
  sections_capacity: {
    get group() {
      return tt("w28.1012");
    },
    get label() {
      return tt("w28.1302");
    },
    get summary() {
      return tt("w28.1255");
    },
    get note() {
      return tt("w28.1303");
    },
    run: async (p) => {
      const secs = await all((a, b) =>
        db
          .from("sections")
          .select("id, name, capacity, grades(name, sort_order)")
          .eq("school_id", p.school)
          .range(a, b),
      );
      const enr = await all((a, b) =>
        db
          .from("enrollments")
          .select("section_id")
          .eq("school_id", p.school)
          .eq("status", "active")
          .range(a, b),
      );
      const cnt = new Map<string, number>();
      for (const e of enr) cnt.set(e["section_id"], (cnt.get(e["section_id"]) ?? 0) + 1);
      const sorted = [...secs].sort(
        (x, y) =>
          (x["grades"]?.sort_order ?? 0) - (y["grades"]?.sort_order ?? 0) ||
          String(x["name"]).localeCompare(String(y["name"]), "ar"),
      );
      const rows = sorted.map((s) => {
        const c = cnt.get(s["id"]) ?? 0;
        const cap = Number(s["capacity"] ?? 0);
        return [
          s["grades"]?.name ?? "",
          s["name"],
          c,
          cap || "",
          cap ? `${Math.round((c / cap) * 100)}%` : "",
          cap ? Math.max(cap - c, 0) : "",
        ];
      });
      const tc = rows.reduce((t, r) => t + Number(r[2]), 0),
        tcap = sorted.reduce((t, s) => t + Number(s["capacity"] ?? 0), 0);
      return {
        headers: [
          tt("w28.376"),
          tt("w28.445"),
          tt("w28.1304"),
          tt("w28.1305"),
          tt("w28.1306"),
          tt("w28.1307"),
        ],
        rows: rows.length
          ? [
              ...rows,
              [
                tt("w28.1308"),
                "",
                tc,
                tcap || "",
                tcap ? `${Math.round((tc / tcap) * 100)}%` : "",
                tcap ? Math.max(tcap - tc, 0) : "",
              ],
            ]
          : [],
      };
    },
  },
  authorized_pickups: {
    get group() {
      return tt("w28.1012");
    },
    get label() {
      return tt("w28.1309");
    },
    get summary() {
      return tt("w28.1310");
    },
    get note() {
      return tt("w28.1260");
    },
    run: async (p, detail) => {
      const rows = await all((a, b) =>
        within(
          db
            .from("authorized_pickups")
            .select("full_name, relationship, phone, active, created_at, students(full_name)")
            .eq("school_id", p.school),
          "created_at",
          p,
        ).range(a, b),
      );
      if (detail)
        return {
          headers: [
            tt("w28.1311"),
            tt("w28.361"),
            tt("w28.1272"),
            tt("w28.387"),
            tt("w28.1164"),
            tt("w28.1261"),
          ],
          rows: rows.map((r) => [
            r["full_name"],
            r["students"]?.full_name,
            r["relationship"],
            r["phone"],
            yes(r["active"]),
            rday(r["created_at"]),
          ]),
        };
      return groupCount(rows, [tt("w28.1272"), tt("w28.1164")], (r) => [
        r["relationship"] ?? "",
        yes(r["active"]),
      ]);
    },
  },
  family_requests: {
    get group() {
      return tt("w28.1012");
    },
    get label() {
      return tt("w28.1312");
    },
    get summary() {
      return tt("w28.1275");
    },
    get note() {
      return tt("w28.1313");
    },
    run: async (p, detail) => {
      const rows = await all((a, b) =>
        within(
          db
            .from("family_requests")
            .select("ref, kind, status, created_at, decided_at, students(full_name)")
            .eq("school_id", p.school),
          "created_at",
          p,
        )
          .order("created_at")
          .range(a, b),
      );
      if (detail)
        return {
          headers: [
            tt("w28.360"),
            tt("w28.361"),
            tt("w28.70"),
            tt("w28.63"),
            tt("w28.391"),
            tt("w28.762"),
          ],
          rows: rows.map((r) => [
            r["ref"],
            r["students"]?.full_name,
            lbl(FAMILY_REQUEST_KINDS, r["kind"]),
            lbl(FAM, r["status"]),
            rday(r["created_at"]),
            rday(r["decided_at"]),
          ]),
        };
      return groupCount(rows, [tt("w28.70"), tt("w28.63")], (r) => [
        lbl(FAMILY_REQUEST_KINDS, r["kind"]),
        lbl(FAM, r["status"]),
      ]);
    },
  },
  admissions: {
    get group() {
      return tt("w28.1012");
    },
    get label() {
      return tt("w28.306");
    },
    get summary() {
      return tt("w28.1314");
    },
    get note() {
      return tt("w28.1315");
    },
    run: async (p, detail) => {
      const { data, error } = await db.rpc("ad_list", {
        _org: p.org,
        _f: {
          school: p.school,
          from: p.from ?? "",
          to: p.to ?? "",
          export: true,
        },
        _limit: 5000,
        _offset: 0,
      });
      if (error) throw error;
      const rows = ((data as { rows?: Row[] } | null)?.rows ?? []).filter((r) =>
        inPeriod(r["submitted_at"], p),
      );
      if (detail)
        return {
          headers: [
            tt("w28.360"),
            tt("w28.361"),
            tt("w28.362"),
            tt("w28.363"),
            tt("w28.376"),
            tt("w28.63"),
            tt("w28.364"),
            tt("w28.391"),
          ],
          rows: rows.map((r) => [
            r["ref"],
            r["student_name"],
            r["guardian_name"],
            r["stage"] ?? "",
            r["grade"] ?? "",
            lbl(AD_STATUS, r["status"]),
            r["assignee_name"] ?? tt("w28.341"),
            rday(r["submitted_at"]),
          ]),
        };
      return groupCount(rows, [tt("w28.63"), tt("w28.376")], (r) => [
        lbl(AD_STATUS, r["status"]),
        r["grade"] ?? tt("w28.340"),
      ]);
    },
  },

  attendance_corrections: {
    get group() {
      return tt("w28.1262");
    },
    get label() {
      return tt("w28.1316");
    },
    get summary() {
      return tt("w28.1264");
    },
    get note() {
      return tt("w28.1317");
    },
    run: async (p, detail) => {
      const rows = await all((a, b) =>
        within(
          db
            .from("attendance_corrections")
            .select("status, old_status, new_status, reason, requested_at, decided_at")
            .eq("school_id", p.school),
          "requested_at",
          p,
        )
          .order("requested_at")
          .range(a, b),
      );
      if (detail)
        return {
          headers: [
            tt("w28.1318"),
            tt("w28.73"),
            tt("w28.74"),
            tt("w28.829"),
            tt("w28.63"),
            tt("w28.762"),
          ],
          rows: rows.map((r) => [
            rday(r["requested_at"]),
            lbl(DAY_STATUS, r["old_status"]),
            lbl(DAY_STATUS, r["new_status"]),
            r["reason"],
            lbl(CORR, r["status"]),
            rday(r["decided_at"]),
          ]),
        };
      return groupCount(rows, [tt("w28.63"), tt("w28.1319")], (r) => [
        lbl(CORR, r["status"]),
        lbl(DAY_STATUS, r["new_status"]),
      ]);
    },
  },
  pickups: {
    get group() {
      return tt("w28.1262");
    },
    get label() {
      return tt("w28.1320");
    },
    get summary() {
      return tt("w28.1275");
    },
    get note() {
      return tt("w28.1317");
    },
    run: async (p, detail) => {
      const rows = await all((a, b) =>
        within(
          db
            .from("pickup_requests")
            .select(
              "req_date, kind, status, reason, pickup_name, created_at, handed_at, students(full_name)",
            )
            .eq("school_id", p.school),
          "req_date",
          p,
          false,
        )
          .order("req_date")
          .range(a, b),
      );
      if (detail)
        return {
          headers: [
            tt("w28.21"),
            tt("w28.361"),
            tt("w28.70"),
            tt("w28.63"),
            tt("w28.1321"),
            tt("w28.829"),
            tt("w28.1322"),
          ],
          rows: rows.map((r) => [
            r["req_date"],
            r["students"]?.full_name,
            lbl(PICK_KIND, r["kind"]),
            lbl(PICKUP_STATUS, r["status"]),
            r["pickup_name"],
            r["reason"],
            r["handed_at"]
              ? new Date(r["handed_at"]).toLocaleTimeString(lo("ar-SA"), {
                  timeZone: "Asia/Riyadh",
                  hour: "2-digit",
                  minute: "2-digit",
                })
              : "",
          ]),
        };
      return groupCount(rows, [tt("w28.70"), tt("w28.63")], (r) => [
        lbl(PICK_KIND, r["kind"]),
        lbl(PICKUP_STATUS, r["status"]),
      ]);
    },
  },
  gate: {
    get group() {
      return tt("w28.1262");
    },
    get label() {
      return tt("w28.1323");
    },
    get summary() {
      return tt("w28.1324");
    },
    get note() {
      return tt("w28.1325");
    },
    run: async (p, detail) => {
      const rows = await all((a, b) =>
        within(
          db
            .from("gate_movements")
            .select("date, kind, at, note, students(full_name)")
            .eq("school_id", p.school),
          "date",
          p,
          false,
        )
          .order("at")
          .range(a, b),
      );
      if (detail)
        return {
          headers: [tt("w28.21"), tt("w28.77"), tt("w28.361"), tt("w28.1326"), tt("w28.428")],
          rows: rows.map((r) => [
            r["date"],
            r["at"]
              ? new Date(r["at"]).toLocaleTimeString(lo("ar-SA"), {
                  timeZone: "Asia/Riyadh",
                  hour: "2-digit",
                  minute: "2-digit",
                })
              : "",
            r["students"]?.full_name,
            lbl(MOVE_KIND, r["kind"]),
            r["note"],
          ]),
        };
      return groupCount(rows, [tt("w28.1326")], (r) => [lbl(MOVE_KIND, r["kind"])]);
    },
  },

  teacher_absences: {
    get group() {
      return tt("w28.1267");
    },
    get label() {
      return tt("w28.571");
    },
    get summary() {
      return tt("w28.1327");
    },
    get note() {
      return tt("w28.1328");
    },
    run: async (p, detail) => {
      const rows = await all((a, b) =>
        within(
          db
            .from("teacher_absences")
            .select("date, note, teachers(full_name)")
            .eq("school_id", p.school),
          "date",
          p,
          false,
        )
          .order("date")
          .range(a, b),
      );
      if (detail)
        return {
          headers: [tt("w28.21"), tt("w28.222"), tt("w28.428")],
          rows: rows.map((r) => [r["date"], r["teachers"]?.full_name, r["note"]]),
        };
      return groupCount(rows, [tt("w28.222")], (r) => [r["teachers"]?.full_name ?? ""]);
    },
  },
  substitutions: {
    get group() {
      return tt("w28.1267");
    },
    get label() {
      return tt("w28.1329");
    },
    get summary() {
      return tt("w28.1330");
    },
    get note() {
      return tt("w28.1331");
    },
    run: async (p, detail) => {
      const rows = await all((a, b) =>
        within(
          db
            .from("substitutions")
            .select("date, status, reason, teachers:substitute_teacher_id(full_name)")
            .eq("school_id", p.school),
          "date",
          p,
          false,
        )
          .order("date")
          .range(a, b),
      );
      if (detail)
        return {
          headers: [tt("w28.21"), tt("w28.1332"), tt("w28.63"), tt("w28.829")],
          rows: rows.map((r) => [
            r["date"],
            r["teachers"]?.full_name ?? tt("w28.341"),
            lbl(SUBST, r["status"]),
            r["reason"],
          ]),
        };
      return groupCount(rows, [tt("w28.1332"), tt("w28.63")], (r) => [
        r["teachers"]?.full_name ?? tt("w28.341"),
        lbl(SUBST, r["status"]),
      ]);
    },
  },
  assignments: {
    get group() {
      return tt("w28.1267");
    },
    get label() {
      return tt("w28.1333");
    },
    get summary() {
      return tt("w28.1327");
    },
    get note() {
      return tt("w28.1334");
    },
    run: async (p, detail) => {
      const rows = (
        await all((a, b) =>
          db
            .from("teacher_assignments")
            .select(
              "status, start_date, end_date, teachers(full_name), courses(weekly_periods, subjects(name), sections(name, grades(name)))",
            )
            .eq("school_id", p.school)
            .eq("status", "approved")
            .range(a, b),
        )
      ).filter(
        (r) =>
          (!p.to || !r["start_date"] || r["start_date"] <= p.to) &&
          (!p.from || !r["end_date"] || r["end_date"] >= p.from),
      );
      if (detail)
        return {
          headers: [
            tt("w28.222"),
            tt("w28.1335"),
            tt("w28.376"),
            tt("w28.445"),
            tt("w28.1336"),
            tt("w28.73"),
            tt("w28.74"),
          ],
          rows: rows.map((r) => [
            r["teachers"]?.full_name,
            r["courses"]?.subjects?.name,
            r["courses"]?.sections?.grades?.name,
            r["courses"]?.sections?.name,
            n(r["courses"]?.weekly_periods),
            r["start_date"] ?? "",
            r["end_date"] ?? tt("w28.1337"),
          ]),
        };
      const by = new Map<string, { c: number; w: number }>();
      for (const r of rows) {
        const k = r["teachers"]?.full_name ?? "";
        const v = by.get(k) ?? { c: 0, w: 0 };
        v.c += 1;
        v.w += Number(r["courses"]?.weekly_periods ?? 0);
        by.set(k, v);
      }
      const list = [...by.entries()]
        .sort((a, b) => a[0].localeCompare(b[0], "ar"))
        .map(([k, v]) => [k, v.c, v.w]);
      return {
        headers: [tt("w28.222"), tt("w28.1338"), tt("w28.1336")],
        rows: list.length
          ? [...list, [tt("w28.1308"), rows.length, list.reduce((t, r) => t + Number(r[2]), 0)]]
          : [],
      };
    },
  },
  class_visits: {
    get group() {
      return tt("w28.1267");
    },
    get label() {
      return tt("w28.1339");
    },
    get summary() {
      return tt("w28.1340");
    },
    get note() {
      return tt("w28.1341");
    },
    run: async (p, detail) => {
      const rows = (
        await allRpc(async () => db.rpc("cv_list" as never, { _school: p.school } as never), 100000)
      ).filter((r) => inPeriod(r["visit_date"] ?? r["created_at"], p));
      if (detail)
        return {
          headers: [
            tt("w28.21"),
            tt("w28.222"),
            tt("w28.1335"),
            tt("w28.445"),
            tt("w28.1342"),
            tt("w28.63"),
          ],
          rows: rows.map((r) => [
            rday(r["visit_date"]),
            r["teacher"] ?? "",
            r["subject"] ?? "",
            r["section"] ?? "",
            r["visit_type"] ?? "",
            lbl(CV, r["status"]),
          ]),
        };
      return groupCount(rows, [tt("w28.1342"), tt("w28.63")], (r) => [
        String(r["visit_type"] ?? ""),
        lbl(CV, r["status"]),
      ]);
    },
  },

  submissions: {
    get group() {
      return tt("w28.1274");
    },
    get label() {
      return tt("w28.1343");
    },
    get summary() {
      return tt("w28.1344");
    },
    get note() {
      return tt("w28.1345");
    },
    run: async (p, detail) => {
      const rows = await all((a, b) =>
        within(
          db
            .from("homework_submissions")
            .select(
              "status, attempt_count, last_submitted_at, students(full_name), homework(title)",
            )
            .eq("school_id", p.school),
          "last_submitted_at",
          p,
        )
          .order("last_submitted_at")
          .range(a, b),
      );
      if (detail)
        return {
          headers: [tt("w28.1346"), tt("w28.361"), tt("w28.63"), tt("w28.1347"), tt("w28.1348")],
          rows: rows.map((r) => [
            r["homework"]?.title,
            r["students"]?.full_name,
            lbl(SUB_STATUS, r["status"]),
            n(r["attempt_count"]),
            rday(r["last_submitted_at"]),
          ]),
        };
      return groupCount(rows, [tt("w28.63")], (r) => [lbl(SUB_STATUS, r["status"])]);
    },
  },
  class_posts: {
    get group() {
      return tt("w28.1274");
    },
    get label() {
      return tt("w28.1349");
    },
    get summary() {
      return tt("w28.1264");
    },
    get note() {
      return tt("w28.1276");
    },
    run: async (p, detail) => {
      const rows = await all((a, b) =>
        within(
          db
            .from("classroom_posts")
            .select("title, status, pinned, created_at")
            .eq("school_id", p.school),
          "created_at",
          p,
        )
          .order("created_at")
          .range(a, b),
      );
      if (detail)
        return {
          headers: [tt("w28.9"), tt("w28.63"), tt("w28.1350"), tt("w28.761")],
          rows: rows.map((r) => [
            r["title"],
            lbl(POST, r["status"]),
            yes(r["pinned"]),
            rday(r["created_at"]),
          ]),
        };
      return groupCount(rows, [tt("w28.63")], (r) => [lbl(POST, r["status"])]);
    },
  },

  circulars: {
    get group() {
      return tt("w28.584");
    },
    get label() {
      return tt("w28.1351");
    },
    get summary() {
      return tt("w28.1352");
    },
    get note() {
      return tt("w28.1276");
    },
    run: async (p, detail) => {
      const rows = await all((a, b) =>
        within(
          db
            .from("circulars")
            .select("title, status, priority, requires_ack, published_at, created_at")
            .eq("school_id", p.school),
          "created_at",
          p,
        )
          .order("created_at")
          .range(a, b),
      );
      if (detail)
        return {
          headers: [tt("w28.9"), tt("w28.63"), tt("w28.1353"), tt("w28.1354"), tt("w28.761")],
          rows: rows.map((r) => [
            r["title"],
            lbl(CIRC, r["status"]),
            yes(r["requires_ack"]),
            rday(r["published_at"]),
            rday(r["created_at"]),
          ]),
        };
      return groupCount(rows, [tt("w28.63"), tt("w28.1353")], (r) => [
        lbl(CIRC, r["status"]),
        yes(r["requires_ack"]),
      ]);
    },
  },

  admin_tasks: {
    get group() {
      return tt("w28.1355");
    },
    get label() {
      return tt("w28.1356");
    },
    get summary() {
      return tt("w28.1357");
    },
    get note() {
      return tt("w28.1358");
    },
    run: async (p, detail) => {
      const rows = (
        await allRpc((l, o) =>
          db.rpc("adm_task_list", {
            _school: p.school,
            _scope: "all",
            _q: null,
            _status: null,
            _priority: null,
            _assignee: null,
            _dept: null,
            _from: null,
            _to: null,
            _limit: l,
            _offset: o,
          }),
        )
      ).filter((r) => inPeriod(r["due_date"] ?? r["created_at"], p));
      if (detail)
        return {
          headers: [
            tt("w28.1359"),
            tt("w28.1360"),
            tt("w28.1361"),
            tt("w28.63"),
            tt("w28.1362"),
            tt("w28.1363"),
            tt("w28.1364"),
          ],
          rows: rows.map((r) => [
            r["title"],
            r["assignee_name"],
            r["assigner_name"],
            lbl(TASK_STATUS, r["status"]),
            lbl(ADM_PRIORITY, r["priority"]),
            r["due_date"] ?? "",
            `${r["progress"] ?? 0}%`,
          ]),
        };
      return groupCount(rows, [tt("w28.63"), tt("w28.1362")], (r) => [
        lbl(TASK_STATUS, r["status"]),
        lbl(ADM_PRIORITY, r["priority"]),
      ]);
    },
  },
  admin_requests: {
    get group() {
      return tt("w28.1355");
    },
    get label() {
      return tt("w28.1365");
    },
    get summary() {
      return tt("w28.1366");
    },
    get note() {
      return tt("w28.1367");
    },
    run: async (p, detail) => {
      const rows = (
        await allRpc((l, o) =>
          db.rpc("adm_request_list", {
            _school: p.school,
            _scope: "all",
            _q: null,
            _status: null,
            _form: null,
            _limit: l,
            _offset: o,
          }),
        )
      ).filter((r) => inPeriod(r["submitted_at"], p));
      if (detail)
        return {
          headers: [tt("w28.1368"), tt("w28.1369"), tt("w28.1370"), tt("w28.63"), tt("w28.391")],
          rows: rows.map((r) => [
            r["form_name"],
            r["submitted_by"],
            r["handler"],
            lbl(REQ_STATUS, r["status"]),
            rday(r["submitted_at"]),
          ]),
        };
      return groupCount(rows, [tt("w28.1368"), tt("w28.63")], (r) => [
        r["form_name"] ?? "",
        lbl(REQ_STATUS, r["status"]),
      ]);
    },
  },

  maint_school: {
    get group() {
      return tt("w28.1371");
    },
    get label() {
      return tt("w28.1372");
    },
    get summary() {
      return tt("w28.1357");
    },
    get note() {
      return tt("w28.1373");
    },
    run: (p, detail) => maint("school", p, detail),
  },
  maint_bus: {
    get group() {
      return tt("w28.1371");
    },
    get label() {
      return tt("w28.1374");
    },
    get summary() {
      return tt("w28.1357");
    },
    get note() {
      return tt("w28.1373");
    },
    run: (p, detail) => maint("bus", p, detail),
  },
  procurement: {
    get group() {
      return tt("w28.1371");
    },
    get label() {
      return tt("w28.1375");
    },
    get summary() {
      return tt("w28.1275");
    },
    get note() {
      return tt("w28.1376");
    },
    run: async (p, detail) => {
      const rows = (
        await allRpc((l, o) =>
          db.rpc("pc_request_list", {
            _org: p.org,
            _kind: null,
            _status: null,
            _q: null,
            _custody: null,
            _from: p.from,
            _to: p.to,
            _limit: l,
            _offset: o,
          }),
        )
      ).filter((r) => inPeriod(r["created_at"], p));
      if (detail)
        return {
          headers: [
            tt("w28.1377"),
            tt("w28.70"),
            tt("w28.1378"),
            tt("w28.1379"),
            tt("w28.1380"),
            tt("w28.63"),
            tt("w28.21"),
          ],
          rows: rows.map((r) => [
            r["ref"],
            lbl(R_KIND, r["kind"]),
            r["creator"],
            r["purpose"],
            n(r["amount"]),
            lbl(R_STATUS, r["status"]),
            rday(r["created_at"]),
          ]),
        };
      return groupCount(rows, [tt("w28.70"), tt("w28.63")], (r) => [
        lbl(R_KIND, r["kind"]),
        lbl(R_STATUS, r["status"]),
      ]);
    },
  },
  support: {
    get group() {
      return tt("w28.1371");
    },
    get label() {
      return tt("w28.1381");
    },
    get summary() {
      return tt("w28.1357");
    },
    get note() {
      return tt("w28.1382");
    },
    run: async (p, detail) => {
      const call = (box: string) =>
        allRpc((l, o) =>
          db.rpc("support_list", {
            _box: box,
            _school: p.school,
            _q: null,
            _status: null,
            _priority: null,
            _category: null,
            _from: p.from,
            _to: p.to,
            _limit: l,
            _offset: o,
            _assignee: null,
            _dept: null,
          } as never),
        );
      let rows: Row[];
      try {
        rows = await call("manage");
      } catch {
        rows = await call("mine");
      }
      rows = rows.filter((r) => inPeriod(r["created_at"], p));
      if (detail)
        return {
          headers: [
            tt("w28.971"),
            tt("w28.9"),
            tt("w28.63"),
            tt("w28.1362"),
            tt("w28.958"),
            tt("w28.1369"),
            tt("w28.364"),
            tt("w28.1383"),
            tt("w28.1384"),
          ],
          rows: rows.map((r) => [
            r["ref"],
            r["title"],
            lbl(SP_STATUS, r["status"]),
            lbl(SP_PRIO, r["priority"]),
            r["category"],
            r["requester_name"],
            r["assignee_name"],
            rday(r["created_at"]),
            r["overdue"] ? tt("w28.344") : "",
          ]),
        };
      return groupCount(rows, [tt("w28.63"), tt("w28.1362")], (r) => [
        lbl(SP_STATUS, r["status"]),
        lbl(SP_PRIO, r["priority"]),
      ]);
    },
  },
};

async function maint(kind: "school" | "bus", p: Parameters<Def["run"]>[0], detail: boolean) {
  const rows = (
    await allRpc((l, o) =>
      db.rpc("mt_list", {
        _org: p.org,
        _f: {
          kind,
          school: p.school,
          from: p.from ?? "",
          to: p.to ?? "",
          limit: l,
          offset: o,
        },
      }),
    )
  ).filter((r) => inPeriod(r["created_at"], p));
  if (detail)
    return {
      headers: [
        tt("w28.1377"),
        tt("w28.9"),
        tt("w28.958"),
        tt("w28.79"),
        tt("w28.1362"),
        tt("w28.63"),
        tt("w28.1385"),
        tt("w28.1369"),
        tt("w28.21"),
      ],
      rows: rows.map((r) => [
        r["ref"],
        r["title"],
        r["category"],
        r["place"],
        lbl(MT_PRIORITY, r["priority"]),
        lbl(MT_STATUS, r["status"]),
        r["assignee"] ?? "—",
        r["requester"],
        rday(r["created_at"]),
      ]),
    };
  return groupCount(rows, [tt("w28.63"), tt("w28.1362")], (r) => [
    lbl(MT_STATUS, r["status"]),
    lbl(MT_PRIORITY, r["priority"]),
  ]);
}
