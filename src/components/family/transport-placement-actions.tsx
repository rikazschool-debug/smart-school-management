import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Pencil, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ErrorState, LoadingState } from "@/components/states";
import { TransportDialog, type Fin } from "@/components/student-finance/student-finance";
import { type Row } from "@/components/crud-page";
import { arabicError } from "@/lib/session";
import { CR_KEY, crRpc } from "@/lib/continuation";
import { SF_KEY } from "@/lib/student-finance/labels";
import { ask } from "@/components/confirm";

export function TransportPlacementActions({ row }: { row: Row }) {
  const [mode, setMode] = useState<"edit" | "remove" | null>(null);
  return (
    <div className="flex gap-1">
      <Button
        size="icon"
        variant="ghost"
        title="تعديل التسكين"
        aria-label={`تعديل تسكين ${row["student"]}`}
        onClick={() => setMode("edit")}
      >
        <Pencil className="size-4" />
      </Button>
      <Button
        size="icon"
        variant="ghost"
        title="حذف التسكين"
        aria-label={`حذف تسكين ${row["student"]}`}
        onClick={() => setMode("remove")}
      >
        <Trash2 className="size-4" />
      </Button>
      {mode && <PlacementAction row={row} mode={mode} onClose={() => setMode(null)} />}
    </div>
  );
}

function PlacementAction({
  row,
  mode,
  onClose,
}: {
  row: Row;
  mode: "edit" | "remove";
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const studentId = String(row["student_id"]);
  const q = useQuery({
    queryKey: [...SF_KEY, "placement-action", studentId, row["id"]],
    queryFn: () => crRpc<Fin>("sf_get", { _student: studentId, _year: null }),
    retry: false,
  });
  // Resolve the exact allocation, not a similarly named academic year in another school.
  const allocation = q.data?.transport.find((t) => t["id"] === row["id"] && t["active"]);
  const yearId = String(allocation?.["year_id"] ?? "");
  const term = allocation?.["term"] === 1 ? 1 : allocation?.["term"] === 2 ? 2 : null;
  const allowed = !!q.data?.caps["transport"] && !!allocation && !!yearId && !!term;
  const done = () => {
    void qc.invalidateQueries({ queryKey: CR_KEY });
    void qc.invalidateQueries({ queryKey: SF_KEY });
    onClose();
  };
  const remove = async () => {
    if (!allowed || !term) return;
    setBusy(true);
    try {
      if (
        !(await ask(
          `إلغاء اشتراك ${row["student"]} في الباص «${row["bus"]}» للفصل ${term === 1 ? "الأول" : "الثاني"}؟`,
          { destructive: true, ok: "حذف التسكين" },
        ))
      )
        return;
      await crRpc("sf_transport_save", {
        _student: studentId,
        _year: yearId,
        _term: term,
        _p: {
          active: false,
          bus_id: null,
          transport_type: null,
          starts: allocation?.["starts"],
        },
      });
      toast.success("تم حذف التسكين وإلغاء الاشتراك لهذا الفصل");
      done();
    } catch (error) {
      toast.error(arabicError(error));
    } finally {
      setBusy(false);
    }
  };
  if (mode === "edit" && allowed && q.data && term)
    return (
      <TransportDialog
        f={q.data}
        studentId={studentId}
        yearId={yearId}
        initialTerm={term}
        onClose={onClose}
        onDone={done}
      />
    );
  return (
    <Dialog open onOpenChange={(open) => !open && !busy && onClose()}>
      <DialogContent dir="rtl">
        <DialogHeader>
          <DialogTitle>
            {mode === "remove" ? "حذف التسكين" : "تعديل التسكين"} — {row["student"]}
          </DialogTitle>
        </DialogHeader>
        {q.isLoading && <LoadingState />}
        {q.error && <ErrorState message={arabicError(q.error)} />}
        {q.data && !allowed && (
          <p className="text-sm text-destructive">
            ليس لديك صلاحية تعديل هذا التسكين، أو لم يعد الاشتراك نشطًا.
          </p>
        )}
        {mode === "remove" && allowed && (
          <>
            <p className="text-sm">
              حذف تسكين الفصل {term === 1 ? "الأول" : "الثاني"} من الباص «{row["bus"]}»؟ يُلغى
              اشتراك هذا الفصل فقط مع الاحتفاظ بسجله المالي؛ الاشتراك المرتبط محاسبيًا يحتاج تسوية
              معتمدة.
            </p>
            <Button variant="destructive" disabled={busy} onClick={() => void remove()}>
              <Trash2 className="size-4" />
              تأكيد حذف التسكين
            </Button>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
