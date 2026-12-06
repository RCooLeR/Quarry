import { hasSourcePathInput, SOURCE_PATH_INPUT_MAX_CODE_UNITS } from "../lib/limits/sourcePathInput";

interface Props {
  path: string;
  pathInputInfo: string;
  busy: boolean;
  onOpenDialog: () => void;
  /** Receives the raw input value; the owner enforces the path bound. */
  onPathInput: (value: string) => void;
  onOpenPath: () => void;
}

export default function EmptyWorkspace({ path, pathInputInfo, busy, onOpenDialog, onPathInput, onOpenPath }: Props) {
  return (
    <div className="q-empty">
      <img className="q-empty-logo" src="/logos/symbol.png" alt="" />
      <h1 className="q-empty-title">Quarry</h1>
      <p className="q-empty-tag">Open and edit very large files — SQL dumps, CSVs, logs.</p>
      <button className="q-btn q-btn-primary q-empty-open" onClick={onOpenDialog} disabled={busy}>
        Open file…
      </button>
      <div className="q-empty-path">
        <input
          className="q-path"
          placeholder="…or paste a path, e.g. E:\dumps\big.sql"
          value={path}
          maxLength={SOURCE_PATH_INPUT_MAX_CODE_UNITS}
          aria-describedby={pathInputInfo ? "q-path-input-info" : undefined}
          spellCheck={false}
          onChange={(e) => onPathInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") onOpenPath();
          }}
        />
        <button className="q-btn" onClick={onOpenPath} disabled={busy || !hasSourcePathInput(path)}>
          Open
        </button>
      </div>
      {pathInputInfo && <p id="q-path-input-info" className="q-empty-hint" role="status">{pathInputInfo}</p>}
      <p className="q-empty-hint">The editor streams bounded windows as you scroll.</p>
    </div>
  );
}
