import type { StoredBookmark } from "../../app/workspacePrivacy";
import { navigateActionList } from "../../lib/a11y/accessibilityNavigation";

interface Props {
  bookmarks: StoredBookmark[];
  onAdd: () => void;
  onClose: () => void;
  onSeek: (offset: number) => void;
  onRemove: (offset: number) => void;
}

export default function BookmarksPanel({ bookmarks, onAdd, onClose, onSeek, onRemove }: Props) {
  return (
    <section className="q-results q-bookmarks" role="region" aria-labelledby="q-bookmarks-title">
      <div className="q-results-head">
        <span id="q-bookmarks-title">Bookmarks · {bookmarks.length}</span>
        <span className="q-spacer" />
        <button type="button" className="q-icon" aria-label="Add bookmark at current position" title="Add current position" onClick={onAdd}>＋</button>
        <button type="button" className="q-icon" aria-label="Close bookmarks" title="Close bookmarks" onClick={onClose}>×</button>
      </div>
      <div className="q-results-body" role="list" aria-label="Bookmarks in current file" data-action-list>
        {bookmarks.length === 0 && (
          <div className="q-results-empty" role="listitem">No bookmarks. Use ＋ or “Add bookmark here”.</div>
        )}
        {bookmarks.map((b, i) => (
          <div key={`${b.offset}:${i}`} className="q-result" role="listitem" title={`0x${b.offset.toString(16)}`}>
            <button
              type="button"
              className="q-result-text q-bookmark-seek"
              data-list-action="true"
              aria-label={`Go to bookmark ${b.label}, byte ${b.offset}`}
              onKeyDown={navigateActionList}
              onClick={() => onSeek(b.offset)}
            >
              {b.label} · 0x{b.offset.toString(16)}
            </button>
            <button type="button" className="q-icon" aria-label={`Remove bookmark ${b.label}`} title="Remove bookmark" onClick={() => onRemove(b.offset)}>×</button>
          </div>
        ))}
      </div>
    </section>
  );
}
