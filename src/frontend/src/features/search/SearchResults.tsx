import { navigateActionList } from "../../lib/a11y/accessibilityNavigation";
import { snippet } from "../../lib/format/displayText";

export interface SearchMatch {
  offset: number;
  length: number;
  line: number;
  preview: string;
}

interface Props {
  results: SearchMatch[];
  resultsInfo: string;
  onShowMatch: (match: SearchMatch) => void;
  onClose: () => void;
}

export default function SearchResults({ results, resultsInfo, onShowMatch, onClose }: Props) {
  return (
    <section className="q-results" role="region" aria-labelledby="q-search-results-title">
      <div className="q-results-head">
        <span id="q-search-results-title">{resultsInfo || "Search results"}</span>
        <span className="q-spacer" />
        <button type="button" className="q-icon" aria-label="Close search results" title="Close search results" onClick={onClose}>×</button>
      </div>
      <div className="q-results-body" role="list" aria-label="Search matches" data-action-list>
        {results.length === 0 && <div className="q-results-empty" role="listitem">{resultsInfo || "No matches"}</div>}
        {results.map((r, i) => (
          <div key={`${r.offset}:${i}`} role="listitem">
            <button
              type="button"
              className="q-result q-result-button"
              data-list-action="true"
              aria-label={`Go to match on line ${r.line}, byte ${r.offset}: ${snippet(r.preview)}`}
              title={`Byte offset 0x${r.offset.toString(16)}`}
              onKeyDown={navigateActionList}
              onClick={() => onShowMatch(r)}
            >
              <span className="q-result-line">{r.line}</span>
              <span className="q-result-text">{r.preview}</span>
            </button>
          </div>
        ))}
      </div>
    </section>
  );
}
