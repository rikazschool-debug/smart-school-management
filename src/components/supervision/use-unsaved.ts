import { useEffect, useRef } from "react";
import { useBlocker } from "@tanstack/react-router";
import { ask } from "@/components/confirm";
import { tr } from "@/i18n";

/** One guard for route exits and local view changes; never persist sensitive drafts. */
export function useUnsaved(dirty: boolean) {
  const bypass = useRef(false);
  useEffect(() => {
    if (dirty) bypass.current = false;
  }, [dirty]);
  useBlocker({
    shouldBlockFn: async () =>
      dirty &&
      !bypass.current &&
      !(await ask(tr("ws19.use_unsaved.1"), {
        destructive: true,
        ok: tr("ws19.use_unsaved.2"),
      })),
    enableBeforeUnload: () => dirty && !bypass.current,
  });
  return {
    saved: () => {
      bypass.current = true;
    },
    changed: () => {
      bypass.current = false;
    },
    leave: async (next: () => void) => {
      if (
        dirty &&
        !bypass.current &&
        !(await ask(tr("ws19.use_unsaved.1"), {
          destructive: true,
          ok: tr("ws19.use_unsaved.2"),
        }))
      )
        return;
      bypass.current = true;
      next();
    },
  };
}
