import type { RefObject } from "react";
import type { CloseScope } from "./closeSafety";

interface Props {
  scope: CloseScope;
  dialogRef: RefObject<HTMLElement | null>;
}

/** Blocking progress dialog while pending editor and staging state is verified. */
export default function CloseReviewDialog({ scope, dialogRef }: Props) {
  return (
    <div className="q-close-backdrop" role="presentation">
      <section
        ref={dialogRef}
        className="q-close-dialog q-close-progress"
        role="dialog"
        aria-modal="true"
        aria-labelledby="q-close-review-title"
        aria-describedby="q-close-review-description"
        aria-live="polite"
        tabIndex={-1}
      >
        <h2 id="q-close-review-title">{scope === "application" ? "Checking open files before exit" : "Checking tab before close"}</h2>
        <p id="q-close-review-description">Quarry is verifying pending editor and staging state. The close remains blocked until this check completes.</p>
      </section>
    </div>
  );
}
