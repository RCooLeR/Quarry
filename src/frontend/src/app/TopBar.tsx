import { primaryShortcut } from "../lib/a11y/accessibilityNavigation";
import MenuBar from "./MenuBar";
import type { MenuDef } from "./MenuBar";

interface Props {
  menus: MenuDef[];
  hasFiles: boolean;
  activeTabEditable: boolean;
  editMode: boolean;
  activeSourceSyncPending: boolean;
  hasEdits: boolean;
  diffOpen: boolean;
  editCount: number;
  busy: boolean;
  onFind: () => void;
  onToggleEdit: () => void;
  onToggleDiff: () => void;
  onSaveCopy: () => void;
  onOpenFile: () => void;
}

export default function TopBar({
  menus,
  hasFiles,
  activeTabEditable,
  editMode,
  activeSourceSyncPending,
  hasEdits,
  diffOpen,
  editCount,
  busy,
  onFind,
  onToggleEdit,
  onToggleDiff,
  onSaveCopy,
  onOpenFile,
}: Props) {
  return (
    <header className="q-top">
      <div className="q-brand">
        <img className="q-brand-mark" src="/logos/symbol.png" alt="Quarry" />
        <span className="q-brand-name">Quarry</span>
      </div>
      <MenuBar menus={menus} />
      <div className="q-spacer" />
      {hasFiles && (
        <>
          <button className="q-btn" title={`Find (${primaryShortcut("F")})`} onClick={onFind}>Find</button>
          {activeTabEditable && (
            <button
              className={"q-btn" + (editMode ? " q-btn-on" : "")}
              aria-label="Edit mode"
              aria-pressed={editMode}
              title="Toggle editing"
              disabled={activeSourceSyncPending}
              onClick={onToggleEdit}
            >
              {editMode ? "Editing" : "Edit"}
            </button>
          )}
          {hasEdits && (
            <>
              <button
                className={"q-btn" + (diffOpen ? " q-btn-on" : "")}
                aria-label="Staged-edit diff panel"
                aria-pressed={diffOpen}
                onClick={onToggleDiff}
              >
                Diff ({editCount})
              </button>
              <button className="q-btn q-btn-primary" disabled={busy} title="Stream a full edited copy to a new file" onClick={onSaveCopy}>
                Save copy…
              </button>
            </>
          )}
        </>
      )}
      <button className="q-btn q-btn-primary" onClick={onOpenFile} disabled={busy}>
        {busy ? "Working…" : "Open file"}
      </button>
    </header>
  );
}
