import { useLayoutEffect, useRef } from "react";

/** Modal placeholder while the lazy Help chunk loads; owns focus and shortcuts meanwhile. */
export function LoadingHelpDialog({ onClose, returnFocusTo }: {
  onClose: () => void;
  returnFocusTo?: HTMLElement | null;
}) {
  const dialogRef = useRef<HTMLElement>(null);
  const onCloseRef = useRef(onClose);
  const restoreFocusRef = useRef(returnFocusTo ?? null);
  onCloseRef.current = onClose;

  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    dialog?.focus({ preventScroll: true });

    const onKey = (event: KeyboardEvent) => {
      // This listener runs in capture phase so the workbench's global
      // shortcuts cannot open a second modal while the lazy Help chunk waits.
      event.stopImmediatePropagation();
      if (event.key === "Escape") {
        event.preventDefault();
        onCloseRef.current();
      } else if (event.key === "Tab") {
        event.preventDefault();
        dialog?.focus({ preventScroll: true });
      } else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "p") {
        event.preventDefault();
      } else if (event.key === "F1") {
        event.preventDefault();
      }
    };
    const onFocus = (event: FocusEvent) => {
      if (event.target instanceof Node && !dialog?.contains(event.target)) {
        dialog?.focus({ preventScroll: true });
      }
    };
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("focusin", onFocus, true);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("focusin", onFocus, true);
      const previous = restoreFocusRef.current;
      const restore = () => {
        const active = document.activeElement;
        if (
          previous?.isConnected
          && (active === document.body || (active instanceof Node && dialog?.contains(active)))
        ) {
          previous.focus({ preventScroll: true });
        }
      };
      restore();
      queueMicrotask(restore);
    };
  }, []);

  return (
    <div className="q-cmd-backdrop" role="presentation">
      <section
        ref={dialogRef}
        className="q-close-dialog q-close-progress"
        role="dialog"
        aria-modal="true"
        aria-label="Loading help"
        tabIndex={-1}
        onKeyDown={(event) => event.stopPropagation()}
      >
        <p role="status">Loading help…</p>
      </section>
    </div>
  );
}
