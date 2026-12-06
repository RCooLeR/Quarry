import type { ReactNode } from "react";
import { snippet } from "../../lib/format/displayText";

export interface StagedEdit {
  start: number;
  line: number;
  old: string;
  new: string;
}

interface Props {
  mode: "list" | "side";
  stagedEdits: StagedEdit[];
  onModeChange: (mode: "list" | "side") => void;
  onClose: () => void;
  /** The lazy side-by-side view, rendered only in "side" mode. */
  renderSideView: () => ReactNode;
}

export default function StagedEditsPanel({ mode, stagedEdits, onModeChange, onClose, renderSideView }: Props) {
  return (
    <div className={"q-diff" + (mode === "side" ? " q-diff-wide" : "")}>
      <div className="q-diff-head">
        <span>Staged edits ({stagedEdits.length})</span>
        <span className="q-spacer" />
        <button type="button" className={"q-toggle" + (mode === "list" ? " on" : "")} aria-label="Show staged edits as a list" aria-pressed={mode === "list"} onClick={() => onModeChange("list")}>List</button>
        <button type="button" className={"q-toggle" + (mode === "side" ? " on" : "")} aria-label="Show staged edits side by side" aria-pressed={mode === "side"} onClick={() => onModeChange("side")}>Side</button>
        <button type="button" className="q-icon" aria-label="Close staged-edit diff" onClick={onClose}>×</button>
      </div>
      {mode === "side" ? (
        renderSideView()
      ) : (
        <div className="q-diff-body">
          {stagedEdits.length === 0 ? (
            <div className="q-diff-empty">No staged edits yet. Turn on Edit and change the text.</div>
          ) : (
            stagedEdits.map((e, i) => (
              <div className="q-diff-item" key={i}>
                <div className="q-diff-loc">line ~{e.line} · 0x{e.start.toString(16)}</div>
                <div className="q-diff-old">- {snippet(e.old)}</div>
                <div className="q-diff-new">+ {snippet(e.new)}</div>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}
