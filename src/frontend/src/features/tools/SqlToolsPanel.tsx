import type { Dispatch, SetStateAction } from "react";
import type {
  NormalizedSqlLintResult,
  NormalizedSqlSchemaDiffResult,
  NormalizedSqlSummaryResult,
} from "../../api/bridgePayloads";
import { jobProgressLabel } from "../../state/jobState";
import type { ActiveJobState } from "../../state/jobState";
import {
  SQL_FIND_INPUT_MAX_BYTES,
  SQL_REPLACEMENT_INPUT_MAX_BYTES,
} from "../../lib/limits/textInputLimits";
import {
  boundedItemNames,
  boundedNames,
  fmtTableBytes,
  SQL_DIFF_CHANGED_LIMIT,
  SQL_DIFF_DETAIL_LIMIT,
  SQL_TABLE_PAGE_SIZE,
} from "./toolsModel";
import type { OtherFile } from "./toolsModel";

type Setter<T> = Dispatch<SetStateAction<T>>;
type SqlTable = NormalizedSqlSummaryResult["tables"][number];

/** View state and actions owned by Tools; this panel only renders them. */
export interface SqlToolsPanelProps {
  toolBusy: boolean;
  doAnalyze: () => Promise<void>;
  analysisJob: ActiveJobState | null;
  analysisPending: boolean;
  sqlSummary: NormalizedSqlSummaryResult | null;
  onCancelJob: (jobId: string) => Promise<void> | void;
  doSplit: () => Promise<void>;
  doSchema: (name: string) => Promise<void>;
  doSample: () => Promise<void>;
  sampleRows: number;
  setSampleRows: Setter<number>;
  doLint: () => Promise<void>;
  lint: NormalizedSqlLintResult | null;
  sqlTableFilter: string;
  setSqlTableFilter: Setter<string>;
  filteredSqlTables: SqlTable[];
  visibleSqlTables: SqlTable[];
  doExtract: (name: string) => Promise<void>;
  doData: (name: string) => Promise<void>;
  visibleSqlTablePage: number;
  sqlTablePageCount: number;
  setSqlTablePage: Setter<number>;
  sqlReplaceInputInfo: string;
  find: string;
  updateSqlFind: (value: string) => void;
  repl: string;
  updateSqlReplacement: (value: string) => void;
  sqlReplaceCaseInsensitive: boolean;
  setSqlReplaceCaseInsensitive: Setter<boolean>;
  sqlReplaceWholeWord: boolean;
  setSqlReplaceWholeWord: Setter<boolean>;
  doReplace: () => Promise<void>;
  reshapeMode: string;
  setReshapeMode: Setter<string>;
  reshapeBatch: number;
  setReshapeBatch: Setter<number>;
  doReshape: () => Promise<void>;
  sqlOthers: OtherFile[];
  diffTarget: string;
  onDiffTargetChange: (target: string) => void;
  doDiff: () => Promise<void>;
  visibleDiff: NormalizedSqlSchemaDiffResult | null;
}

