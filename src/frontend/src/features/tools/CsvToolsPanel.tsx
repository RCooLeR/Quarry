import type { Dispatch, SetStateAction } from "react";
import type {
  CsvRedactColumn,
  CsvSqlColumnConfig,
} from "../../../bindings/github.com/quarry/quarry-wails3/models.js";
import type {
  NormalizedCsvColumn,
  NormalizedCsvInspectResult,
  NormalizedCsvPreviewResult,
  NormalizedCsvProfileResult,
} from "../../api/bridgePayloads";
import type { CsvDialect } from "../../lib/csv/csvDialect";
import {
  boundedToolsInput,
  TOOLS_CSV_COLUMN_DOM_LIMIT,
  TOOLS_CSV_IDENTIFIER_INPUT_LIMIT,
  TOOLS_CSV_NULL_TOKEN_LIMIT,
  TOOLS_CSV_VALUE_INPUT_LIMIT,
  TOOLS_CSV_WARNING_DOM_LIMIT,
} from "./toolsModel";

type Setter<T> = Dispatch<SetStateAction<T>>;

/** View state and actions owned by Tools; this panel only renders them. */
export interface CsvToolsPanelProps {
  delim: string;
  delims: { value: string; label: string }[];
  onDelimChange: (delimiter: string) => Promise<void>;
  activeInspect: NormalizedCsvInspectResult | null;
  dialectOrigin: CsvDialect["origin"];
  hasHeader: boolean;
  onHeaderChange: (hasHeader: boolean) => Promise<void>;
  currentCsvRefreshPending: boolean;
  csvWarnings: string[];
  renderedCsvWarnings: string[];
  csvWarningsOmitted: number;
  tableName: string;
  setTableName: Setter<string>;
  selectedCount: number;
  activeCols: CsvSqlColumnConfig[];
  renderedCols: CsvSqlColumnConfig[];
  setCol: (index: number, patch: Partial<CsvSqlColumnConfig>) => void;
  includeCreate: boolean;
  setIncludeCreate: Setter<boolean>;
  typeOptions: (type: string) => string[];
  schemaColumnsOmitted: number;
  insertMode: string;
  setInsertMode: Setter<string>;
  batchSize: number;
  setBatchSize: Setter<number>;
  nullValue: string;
  setNullValue: Setter<string>;
  parsedNullValues: { values: string[]; overflow: boolean };
  onInvalid: string;
  setOnInvalid: Setter<string>;
  csvSqlTransformDisabled: boolean;
  doSqlPreview: () => Promise<void>;
  doConvert: () => Promise<void>;
  sqlPreviewText: string;
  activePreview: NormalizedCsvPreviewResult | null;
  previewColumnsOmitted: number;
  dropCol: number;
  setDropCol: Setter<number>;
  renderedSchema: NormalizedCsvColumn[];
  csvTransformDisabled: boolean;
  activeSchema: NormalizedCsvColumn[];
  doDrop: () => Promise<void>;
  addVal: string;
  setAddVal: Setter<string>;
  doAdd: () => Promise<void>;
  redactModes: Record<number, string>;
  setRedactModes: Setter<Record<number, string>>;
  redactFixed: string;
  setRedactFixed: Setter<string>;
  redactCols: CsvRedactColumn[];
  doRedact: () => Promise<void>;
  filterCol: number;
  setFilterCol: Setter<number>;
  filterOp: string;
  setFilterOp: Setter<string>;
  needsValue: boolean;
  filterVal: string;
  setFilterVal: Setter<string>;
  filterNeg: boolean;
  setFilterNeg: Setter<boolean>;
  doFilter: () => Promise<void>;
  dedupeKey: number;
  setDedupeKey: Setter<number>;
  doDedupe: () => Promise<void>;
  sampleEvery: number;
  setSampleEvery: Setter<number>;
  doSampleCsv: () => Promise<void>;
  jsonlNumbers: boolean;
  setJsonlNumbers: Setter<boolean>;
  doExportJsonl: () => Promise<void>;
  doCopyMarkdown: () => Promise<void>;
  doProfile: () => Promise<void>;
  activeProfile: NormalizedCsvProfileResult | null;
  profileColumnsOmitted: number;
}

