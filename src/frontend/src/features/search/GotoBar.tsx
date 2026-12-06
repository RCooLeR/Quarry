import { GOTO_POSITION_INPUT_MAX_CODE_UNITS } from "./searchInput";

interface Props {
  value: string;
  info: string;
  /** Receives the raw input value; the owner enforces the input bound. */
  onValueInput: (value: string) => void;
  onGo: () => void;
  onClose: () => void;
}

export default function GotoBar({ value, info, onValueInput, onGo, onClose }: Props) {
  return (
    <div className="q-find q-goto" role="region" aria-label="Go to file position">
      <input
        className="q-find-input"
        autoFocus
        placeholder="Go to line, 0xHEX byte offset, or NN%"
        aria-label="Line, byte offset, or percentage"
        value={value}
        maxLength={GOTO_POSITION_INPUT_MAX_CODE_UNITS}
        spellCheck={false}
        onChange={(e) => onValueInput(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") { e.preventDefault(); onGo(); }
          else if (e.key === "Escape") { onClose(); }
        }}
      />
      <button type="button" className="q-icon" aria-label="Go to position" onClick={onGo}>Go</button>
      <span className="q-find-info" role="status" aria-live="polite">{info}</span>
      <button type="button" className="q-icon" aria-label="Close go to" onClick={onClose}>×</button>
    </div>
  );
}