export default function SqlToolsPanel(props: SqlToolsPanelProps) {
  const {
    toolBusy, doAnalyze, analysisJob, analysisPending, sqlSummary, onCancelJob, doSplit,
    doSchema, doSample, sampleRows, setSampleRows, doLint, lint, sqlTableFilter,
    setSqlTableFilter, filteredSqlTables, visibleSqlTables, doExtract, doData,
    visibleSqlTablePage, sqlTablePageCount, setSqlTablePage, sqlReplaceInputInfo, find,
    updateSqlFind, repl, updateSqlReplacement, sqlReplaceCaseInsensitive,
    setSqlReplaceCaseInsensitive, sqlReplaceWholeWord, setSqlReplaceWholeWord, doReplace,
    reshapeMode, setReshapeMode, reshapeBatch, setReshapeBatch, doReshape, sqlOthers,
    diffTarget, onDiffTargetChange, doDiff, visibleDiff,
  } = props;
  return (
    <>
      <button className="q-btn q-btn-primary" disabled={toolBusy} onClick={() => void doAnalyze()}>
        {analysisJob || analysisPending ? "Analyzing…" : sqlSummary ? "Re-analyze dump" : "Analyze dump"}
      </button>
      <div className="q-thint" role="note">
        Exports contain only analyzed CREATE/INSERT/REPLACE regions. Session preamble, ALTER/DROP, triggers, and other DML are omitted; add any required SQL before re-import.
      </div>
      {analysisPending && !analysisJob && <div className="q-analysis-progress">Starting analysis…</div>}
      {analysisJob && (
        <div className="q-analysis-progress" role="status" aria-live="polite">
          <span>{jobProgressLabel(analysisJob)}{analysisJob.note ? ` · ${analysisJob.note}` : ""}</span>
          <button className="q-btn" onClick={() => void onCancelJob(analysisJob.id)}>Cancel analysis</button>
        </div>
      )}
      {sqlSummary && (
        <>
          <div className="q-thint">
            CREATE {sqlSummary.createTables} · INSERT {sqlSummary.insertTables} · DEFINER {sqlSummary.definerCount}
          </div>
          <div className="q-trow">
            <button className="q-btn" disabled={toolBusy} onClick={doSplit} title="Write one .sql file per table into a folder">Split by table → folder</button>
            <button className="q-btn" disabled={toolBusy} onClick={() => doSchema("")} title="Export the whole-dump schema (DDL only)">Whole schema</button>
          </div>
          <div className="q-trow">
            <button className="q-btn q-btn-primary" disabled={toolBusy} onClick={doSample} title="Small shareable dump: each table's DDL + first N rows">Dev fixture →</button>
            <label className="q-tlabel q-tlabel-inline" htmlFor="q-sql-sample-rows">Rows per table</label>
            <input id="q-sql-sample-rows" className="q-num" type="number" min={1} value={sampleRows} onChange={(e) => setSampleRows(Math.max(1, Number(e.target.value) || 1))} />
          </div>
          <div className="q-trow">
            <button className="q-btn" disabled={toolBusy} onClick={() => void doLint()} title="Report dump issues (empty tables, DEFINER, mixed charsets, largest tables)">Lint dump</button>
          </div>
          {lint && (
            <div className="q-profile">
              {lint.findings.length === 0 && <div className="q-thint">No lint findings.</div>}
              {lint.findings.map((fdg, i) => (
                <div className={"q-lint q-lint-" + fdg.severity} key={i}>
                  <span className="q-lint-t">{fdg.title}</span>
                  {fdg.detail && <span className="q-thint">{fdg.detail}</span>}
                </div>
              ))}
            </div>
          )}
          <div id="q-sql-tables-label" className="q-tlabel">Tables ({sqlSummary.tables.length}) — extract / schema / data</div>
          <div className="q-trow">
            <input
              className="q-select"
              type="search"
              maxLength={256}
              aria-label="Filter analyzed SQL tables"
              placeholder="Filter tables"
              value={sqlTableFilter}
              onChange={(event) => setSqlTableFilter(event.target.value)}
            />
            <span className="q-thint">{filteredSqlTables.length} matching</span>
          </div>
          <div className="q-ttables" role="list" aria-labelledby="q-sql-tables-label">
            {filteredSqlTables.length === 0 && (
              <div className="q-thint" role="listitem">{sqlSummary.tables.length === 0 ? "No tables found in the analyzed dump." : "No tables match the current filter."}</div>
            )}
            {visibleSqlTables.map((t) => (
              <div className="q-ttable" role="listitem" key={`${t.name}:${t.createOffset}:${t.insertOffset}`}>
                <span className="q-tcol-n" title={t.name}>{t.name}</span>
                <span className="q-tcol-sz">{fmtTableBytes(t.bytes)}</span>
                <span className="q-tbtns">
                  <button type="button" className="q-icon" aria-label={`Extract analyzed regions for table ${t.name}`} disabled={toolBusy} title="Extract analyzed CREATE/INSERT/REPLACE regions" onClick={() => doExtract(t.name)}>⤓</button>
                  <button type="button" className="q-icon" aria-label={`Export schema for table ${t.name}`} disabled={toolBusy} title="Schema only (DDL)" onClick={() => doSchema(t.name)}>S</button>
                  <button type="button" className="q-icon" aria-label={`Export data for table ${t.name}`} disabled={toolBusy || t.insertOffset < 0} title="Data only (INSERTs)" onClick={() => doData(t.name)}>D</button>
                </span>
              </div>
            ))}
          </div>
          {filteredSqlTables.length > SQL_TABLE_PAGE_SIZE && (
            <div className="q-trow" aria-label="SQL table result pages">
              <button type="button" className="q-btn" disabled={visibleSqlTablePage === 0} onClick={() => setSqlTablePage((page) => Math.max(0, page - 1))}>Previous tables</button>
              <span className="q-thint">Page {visibleSqlTablePage + 1} of {sqlTablePageCount}</span>
              <button type="button" className="q-btn" disabled={visibleSqlTablePage + 1 >= sqlTablePageCount} onClick={() => setSqlTablePage((page) => Math.min(sqlTablePageCount - 1, page + 1))}>Next tables</button>
            </div>
          )}
        </>
      )}

      <div className="q-tsection">Find / replace → new file</div>
      <input
        className="q-select"
        aria-label="Find SQL text"
        aria-describedby={sqlReplaceInputInfo ? "q-sql-replace-input-limit" : undefined}
        placeholder="find text"
        value={find}
        maxLength={SQL_FIND_INPUT_MAX_BYTES}
        onChange={(event) => updateSqlFind(event.target.value)}
      />
      <input
        className="q-select"
        aria-label="Replace SQL text with"
        aria-describedby={sqlReplaceInputInfo ? "q-sql-replace-input-limit" : undefined}
        placeholder="replace with"
        value={repl}
        maxLength={SQL_REPLACEMENT_INPUT_MAX_BYTES}
        onChange={(event) => updateSqlReplacement(event.target.value)}
      />
      {sqlReplaceInputInfo && (
        <div id="q-sql-replace-input-limit" className="q-thint" role="status" aria-live="polite">
          {sqlReplaceInputInfo}
        </div>
      )}
      <div className="q-trow">
        <label className="q-check">
          <input type="checkbox" checked={sqlReplaceCaseInsensitive} onChange={(event) => setSqlReplaceCaseInsensitive(event.target.checked)} /> ignore case
        </label>
        <label className="q-check">
          <input type="checkbox" checked={sqlReplaceWholeWord} onChange={(event) => setSqlReplaceWholeWord(event.target.checked)} /> whole word
        </label>
        <button className="q-btn q-btn-primary" disabled={toolBusy || !find} onClick={doReplace}>Replace → file</button>
      </div>
      <div className="q-thint" role="note">
        Plain replacement updates SQL string values only, then recalculates PHP/WordPress serialized byte lengths before writing the copy. Comments, identifiers, and routine bodies are left unchanged; regex replacement remains unavailable for serialized dumps.
      </div>

      <div className="q-tsection">Reshape INSERTs → new file</div>
      <div className="q-trow">
        <select className="q-select" aria-label="INSERT reshape mode" value={reshapeMode} onChange={(e) => setReshapeMode(e.target.value)}>
          <option value="single">Explode → one row per INSERT</option>
          <option value="multi">Batch → extended INSERTs</option>
        </select>
        {reshapeMode === "multi" && (
          <>
            <label className="q-tlabel q-tlabel-inline" htmlFor="q-sql-reshape-batch">Rows per INSERT</label>
            <input id="q-sql-reshape-batch" className="q-num" type="number" min={1} value={reshapeBatch} onChange={(e) => setReshapeBatch(Math.max(1, Number(e.target.value) || 1))} />
          </>
        )}
      </div>
      <div className="q-trow">
        <button className="q-btn q-btn-primary" disabled={toolBusy} onClick={doReshape}>Reshape → file</button>
        <span className="q-thint">Changes statement grouping. Use only when statement-level triggers, atomicity, rollback, and database side effects are acceptable.</span>
      </div>

      <div className="q-tsection">Schema diff (vs another open dump)</div>
      {sqlOthers.length === 0 ? (
        <div className="q-thint">Open a second .sql dump to compare.</div>
      ) : (
        <>
          <div className="q-trow">
            <select className="q-select" aria-label="Dump to compare" value={diffTarget} onChange={(e) => onDiffTargetChange(e.target.value)}>
              <option value="">choose a dump…</option>
              {sqlOthers.map((o) => (<option key={o.id} value={o.id}>{o.name}</option>))}
            </select>
            <button className="q-btn q-btn-primary" disabled={toolBusy || !diffTarget} onClick={() => void doDiff()}>Diff schemas</button>
          </div>
          <div className="q-thint">Both dumps must be analyzed first (Analyze dump).</div>
          {visibleDiff && (
            <div className="q-profile">
              <div className="q-thint">{visibleDiff.fileA} → {visibleDiff.fileB} · {visibleDiff.unchangedCount} unchanged</div>
              {visibleDiff.addedTables.length > 0 && <div className="q-lint q-lint-info"><span className="q-lint-t">+ {visibleDiff.addedTables.length} tables</span><span className="q-thint">{boundedNames(visibleDiff.addedTables)}</span></div>}
              {visibleDiff.removedTables.length > 0 && <div className="q-lint q-lint-warn"><span className="q-lint-t">− {visibleDiff.removedTables.length} tables</span><span className="q-thint">{boundedNames(visibleDiff.removedTables)}</span></div>}
              {visibleDiff.changedTables.slice(0, SQL_DIFF_CHANGED_LIMIT).map((t, i) => (
                <div className="q-prof" key={i}>
                  <div className="q-prof-h"><span className="q-tcol-n">{t.name}</span></div>
                  {t.addedColumns.length > 0 && <div className="q-thint">+ {boundedItemNames(t.addedColumns)}</div>}
                  {t.removedColumns.length > 0 && <div className="q-thint">− {boundedItemNames(t.removedColumns)}</div>}
                  {t.changedColumns.slice(0, SQL_DIFF_DETAIL_LIMIT).map((c, j) => (<div className="q-thint" key={j}>~ {c.name}: {c.old} → {c.new}</div>))}
                  {t.changedColumns.length > SQL_DIFF_DETAIL_LIMIT && <div className="q-thint">{t.changedColumns.length - SQL_DIFF_DETAIL_LIMIT} more changed columns</div>}
                  {t.status === "unknown" && <div className="q-thint">Comparison incomplete{t.reason ? `: ${t.reason}` : "."}</div>}
                  {t.identityChanged && <div className="q-thint">Identity: {t.identityChanged.old} → {t.identityChanged.new}</div>}
                  {t.columnOrderChanged && <div className="q-thint">Column order changed: {boundedNames(t.oldColumnOrder)} → {boundedNames(t.newColumnOrder)}</div>}
                  {t.addedConstraints.length > 0 && <div className="q-thint">+ constraints: {boundedNames(t.addedConstraints)}</div>}
                  {t.removedConstraints.length > 0 && <div className="q-thint">− constraints: {boundedNames(t.removedConstraints)}</div>}
                  {t.addedIndexes.length > 0 && <div className="q-thint">+ indexes: {boundedNames(t.addedIndexes)}</div>}
                  {t.removedIndexes.length > 0 && <div className="q-thint">− indexes: {boundedNames(t.removedIndexes)}</div>}
                  {t.changedOptions.slice(0, SQL_DIFF_DETAIL_LIMIT).map((option, j) => (
                    <div className="q-thint" key={`option-${j}`}>~ {option.name}: {option.old} → {option.new}</div>
                  ))}
                  {t.changedOptions.length > SQL_DIFF_DETAIL_LIMIT && <div className="q-thint">{t.changedOptions.length - SQL_DIFF_DETAIL_LIMIT} more changed table options</div>}
                </div>
              ))}
              {visibleDiff.changedTables.length > SQL_DIFF_CHANGED_LIMIT && (
                <div className="q-thint">{visibleDiff.changedTables.length - SQL_DIFF_CHANGED_LIMIT} additional changed tables are not rendered in this bounded view.</div>
              )}
              {visibleDiff.addedTables.length === 0 && visibleDiff.removedTables.length === 0 && visibleDiff.changedTables.length === 0 && (
                <div className="q-thint">No structural differences.</div>
              )}
            </div>
          )}
        </>
      )}
    </>
  );
}