export default function CsvToolsPanel(props: CsvToolsPanelProps) {
  const {
    delim, delims, onDelimChange, activeInspect, dialectOrigin, hasHeader, onHeaderChange,
    currentCsvRefreshPending, csvWarnings, renderedCsvWarnings, csvWarningsOmitted, tableName,
    setTableName, selectedCount, activeCols, renderedCols, setCol, includeCreate, setIncludeCreate,
    typeOptions, schemaColumnsOmitted, insertMode, setInsertMode, batchSize, setBatchSize,
    nullValue, setNullValue, parsedNullValues, onInvalid, setOnInvalid, csvSqlTransformDisabled,
    doSqlPreview, doConvert, sqlPreviewText, activePreview, previewColumnsOmitted, dropCol,
    setDropCol, renderedSchema, csvTransformDisabled, activeSchema, doDrop, addVal, setAddVal,
    doAdd, redactModes, setRedactModes, redactFixed, setRedactFixed, redactCols, doRedact,
    filterCol, setFilterCol, filterOp, setFilterOp, needsValue, filterVal, setFilterVal,
    filterNeg, setFilterNeg, doFilter, dedupeKey, setDedupeKey, doDedupe, sampleEvery,
    setSampleEvery, doSampleCsv, jsonlNumbers, setJsonlNumbers, doExportJsonl, doCopyMarkdown,
    doProfile, activeProfile, profileColumnsOmitted,
  } = props;
  return (
    <>
      <label className="q-tlabel" htmlFor="q-csv-separator">Separator</label>
      <div className="q-trow">
        <select id="q-csv-separator" className="q-select" value={delim} onChange={(e) => void onDelimChange(e.target.value)}>
          {delims.map((x) => (<option key={x.value} value={x.value}>{x.label}</option>))}
        </select>
        {activeInspect && (
          <span className="q-thint">
            {dialectOrigin === "override" ? "explicit override" : "auto-detected"}; detector ranked {activeInspect.delimiterName} ({activeInspect.confidence}), {activeInspect.columns} cols
          </span>
        )}
      </div>
      <label className="q-check">
        <input type="checkbox" checked={hasHeader} onChange={(e) => void onHeaderChange(e.target.checked)} /> First row is a header
      </label>
      {currentCsvRefreshPending && <div className="q-thint" role="status" aria-live="polite">Refreshing schema and preview…</div>}
      {activeInspect && activeInspect.candidates.length > 0 && (
        <div className="q-thint" aria-label="Ranked separator candidates">
          Ranked candidates: {activeInspect.candidates.map((candidate) => (
            `${candidate.name || JSON.stringify(candidate.delimiter)} (${candidate.columns} cols, ${candidate.score.toFixed(2)})`
          )).join("; ")}
        </div>
      )}
      {csvWarnings.length > 0 && (
        <div className="q-csv-warnings" role="status" aria-live="polite">
          <strong>Bounded-sample warnings</strong>
          <ul>{renderedCsvWarnings.map((warning) => <li key={warning}>{warning}</li>)}</ul>
          {csvWarningsOmitted > 0 && (
            <div className="q-thint">
              Showing the first {TOOLS_CSV_WARNING_DOM_LIMIT} warnings; {csvWarningsOmitted} additional warnings are omitted from this bounded view.
            </div>
          )}
        </div>
      )}

      <div className="q-tsection">CSV → SQL</div>
      <label className="q-tlabel" htmlFor="q-csv-table-name">Table name</label>
      <input id="q-csv-table-name" className="q-select" placeholder="table name" maxLength={TOOLS_CSV_IDENTIFIER_INPUT_LIMIT} value={tableName} onChange={(e) => setTableName(boundedToolsInput(e.target.value, TOOLS_CSV_IDENTIFIER_INPUT_LIMIT))} />

      <div id="q-csv-columns-label" className="q-tlabel">Columns — include · rename · type ({selectedCount}/{activeCols.length})</div>
      <div className="q-colcfg" role="group" aria-labelledby="q-csv-columns-label">
        {renderedCols.map((c, i) => (
          <div className={"q-colrow" + (c.include ? "" : " q-colrow-off")} key={i}>
            <input type="checkbox" aria-label={`Include column ${i + 1}: ${c.name || `column ${i + 1}`}`} checked={c.include} onChange={(e) => setCol(i, { include: e.target.checked })} title="Include this column" />
            <input className="q-colname" aria-label={`Output name for column ${i + 1}`} maxLength={TOOLS_CSV_IDENTIFIER_INPUT_LIMIT} value={c.name} onChange={(e) => setCol(i, { name: boundedToolsInput(e.target.value, TOOLS_CSV_IDENTIFIER_INPUT_LIMIT) })} placeholder={`col${i + 1}`} />
            <select className="q-coltype" aria-label={`SQL type for column ${i + 1}: ${c.name || `column ${i + 1}`}`} value={c.type} onChange={(e) => setCol(i, { type: e.target.value })} disabled={!includeCreate}>
              {typeOptions(c.type).map((t) => (<option key={t} value={t}>{t}</option>))}
            </select>
          </div>
        ))}
        {activeCols.length === 0 && <div className="q-thint">No columns detected.</div>}
      </div>
      {schemaColumnsOmitted > 0 && (
        <div className="q-thint">Only the first {TOOLS_CSV_COLUMN_DOM_LIMIT} columns are materialized in Tools controls; {schemaColumnsOmitted} additional columns are omitted from this bounded view. Exports retain their default configuration.</div>
      )}

      <div className="q-trow">
        <label className="q-tlabel q-tlabel-inline" htmlFor="q-csv-insert-mode">Insert mode</label>
        <select id="q-csv-insert-mode" className="q-select" value={insertMode} onChange={(e) => setInsertMode(e.target.value)}>
          <option value="insert">INSERT INTO</option>
          <option value="ignore">INSERT IGNORE</option>
          <option value="replace">REPLACE INTO</option>
        </select>
      </div>
      <div className="q-trow">
        <label className="q-check"><input type="checkbox" checked={includeCreate} onChange={(e) => setIncludeCreate(e.target.checked)} /> CREATE TABLE</label>
        <label className="q-tlabel q-tlabel-inline" htmlFor="q-csv-batch-size">Rows per INSERT</label>
        <input id="q-csv-batch-size" className="q-num" type="number" min={1} max={10000} value={batchSize} onChange={(e) => setBatchSize(Math.min(10000, Math.max(1, Number(e.target.value) || 1)))} />
      </div>
      <div className="q-trow">
        <label className="q-tlabel q-tlabel-inline" htmlFor="q-csv-null-values">NULL tokens</label>
        <input id="q-csv-null-values" className="q-select" placeholder="NULL,\\N (comma-separated)" maxLength={TOOLS_CSV_VALUE_INPUT_LIMIT} aria-invalid={parsedNullValues.overflow || undefined} aria-describedby={parsedNullValues.overflow ? "q-csv-null-values-error" : undefined} value={nullValue} onChange={(e) => setNullValue(boundedToolsInput(e.target.value, TOOLS_CSV_VALUE_INPUT_LIMIT))} />
      </div>
      <div className="q-trow">
        <label className="q-tlabel q-tlabel-inline" htmlFor="q-csv-invalid-bytes">Invalid bytes</label>
        <select id="q-csv-invalid-bytes" className="q-select" value={onInvalid} onChange={(e) => setOnInvalid(e.target.value)}>
          <option value="fail">Fail on invalid byte</option>
          <option value="skip-row">Skip offending row</option>
          <option value="replace">Replace with �</option>
        </select>
      </div>
      <div className="q-trow">
        <button className="q-btn" disabled={csvSqlTransformDisabled} onClick={() => void doSqlPreview()}>Preview SQL</button>
        <button className="q-btn q-btn-primary" disabled={csvSqlTransformDisabled || selectedCount === 0} onClick={doConvert}>Convert → .sql</button>
      </div>
      {parsedNullValues.overflow && <div id="q-csv-null-values-error" className="q-thint" role="alert">NULL tokens exceed the {TOOLS_CSV_NULL_TOKEN_LIMIT}-item configuration limit.</div>}
      {sqlPreviewText && <pre className="q-tpre">{sqlPreviewText}</pre>}

      <div className="q-tsection">Column transforms (new CSV)</div>
      {activePreview && activePreview.rows.length > 0 && (
        <div className="q-tprev">
          <table>
            <caption className="q-sr-only">Bounded CSV preview</caption>
            {activePreview.header.length > 0 && (<thead><tr>{activePreview.header.slice(0, TOOLS_CSV_COLUMN_DOM_LIMIT).map((h, i) => <th scope="col" key={i}>{h}</th>)}</tr></thead>)}
            <tbody>{activePreview.rows.slice(0, 6).map((r, i) => (<tr key={i}>{r.slice(0, TOOLS_CSV_COLUMN_DOM_LIMIT).map((cc, j) => <td key={j}>{cc}</td>)}</tr>))}</tbody>
          </table>
        </div>
      )}
      {previewColumnsOmitted > 0 && (
        <div className="q-thint">Preview materializes the first {TOOLS_CSV_COLUMN_DOM_LIMIT} columns; {previewColumnsOmitted} additional columns are omitted.</div>
      )}
      {activePreview && activePreview.rows.length === 0 && (
        <div className="q-thint">No preview data rows.</div>
      )}
      <div className="q-trow">
        <select className="q-select" aria-label="Column to drop" value={dropCol} onChange={(e) => setDropCol(Number(e.target.value))}>
          {renderedSchema.map((c, i) => (<option key={i} value={i}>{c.name}</option>))}
        </select>
        <button className="q-btn" disabled={csvTransformDisabled || activeSchema.length === 0} onClick={doDrop}>Drop column</button>
      </div>
      <div className="q-trow">
        <input className="q-select" aria-label="Constant column value" placeholder="constant value" maxLength={TOOLS_CSV_VALUE_INPUT_LIMIT} value={addVal} onChange={(e) => setAddVal(boundedToolsInput(e.target.value, TOOLS_CSV_VALUE_INPUT_LIMIT))} />
        <button className="q-btn" disabled={csvTransformDisabled} onClick={doAdd}>Add column</button>
      </div>
      {hasHeader && <div className="q-thint">The constant value is also written as the new header cell.</div>}

      <div className="q-tsection">Mask / pseudonymize → new CSV</div>
      <div className="q-colcfg" role="group" aria-label="Redaction mode by column">
        {renderedSchema.map((c, i) => (
          <div className="q-colrow" key={i}>
            <span className="q-colname" style={{ border: "none", background: "transparent" }}>{c.name}</span>
            <select className="q-coltype" aria-label={`Redaction mode for column ${i + 1}: ${c.name || `column ${i + 1}`}`} value={redactModes[i] ?? "off"} onChange={(e) => setRedactModes((p) => ({ ...p, [i]: e.target.value }))}>
              <option value="off">keep</option>
              <option value="null">blank</option>
              <option value="fixed">fixed</option>
              <option value="hash">keyed pseudonym (new key per export)</option>
              <option value="email">email a***@…</option>
            </select>
          </div>
        ))}
      </div>
      <div className="q-trow">
        <label className="q-tlabel q-tlabel-inline" htmlFor="q-csv-redaction-fixed">Fixed replacement</label>
        <input id="q-csv-redaction-fixed" className="q-select" maxLength={TOOLS_CSV_VALUE_INPUT_LIMIT} value={redactFixed} onChange={(e) => setRedactFixed(boundedToolsInput(e.target.value, TOOLS_CSV_VALUE_INPUT_LIMIT))} />
        <button className="q-btn q-btn-primary" disabled={csvTransformDisabled || redactCols.length === 0} onClick={doRedact}>Create masked copy →</button>
      </div>

      <div className="q-tsection">Filter / dedupe / sample → new CSV</div>
      <div className="q-trow">
        <select className="q-select" aria-label="Filter column" value={filterCol} onChange={(e) => setFilterCol(Number(e.target.value))}>
          {renderedSchema.map((c, i) => (<option key={i} value={i}>{c.name}</option>))}
        </select>
        <select className="q-select" aria-label="Filter operation" value={filterOp} onChange={(e) => setFilterOp(e.target.value)}>
          <option value="contains">contains</option>
          <option value="eq">equals</option>
          <option value="ne">not equals</option>
          <option value="gt">&gt; (number)</option>
          <option value="lt">&lt; (number)</option>
          <option value="empty">is empty</option>
          <option value="nonempty">is not empty</option>
        </select>
      </div>
      <div className="q-trow">
        {needsValue && <input className="q-select" aria-label="Filter comparison value" placeholder="value" maxLength={TOOLS_CSV_VALUE_INPUT_LIMIT} value={filterVal} onChange={(e) => setFilterVal(boundedToolsInput(e.target.value, TOOLS_CSV_VALUE_INPUT_LIMIT))} />}
        <label className="q-check"><input type="checkbox" checked={filterNeg} onChange={(e) => setFilterNeg(e.target.checked)} /> invert</label>
        <button className="q-btn q-btn-primary" disabled={csvTransformDisabled || activeSchema.length === 0} onClick={doFilter}>Filter rows →</button>
      </div>
      <div className="q-trow">
        <label className="q-tlabel q-tlabel-inline" htmlFor="q-csv-dedupe-key">Dedupe by</label>
        <select id="q-csv-dedupe-key" className="q-select" value={dedupeKey} onChange={(e) => setDedupeKey(Number(e.target.value))}>
          <option value={-1}>whole row</option>
          {renderedSchema.map((c, i) => (<option key={i} value={i}>{c.name}</option>))}
        </select>
        <button className="q-btn" disabled={csvTransformDisabled} onClick={doDedupe}>Dedupe →</button>
      </div>
      <div className="q-trow">
        <label className="q-tlabel q-tlabel-inline" htmlFor="q-csv-sample-interval">Keep every Nth row</label>
        <input id="q-csv-sample-interval" className="q-num" type="number" min={2} value={sampleEvery} onChange={(e) => setSampleEvery(Math.max(2, Number(e.target.value) || 2))} />
        <button className="q-btn" disabled={csvTransformDisabled} onClick={doSampleCsv}>Sample →</button>
      </div>

      <div className="q-tsection">Export → JSONL</div>
      <div className="q-trow">
        <label className="q-check">
          <input type="checkbox" checked={jsonlNumbers} onChange={(e) => setJsonlNumbers(e.target.checked)} /> Type unambiguous numeric values
        </label>
        <button className="q-btn" disabled={csvTransformDisabled} onClick={doExportJsonl} title="Newline-delimited JSON, one object per row">JSONL</button>
      </div>
      <div className="q-trow">
        <button className="q-btn" disabled={csvTransformDisabled} onClick={() => void doCopyMarkdown()} title="Copy the preview as a Markdown table">Copy preview as Markdown</button>
      </div>

      <div className="q-tsection">Profile (sampled)</div>
      <button className="q-btn" disabled={csvTransformDisabled} onClick={() => void doProfile()}>Profile columns</button>
      {activeProfile && (
        <div className="q-profile">
          <div className="q-thint">{activeProfile.recordsScanned} rows scanned{activeProfile.truncated ? " (sample)" : ""}{activeProfile.raggedRows > 0 ? ` · ${activeProfile.raggedRows} ragged rows` : ""}</div>
          {activeProfile.columns.length === 0 && <div className="q-thint">No profile columns returned.</div>}
          {activeProfile.columns.slice(0, TOOLS_CSV_COLUMN_DOM_LIMIT).map((c, i) => {
            const total = c.nonNull + c.null;
            const nullPct = total > 0 ? Math.round((c.null / total) * 100) : 0;
            return (
              <div className="q-prof" key={i}>
                <div className="q-prof-h"><span className="q-tcol-n">{c.name}</span><span className="q-tcol-t">{c.sqlType}</span></div>
                <div className="q-thint">null {nullPct}% · distinct {c.distinct}{c.distinctCapped ? "+" : ""} · min {c.min || "—"} · max {c.max || "—"}</div>
                {c.top.length > 0 && <div className="q-thint">top: {c.top.slice(0, 4).map((t) => `${t.value || "∅"}×${t.count}`).join(", ")}</div>}
              </div>
            );
          })}
          {profileColumnsOmitted > 0 && <div className="q-thint">Profile materializes the first {TOOLS_CSV_COLUMN_DOM_LIMIT} columns; {profileColumnsOmitted} additional columns are omitted.</div>}
        </div>
      )}
    </>
  );
}
