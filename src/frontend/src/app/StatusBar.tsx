import type { FileMetaData, StagingStateData, WindowStatus } from "../features/editor";
import { fmtBytes } from "../lib/format/displayText";

interface Props {
  status: WindowStatus | null;
  meta: FileMetaData | null;
  following: boolean;
  editMode: boolean;
  dirty: boolean;
  hasEdits: boolean;
  editCount: number;
  staging: StagingStateData | null;
}

export default function StatusBar({ status, meta, following, editMode, dirty, hasEdits, editCount, staging }: Props) {
  return (
    <footer className="q-status">
      {status && meta ? (
        <>
          <span className="q-file" title={meta.path}>{meta.path}</span>
          <span className="q-sep" />
          <span>{fmtBytes(meta.size)}</span>
          <span>{meta.encoding || "?"}</span>
          <span>{meta.detected || "plain"}</span>
          <span className="q-spacer" />
          {following && <span className="q-edit-flag" title="Following file tail">● live</span>}
          {editMode && <span className="q-edit-flag">{dirty ? "● editing" : "editing"}</span>}
          {hasEdits && (
            <span className="q-edit-flag">
              {editCount} staged · save copy{staging && staging.netDelta !== 0 ? " · len±" + staging.netDelta : ""}
            </span>
          )}
          <span>0x{status.startByte.toString(16)}–0x{status.endByte.toString(16)}</span>
          <span>lines {status.firstLine}–{status.lastLine}{status.approx ? " ~" : ""}</span>
          {status.atBof && <span className="q-edge">BOF</span>}
          {status.atEof && <span className="q-edge">EOF</span>}
        </>
      ) : (
        <span className="q-muted">Ready</span>
      )}
    </footer>
  );
}
