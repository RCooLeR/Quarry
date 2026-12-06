import { SEARCH_PLAIN_INPUT_MAX_BYTES, SEARCH_REGEX_INPUT_MAX_BYTES } from "../../lib/limits/textInputLimits";

interface Props {
  query: string;
  regex: boolean;
  caseSensitive: boolean;
  wholeWord: boolean;
  searching: boolean;
  busy: boolean;
  activeSearchRequestId: string | null;
  searchInfo: string;
  onQueryChange: (value: string) => void;
  onFind: (direction: "next" | "prev") => void;
  onToggleCaseSensitive: () => void;
  onToggleWholeWord: () => void;
  onToggleRegex: () => void;
  onSearchAll: () => void;
  onCancelSearch: (requestId: string) => void;
  onHarvest: () => void;
  onClose: () => void;
}

export default function FindBar({
  query,
  regex,
  caseSensitive,
  wholeWord,
  searching,
  busy,
  activeSearchRequestId,
  searchInfo,
  onQueryChange,
  onFind,
  onToggleCaseSensitive,
  onToggleWholeWord,
  onToggleRegex,
  onSearchAll,
  onCancelSearch,
  onHarvest,
  onClose,
}: Props) {
  return (
    <div className="q-find" role="search" aria-label="Find in current file">
      <input
        className="q-find-input"
        autoFocus
        placeholder="Find…"
        aria-label="Find text"
        value={query}
        maxLength={regex ? SEARCH_REGEX_INPUT_MAX_BYTES : SEARCH_PLAIN_INPUT_MAX_BYTES}
        spellCheck={false}
        onChange={(e) => onQueryChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") { e.preventDefault(); onFind(e.shiftKey ? "prev" : "next"); }
          else if (e.key === "Escape") onClose();
        }}
      />
      <button type="button" className={"q-toggle" + (caseSensitive ? " on" : "")} aria-label="Match case" aria-pressed={caseSensitive} title="Match case (case-insensitive plain search supports ASCII terms only)" onClick={onToggleCaseSensitive}>Aa</button>
      <button type="button" className={"q-toggle" + (wholeWord ? " on" : "")} aria-label="Match whole words" aria-pressed={wholeWord} title="Whole word (UTF-8 plain text only)" onClick={onToggleWholeWord}>W</button>
      <button type="button" className={"q-toggle" + (regex ? " on" : "")} aria-label="Use regular expression" aria-pressed={regex} title="Regular expression" onClick={onToggleRegex}>.*</button>
      <button type="button" className="q-icon" aria-label="Find previous match" title="Previous (Shift+Enter)" disabled={searching} onClick={() => onFind("prev")}>↑</button>
      <button type="button" className="q-icon" aria-label="Find next match" title="Next (Enter)" disabled={searching} onClick={() => onFind("next")}>↓</button>
      <button type="button" className="q-icon" aria-label="List up to 1,000 matches" title="List up to 1,000 matches" disabled={searching} onClick={onSearchAll}>≡</button>
      {activeSearchRequestId && (
        <button type="button" className="q-icon" aria-label="Cancel active search" title="Cancel search" onClick={() => onCancelSearch(activeSearchRequestId)}>Stop</button>
      )}
      <button type="button" className="q-icon" aria-label="Extract all regular-expression matches to a new file" title={regex ? "Extract all regex matches → file" : "Turn on regular-expression search to extract matches"} disabled={busy || searching || !regex || !query.trim()} onClick={onHarvest}>⤓</button>
      <span className="q-find-info" role="status" aria-live="polite">{searchInfo}</span>
      <button type="button" className="q-icon" aria-label="Close find" title="Close (Esc)" onClick={onClose}>×</button>
    </div>
  );
}
