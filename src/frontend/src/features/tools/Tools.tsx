import { useEffect, useMemo, useRef, useState } from "react";
import { FileService } from "../../../bindings/github.com/quarry/quarry-wails3";
import type {
  CsvRedactColumn,
  CsvSqlColumnConfig,
  CsvSqlConfig,
  TransformResult,
} from "../../../bindings/github.com/quarry/quarry-wails3/models.js";
import {
  normalizeCsvInspect,
  normalizeCsvPreview,
  normalizeCsvProfile,
  normalizeCsvSchema,
  normalizeCsvTextPreview,
  normalizeSqlLint,
  normalizeSqlSchemaDiff,
  normalizeSqlSummary,
} from "../../api/bridgePayloads";
import type {
  NormalizedCsvColumn,
  NormalizedCsvInspectResult,
  NormalizedCsvPreviewResult,
  NormalizedCsvProfileResult,
  NormalizedSqlLintResult,
  NormalizedSqlSchemaDiffResult,
  NormalizedSqlSummaryResult,
} from "../../api/bridgePayloads";
import { isSQLAnalysisJob } from "../../state/jobState";
import type { ActiveJobState } from "../../state/jobState";
import type { NotificationOwner } from "../../state/notificationState";
import {
  detectedCsvDialect,
  fallbackCsvDialect,
  isValidCsvDelimiter,
  mergeCsvDetection,
  overrideCsvDialect,
} from "../../lib/csv/csvDialect";
import type { CsvDialect } from "../../lib/csv/csvDialect";
import {
  boundedUtf8Text,
  SQL_FIND_INPUT_MAX_BYTES,
  SQL_REPLACEMENT_INPUT_MAX_BYTES,
} from "../../lib/limits/textInputLimits";
import { ToolsRequestEpochGate } from "./toolsRequestEpoch";
import {
  DELIMS,
  parseToolsCsvNullValues,
  requireCsvSourceGeneration,
  SQL_TABLE_PAGE_SIZE,
  SQL_TYPES,
  TOOLS_CSV_COLUMN_DOM_LIMIT,
  TOOLS_CSV_WARNING_DOM_LIMIT,
} from "./toolsModel";
import type { OtherFile } from "./toolsModel";
import CsvToolsPanel from "./CsvToolsPanel";
import SqlToolsPanel from "./SqlToolsPanel";

interface Props {
  fileId: string;
  detected: string;
  dialect?: CsvDialect;
  onDialectChange?: (dialect: CsvDialect) => void;
  analysis: NormalizedSqlSummaryResult | null;
  otherFiles: OtherFile[];
  onAnalyze: (fileId: string) => Promise<NormalizedSqlSummaryResult>;
  activeJob: ActiveJobState | null;
  onCancelJob: (jobId: string) => Promise<void> | void;
  onOperationStart: (operation: string, jobCandidate?: boolean) => NotificationOwner;
  onOperationComplete: (owner: NotificationOwner) => void;
  /** Reserve shared workbench transitions while a transform/dialog owns this file. */
  onWorkbenchBusyChange?: (busy: boolean) => void;
  onNotice: (owner: NotificationOwner, message: string, details?: string) => void;
  onError: (owner: NotificationOwner, message: string, details?: string) => void;
  onClose: () => void;
}

export default function Tools({
  fileId,
  detected,
  dialect,
  onDialectChange,
  analysis,
  otherFiles,
  onAnalyze,
  activeJob,
  onCancelJob,
  onOperationStart,
  onOperationComplete,
  onWorkbenchBusyChange,
  onNotice,
  onError,
  onClose,
}: Props) {
  const d = detected.toLowerCase();
  const isCsv = d === "csv" || d === "tsv";
  const isSql = d === "sql";
  const initialDialect = dialect ?? fallbackCsvDialect(detected);
  const requestGateRef = useRef<ToolsRequestEpochGate | null>(null);
  if (requestGateRef.current == null) requestGateRef.current = new ToolsRequestEpochGate(fileId, d);
  const requestGate = requestGateRef.current;
  const contextChanged = requestGate.syncContext(fileId, d);
  const contextKey = `${fileId}\u0000${d}`;
  const csvStateContextRef = useRef("");
  const sqlDiffContextRef = useRef("");
  const sqlDiffAnalysisRef = useRef<NormalizedSqlSummaryResult | null>(null);
  const analysisRef = useRef(analysis);
  analysisRef.current = analysis;
  if (contextChanged) {
    csvStateContextRef.current = "";
    sqlDiffContextRef.current = "";
    sqlDiffAnalysisRef.current = null;
  }

  // CSV state
  const [delim, setDelim] = useState(initialDialect.delimiter);
  const [hasHeader, setHasHeader] = useState(initialDialect.hasHeader);
  const [inspect, setInspect] = useState<NormalizedCsvInspectResult | null>(null);
  const [schema, setSchema] = useState<NormalizedCsvColumn[]>([]);
  const [schemaWarnings, setSchemaWarnings] = useState<string[]>([]);
  const [preview, setPreview] = useState<NormalizedCsvPreviewResult | null>(null);
  const [csvSourceGeneration, setCsvSourceGeneration] = useState<number | null>(null);
  const [cols, setCols] = useState<CsvSqlColumnConfig[]>([]);
  const [dropCol, setDropCol] = useState(0);
  const [addVal, setAddVal] = useState("");
  const [tableName, setTableName] = useState("imported");
  const [includeCreate, setIncludeCreate] = useState(true);
  const [insertMode, setInsertMode] = useState("insert");
  const [batchSize, setBatchSize] = useState(500);
  const [nullValue, setNullValue] = useState("NULL");
  const [onInvalid, setOnInvalid] = useState("fail");
  const [sqlPreviewText, setSqlPreviewText] = useState("");
  const [redactModes, setRedactModes] = useState<Record<number, string>>({});
  const [redactFixed, setRedactFixed] = useState("REDACTED");
  const [profile, setProfile] = useState<NormalizedCsvProfileResult | null>(null);
  const [lint, setLint] = useState<NormalizedSqlLintResult | null>(null);
  // filter / dedupe / sample
  const [filterCol, setFilterCol] = useState(0);
  const [filterOp, setFilterOp] = useState("contains");
  const [filterVal, setFilterVal] = useState("");
  const [filterNeg, setFilterNeg] = useState(false);
  const [dedupeKey, setDedupeKey] = useState(-1);
  const [sampleEvery, setSampleEvery] = useState(10);
  const [jsonlNumbers, setJsonlNumbers] = useState(true);

  // SQL state (analysis is lifted to App; shared with palette + X-ray)
  const sqlSummary = analysis;
  const [sampleRows, setSampleRows] = useState(100);
  const [reshapeMode, setReshapeMode] = useState("single");
  const [reshapeBatch, setReshapeBatch] = useState(100);
  const [find, setFind] = useState("");
  const [repl, setRepl] = useState("");
  const [sqlFindInputLimited, setSqlFindInputLimited] = useState(false);
  const [sqlReplacementInputLimited, setSqlReplacementInputLimited] = useState(false);
  const [sqlReplaceCaseInsensitive, setSqlReplaceCaseInsensitive] = useState(false);
  const [sqlReplaceWholeWord, setSqlReplaceWholeWord] = useState(false);
  const [diffTarget, setDiffTarget] = useState("");
  const [diff, setDiff] = useState<NormalizedSqlSchemaDiffResult | null>(null);
  const [diffPending, setDiffPending] = useState(false);
  const [sqlTableFilter, setSqlTableFilter] = useState("");
  const [sqlTablePage, setSqlTablePage] = useState(0);

  const [busy, setBusy] = useState(false);
  const [analysisPending, setAnalysisPending] = useState(false);
  const [csvRefreshPending, setCsvRefreshPending] = useState(false);
  const csvRefreshGeneration = useRef(0);
  const dialectRef = useRef(initialDialect);
  const csvSourceGenerationRef = useRef<number | null>(null);
  const csvSqlConfigurationKeyRef = useRef("");
  const diffPendingRequestRef = useRef<number | null>(null);
  const transformBusyRef = useRef(false);
  const workbenchBusyChangeRef = useRef(onWorkbenchBusyChange);
  workbenchBusyChangeRef.current = onWorkbenchBusyChange;
  const activeOperationOwnersRef = useRef(new Map<string, NotificationOwner>());
  const operationCompleteRef = useRef(onOperationComplete);
  operationCompleteRef.current = onOperationComplete;
  const beginOperation = (operation: string, jobCandidate?: boolean): NotificationOwner => {
    const owner = onOperationStart(operation, jobCandidate);
    activeOperationOwnersRef.current.set(owner.operationId, owner);
    return owner;
  };
  const completeOperation = (owner: NotificationOwner): void => {
    if (!activeOperationOwnersRef.current.delete(owner.operationId)) return;
    operationCompleteRef.current(owner);
  };
  const parsedNullValues = parseToolsCsvNullValues(nullValue);
  const analysisJob = isSQLAnalysisJob(activeJob, fileId) ? activeJob : null;
  const csvStateCurrent = csvStateContextRef.current === contextKey;
  const sqlDiffStateCurrent = sqlDiffContextRef.current === contextKey && sqlDiffAnalysisRef.current === analysis;
  const visibleDiff = sqlDiffStateCurrent ? diff : null;
  const currentDiffPending = sqlDiffStateCurrent && diffPending;
  const currentCsvRefreshPending = isCsv && csvStateCurrent && csvRefreshPending;
  const toolBusy = busy || analysisPending || currentCsvRefreshPending || currentDiffPending || activeJob != null;
  const csvTransformDisabled = toolBusy || !csvStateCurrent || csvSourceGeneration == null;
  const csvSqlTransformDisabled = csvTransformDisabled || parsedNullValues.overflow;
  const sqlReplaceInputInfo = [
    sqlFindInputLimited ? "SQL find text is limited to 64 KiB of UTF-8." : "",
    sqlReplacementInputLimited ? "SQL replacement text is limited to 256 KiB of UTF-8." : "",
  ].filter(Boolean).join(" ");
  const filteredSqlTables = useMemo(() => {
    const tables = sqlSummary?.tables ?? [];
    const query = sqlTableFilter.toLocaleLowerCase();
    return query ? tables.filter((table) => table.name.toLocaleLowerCase().includes(query)) : tables;
  }, [sqlSummary, sqlTableFilter]);
  const sqlTablePageCount = Math.max(1, Math.ceil(filteredSqlTables.length / SQL_TABLE_PAGE_SIZE));
  const visibleSqlTablePage = Math.min(sqlTablePage, sqlTablePageCount - 1);
  const visibleSqlTables = filteredSqlTables.slice(
    visibleSqlTablePage * SQL_TABLE_PAGE_SIZE,
    (visibleSqlTablePage + 1) * SQL_TABLE_PAGE_SIZE,
  );

  useEffect(() => {
    requestGate.mount();
    return () => {
      requestGate.unmount();
      const owners = Array.from(activeOperationOwnersRef.current.values());
      activeOperationOwnersRef.current.clear();
      owners.forEach((owner) => operationCompleteRef.current(owner));
    };
  }, [requestGate]);

  useEffect(() => { setSqlTablePage(0); }, [fileId, sqlSummary, sqlTableFilter]);

  useEffect(() => {
    requestGate.invalidateChannel("sql-schema-diff");
    requestGate.invalidateChannel("sql-lint");
    requestGate.invalidateChannel("sql-analyze");
    setDiffTarget("");
    setDiff(null);
    sqlDiffContextRef.current = "";
    sqlDiffAnalysisRef.current = null;
    diffPendingRequestRef.current = null;
    setDiffPending(false);
    setLint(null);
    setAnalysisPending(false);
  }, [fileId, d, requestGate]);

  useEffect(() => {
    requestGate.invalidateChannel("sql-schema-diff");
    requestGate.invalidateChannel("sql-lint");
    setDiff(null);
    sqlDiffContextRef.current = "";
    sqlDiffAnalysisRef.current = null;
    diffPendingRequestRef.current = null;
    setDiffPending(false);
  }, [analysis, requestGate]);

  const clearCsvSchemaDependentState = () => {
    setSchema([]);
    setSchemaWarnings([]);
    setPreview(null);
    setCols([]);
    setDropCol(0);
    setSqlPreviewText("");
    setRedactModes({});
    setProfile(null);
    setFilterCol(0);
    setFilterOp("contains");
    setFilterVal("");
    setFilterNeg(false);
    setDedupeKey(-1);
    csvSourceGenerationRef.current = null;
    setCsvSourceGeneration(null);
  };

  const refreshCsv = async (
    dl: string,
    h: boolean,
    existingOwner?: NotificationOwner,
    expectedSourceGeneration?: number,
  ) => {
    const owner = existingOwner ?? beginOperation("Refresh CSV schema and preview");
    csvStateContextRef.current = contextKey;
    requestGate.advanceCsvConfiguration();
    const request = requestGate.begin("csv-schema-preview", { csvConfiguration: true });
    const generation = ++csvRefreshGeneration.current;
    const requestFileId = fileId;
    setCsvRefreshPending(true);
    clearCsvSchemaDependentState();
    try {
      // Treat schema and preview as one configuration snapshot. Neither result
      // is committed until both calls and both payload validations succeed.
      const [schemaPayload, previewPayload] = await Promise.all([
        FileService.CsvSchema(requestFileId, dl, h),
        FileService.CsvPreview(requestFileId, dl, h, 12),
      ]);
      if (!requestGate.isCurrent(request) || csvRefreshGeneration.current !== generation) return;
      const sc = normalizeCsvSchema(schemaPayload);
      const pv = normalizeCsvPreview(previewPayload);
      const schemaGeneration = requireCsvSourceGeneration(sc.generation, "CSV schema");
      const previewGeneration = requireCsvSourceGeneration(pv.generation, "CSV preview");
      if (schemaGeneration !== previewGeneration) {
        throw new Error(`CSV schema generation ${schemaGeneration} does not match preview generation ${previewGeneration}. Refresh and try again.`);
      }
      if (expectedSourceGeneration != null && schemaGeneration !== expectedSourceGeneration) {
        throw new Error(`CSV source changed from inspected generation ${expectedSourceGeneration} to ${schemaGeneration}. Refresh and try again.`);
      }
      setSchema(sc.columns);
      setSchemaWarnings(sc.warnings);
      setPreview(pv);
      setCols(sc.columns.map((c, i) => ({ source: i, name: c.name, type: c.sqlType || "TEXT", include: true })));
      setDropCol(0);
      csvSourceGenerationRef.current = schemaGeneration;
      setCsvSourceGeneration(schemaGeneration);
    } catch (e: any) {
      if (requestGate.isCurrent(request) && csvRefreshGeneration.current === generation) {
        onError(owner, "Unable to refresh CSV schema and preview", String(e?.message ?? e));
      }
    } finally {
      if (requestGate.isCurrent(request) && csvRefreshGeneration.current === generation) setCsvRefreshPending(false);
      if (!existingOwner) completeOperation(owner);
    }
  };

  useEffect(() => {
    csvStateContextRef.current = contextKey;
    requestGate.advanceCsvConfiguration();
    const request = requestGate.begin("csv-inspect");
    ++csvRefreshGeneration.current;
    dialectRef.current = initialDialect;
    setDelim(initialDialect.delimiter);
    setHasHeader(initialDialect.hasHeader);
    setInspect(null);
    clearCsvSchemaDependentState();
    setCsvRefreshPending(isCsv);
    if (!isCsv) return () => {
      requestGate.invalidateChannel("csv-inspect");
      csvRefreshGeneration.current++;
    };
    let cancelled = false;
    const owner = beginOperation("Inspect CSV");
    (async () => {
      try {
        const payload = await FileService.CsvInspect(fileId);
        if (cancelled || !requestGate.isCurrent(request)) return;
        const r = normalizeCsvInspect(payload);
        const inspectedGeneration = requireCsvSourceGeneration(r.generation, "CSV inspection");
        setInspect(r);
        const detectedDialect = detectedCsvDialect(detected, r.delimiter, r.hasHeader);
        const effectiveDialect = mergeCsvDetection(dialectRef.current, detectedDialect);
        dialectRef.current = effectiveDialect;
        setDelim(effectiveDialect.delimiter);
        setHasHeader(effectiveDialect.hasHeader);
        onDialectChange?.(effectiveDialect);
        await refreshCsv(effectiveDialect.delimiter, effectiveDialect.hasHeader, owner, inspectedGeneration);
      } catch (e: any) {
        if (!cancelled && requestGate.isCurrent(request)) {
          onError(owner, "Unable to inspect CSV", String(e?.message ?? e));
        }
      } finally {
        if (!cancelled && requestGate.isCurrent(request)) setCsvRefreshPending(false);
        completeOperation(owner);
      }
    })();
    return () => {
      cancelled = true;
      requestGate.invalidateChannel("csv-inspect");
      csvRefreshGeneration.current++;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fileId, detected]);

  useEffect(() => {
    if (!isCsv || !dialect) return;
    if (
      dialect.delimiter === dialectRef.current.delimiter
      && dialect.hasHeader === dialectRef.current.hasHeader
      && dialect.origin === dialectRef.current.origin
    ) return;
    const configurationChanged = dialect.delimiter !== dialectRef.current.delimiter
      || dialect.hasHeader !== dialectRef.current.hasHeader;
    dialectRef.current = dialect;
    setDelim(dialect.delimiter);
    setHasHeader(dialect.hasHeader);
    if (configurationChanged) {
      requestGate.invalidateChannel("csv-inspect");
      void refreshCsv(dialect.delimiter, dialect.hasHeader);
    }
    // Primitive dialect fields intentionally control propagation; object
    // identity is not a reason to rescan a bounded preview.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fileId, isCsv, dialect?.delimiter, dialect?.hasHeader, dialect?.origin]);

  const onDelimChange = async (dl: string) => {
    const next = overrideCsvDialect(dl, hasHeader);
    requestGate.invalidateChannel("csv-inspect");
    dialectRef.current = next;
    setDelim(dl);
    onDialectChange?.(next);
    await refreshCsv(dl, hasHeader);
  };
  const onHeaderChange = async (h: boolean) => {
    const next = overrideCsvDialect(delim, h);
    requestGate.invalidateChannel("csv-inspect");
    dialectRef.current = next;
    setHasHeader(h);
    onDialectChange?.(next);
    await refreshCsv(delim, h);
  };

  const setCol = (i: number, patch: Partial<CsvSqlColumnConfig>) =>
    setCols((prev) => prev.map((c, j) => (j === i ? { ...c, ...patch } : c)));

  const buildConfig = (): CsvSqlConfig => ({
    delimiter: delim,
    hasHeader,
    tableName,
    columns: cols,
    includeCreate,
    insertMode,
    batchSize,
    nullValues: parsedNullValues.values,
    onInvalid,
  });
  const csvSqlConfigurationKey = JSON.stringify({ config: buildConfig(), nullValueOverflow: parsedNullValues.overflow });
  csvSqlConfigurationKeyRef.current = csvSqlConfigurationKey;

  useEffect(() => {
    requestGate.invalidateChannel("csv-sql-preview");
    setSqlPreviewText("");
  }, [csvSqlConfigurationKey, requestGate]);

  const invalidateCsvForSourceChange = () => {
    requestGate.advanceCsvConfiguration();
    ++csvRefreshGeneration.current;
    setInspect(null);
    clearCsvSchemaDependentState();
    setCsvRefreshPending(false);
  };

  const run = async (operation: string, fn: () => Promise<TransformResult>) => {
    // Button disabled state is rendered asynchronously. This ref closes the
    // same-tick double-click gap before two native dialogs/jobs can start.
    if (transformBusyRef.current || activeJob != null) return;
    transformBusyRef.current = true;
    const request = requestGate.begin("transform");
    const owner = beginOperation(operation, true);
    setBusy(true);
    workbenchBusyChangeRef.current?.(true);
    try {
      const r = await fn();
      if (requestGate.isCurrent(request) && r && r.outputPath) {
        onNotice(owner, `Wrote ${r.outputPath}`, r.note);
      }
    } catch (e: any) {
      if (requestGate.isCurrent(request)) {
        onError(owner, `${operation} failed`, String(e?.message ?? e));
      }
    } finally {
      completeOperation(owner);
      transformBusyRef.current = false;
      setBusy(false);
      workbenchBusyChangeRef.current?.(false);
    }
  };

  // CSV transforms
  const doDrop = () =>
    run("Drop CSV column", async () => {
      const keep = schema.map((_, i) => i).filter((i) => i !== dropCol);
      return FileService.CsvProjectViaDialog(fileId, requireCsvSourceGeneration(csvSourceGeneration, "CSV projection"), delim, keep);
    });
  const doAdd = () =>
    run("Add CSV column", async () => FileService.CsvAddColumnViaDialog(fileId, requireCsvSourceGeneration(csvSourceGeneration, "CSV add-column transform"), delim, schema.length, addVal));
  const doConvert = () =>
    run("Convert CSV to SQL", async () => FileService.CsvToSQLConfigViaDialog(fileId, requireCsvSourceGeneration(csvSourceGeneration, "CSV-to-SQL conversion"), buildConfig()));
  const redactCols: CsvRedactColumn[] = Object.entries(redactModes).filter(([, m]) => m && m !== "off").map(([i, m]) => ({ index: Number(i), mode: m }));
  const doRedact = () =>
    run("Redact CSV columns", async () => FileService.CsvRedactViaDialog(fileId, requireCsvSourceGeneration(csvSourceGeneration, "CSV redaction"), delim, hasHeader, redactCols, redactFixed));
  const doSqlPreview = async () => {
    const owner = beginOperation("Preview CSV as SQL");
    const sourceGeneration = csvSourceGenerationRef.current;
    const request = requestGate.begin("csv-sql-preview", {
      csvConfiguration: true,
      ...(sourceGeneration == null ? {} : { sourceGeneration }),
    });
    const configurationKey = csvSqlConfigurationKey;
    setSqlPreviewText("");
    try {
      const generation = requireCsvSourceGeneration(sourceGeneration, "CSV-to-SQL preview");
      const payload = await FileService.CsvToSQLConfigPreview(fileId, buildConfig());
      if (!requestGate.isCurrent(request, csvSourceGenerationRef.current) || configurationKey !== csvSqlConfigurationKeyRef.current) return;
      const result = normalizeCsvTextPreview(payload);
      if (result.generation !== generation) {
        const message = `CSV source changed from preview generation ${generation} to ${result.generation}. Refresh and try again.`;
        invalidateCsvForSourceChange();
        onError(owner, "Unable to preview CSV as SQL", message);
        return;
      }
      setSqlPreviewText(result.text);
    } catch (e: any) {
      if (requestGate.isCurrent(request, csvSourceGenerationRef.current) && configurationKey === csvSqlConfigurationKeyRef.current) {
        onError(owner, "Unable to preview CSV as SQL", String(e?.message ?? e));
      }
    } finally {
      completeOperation(owner);
    }
  };
  const doProfile = async () => {
    const owner = beginOperation("Profile CSV");
    const sourceGeneration = csvSourceGenerationRef.current;
    const request = requestGate.begin("csv-profile", {
      csvConfiguration: true,
      ...(sourceGeneration == null ? {} : { sourceGeneration }),
    });
    setProfile(null);
    try {
      const generation = requireCsvSourceGeneration(sourceGeneration, "CSV profile");
      const payload = await FileService.CsvProfile(fileId, delim, hasHeader);
      if (!requestGate.isCurrent(request, csvSourceGenerationRef.current)) return;
      const result = normalizeCsvProfile(payload);
      if (result.generation !== generation) {
        const message = `CSV source changed from preview generation ${generation} to ${result.generation}. Refresh and try again.`;
        invalidateCsvForSourceChange();
        onError(owner, "Unable to profile CSV", message);
        return;
      }
      setProfile(result);
    } catch (e: any) {
      if (requestGate.isCurrent(request, csvSourceGenerationRef.current)) {
        onError(owner, "Unable to profile CSV", String(e?.message ?? e));
      }
    } finally {
      completeOperation(owner);
    }
  };
  const needsValue = !(filterOp === "empty" || filterOp === "nonempty");
  const doFilter = () =>
    run("Filter CSV rows", async () => FileService.CsvFilterViaDialog(fileId, requireCsvSourceGeneration(csvSourceGeneration, "CSV filter"), delim, hasHeader, filterCol, filterOp, filterVal, filterNeg));
  const doDedupe = () =>
    run("Deduplicate CSV rows", async () => FileService.CsvDedupeViaDialog(fileId, requireCsvSourceGeneration(csvSourceGeneration, "CSV deduplication"), delim, hasHeader, dedupeKey));
  const doSampleCsv = () =>
    run("Sample CSV rows", async () => FileService.CsvSampleViaDialog(fileId, requireCsvSourceGeneration(csvSourceGeneration, "CSV sampling"), delim, hasHeader, sampleEvery));
  const doExportJsonl = () =>
    run("Export CSV as JSONL", async () => FileService.CsvExportJSONLViaDialog(fileId, requireCsvSourceGeneration(csvSourceGeneration, "CSV JSONL export"), delim, hasHeader, jsonlNumbers));
  const doCopyMarkdown = async () => {
    const owner = beginOperation("Copy CSV preview as Markdown");
    const sourceGeneration = csvSourceGenerationRef.current;
    const request = requestGate.begin("csv-markdown-preview", {
      csvConfiguration: true,
      ...(sourceGeneration == null ? {} : { sourceGeneration }),
    });
    try {
      const generation = requireCsvSourceGeneration(sourceGeneration, "CSV Markdown preview");
      const payload = await FileService.CsvMarkdownPreview(fileId, delim, hasHeader, 50);
      if (!requestGate.isCurrent(request, csvSourceGenerationRef.current)) return;
      const result = normalizeCsvTextPreview(payload);
      if (result.generation !== generation) {
        const message = `CSV source changed from preview generation ${generation} to ${result.generation}. Refresh and try again.`;
        invalidateCsvForSourceChange();
        onError(owner, "Unable to copy CSV preview as Markdown", message);
        return;
      }
      await navigator.clipboard.writeText(result.text);
      if (requestGate.isCurrent(request, csvSourceGenerationRef.current)) {
        onNotice(owner, "Copied preview as Markdown");
      }
    } catch (e: any) {
      if (requestGate.isCurrent(request, csvSourceGenerationRef.current)) {
        onError(owner, "Unable to copy CSV preview as Markdown", String(e?.message ?? e));
      }
    } finally {
      completeOperation(owner);
    }
  };

  // SQL tools
  const doAnalyze = async () => {
    if (analysisPending || activeJob != null) return;
    const request = requestGate.begin("sql-analyze");
    const owner = beginOperation("Analyze SQL dump", true);
    setAnalysisPending(true);
    try {
      const payload = await onAnalyze(fileId);
      if (!requestGate.isCurrent(request)) return;
      const s = normalizeSqlSummary(payload);
      onNotice(owner, `Found ${s.tables.length} tables`);
    } catch (e: any) {
      if (requestGate.isCurrent(request)) {
        onError(owner, "Unable to analyze SQL dump", String(e?.message ?? e));
      }
    } finally {
      completeOperation(owner);
      if (requestGate.isCurrent(request)) setAnalysisPending(false);
    }
  };
  const doExtract = (name: string) => run(`Extract SQL table ${name}`, async () => FileService.SqlExtractTableViaDialog(fileId, name));
  const doSchema = (name: string) => run(`Extract SQL schema ${name}`, async () => FileService.SqlExtractSchemaViaDialog(fileId, name));
  const doData = (name: string) => run(`Extract SQL data ${name}`, async () => FileService.SqlExtractDataViaDialog(fileId, name));
  const doSplit = () => run("Split SQL dump by table", async () => FileService.SqlSplitByTableViaDialog(fileId));
  const doSample = () => run("Create SQL sample fixture", async () => FileService.SqlSampleFixtureViaDialog(fileId, sampleRows));
  const doLint = async () => {
    const requestAnalysis = analysisRef.current;
    const request = requestGate.begin("sql-lint");
    const owner = beginOperation("Lint SQL dump");
    setLint(null);
    try {
      const payload = await FileService.SqlLint(fileId);
      if (!requestGate.isCurrent(request) || analysisRef.current !== requestAnalysis) return;
      setLint(normalizeSqlLint(payload));
    } catch (e: any) {
      if (requestGate.isCurrent(request) && analysisRef.current === requestAnalysis) {
        onError(owner, "Unable to lint SQL dump", String(e?.message ?? e));
      }
    } finally {
      completeOperation(owner);
    }
  };
  const doReplace = () => run(
    "Replace SQL text",
    async () => FileService.SqlReplaceViaDialog(fileId, find, repl, false, sqlReplaceCaseInsensitive, sqlReplaceWholeWord),
  );
  const updateSqlFind = (value: string) => {
    const bounded = boundedUtf8Text(value, SQL_FIND_INPUT_MAX_BYTES);
    setFind(bounded.value);
    setSqlFindInputLimited(bounded.truncated);
  };
  const updateSqlReplacement = (value: string) => {
    const bounded = boundedUtf8Text(value, SQL_REPLACEMENT_INPUT_MAX_BYTES);
    setRepl(bounded.value);
    setSqlReplacementInputLimited(bounded.truncated);
  };
  const doReshape = () => run("Reshape SQL inserts", async () => FileService.SqlReshapeInsertsViaDialog(fileId, reshapeMode, reshapeBatch));
  const doDiff = async () => {
    if (!diffTarget) return;
    const target = diffTarget;
    const request = requestGate.begin("sql-schema-diff");
    sqlDiffContextRef.current = contextKey;
    sqlDiffAnalysisRef.current = analysis;
    diffPendingRequestRef.current = request.requestEpoch;
    const owner = beginOperation("Compare SQL schemas");
    setDiff(null);
    setDiffPending(true);
    try {
      const payload = await FileService.SqlSchemaDiff(fileId, target);
      if (!requestGate.isCurrent(request)) return;
      const r = normalizeSqlSchemaDiff(payload);
      setDiff(r);
      const changes = r.addedTables.length + r.removedTables.length + r.changedTables.length;
      onNotice(owner, changes === 0 ? "Schemas are identical" : `${changes} table changes`);
    } catch (e: any) {
      if (requestGate.isCurrent(request)) {
        onError(owner, "Unable to compare SQL schemas", String(e?.message ?? e));
      }
    } finally {
      completeOperation(owner);
      if (diffPendingRequestRef.current === request.requestEpoch) {
        diffPendingRequestRef.current = null;
        setDiffPending(false);
      }
    }
  };
  const sqlOthers = otherFiles.filter((o) => ["sql"].includes(o.detected.toLowerCase()));

  useEffect(() => {
    if (!diffTarget || sqlOthers.some((file) => file.id === diffTarget)) return;
    requestGate.invalidateChannel("sql-schema-diff");
    setDiffTarget("");
    setDiff(null);
    sqlDiffContextRef.current = "";
    sqlDiffAnalysisRef.current = null;
    diffPendingRequestRef.current = null;
    setDiffPending(false);
  }, [diffTarget, otherFiles, requestGate]);

  const onDiffTargetChange = (target: string) => {
    requestGate.invalidateChannel("sql-schema-diff");
    setDiffTarget(target);
    setDiff(null);
  };

  const activeInspect = csvStateCurrent ? inspect : null;
  const activeSchema = csvStateCurrent ? schema : [];
  const activePreview = csvStateCurrent ? preview : null;
  const activeCols = csvStateCurrent ? cols : [];
  const activeProfile = csvStateCurrent ? profile : null;
  const candidateDelimiters = (activeInspect?.candidates ?? [])
    .filter((candidate) => isValidCsvDelimiter(candidate.delimiter))
    .map((candidate) => ({
      value: candidate.delimiter,
      label: `${candidate.name || JSON.stringify(candidate.delimiter)} - ${candidate.columns} cols, score ${candidate.score.toFixed(2)}`,
    }));
  const delims = [...candidateDelimiters, ...DELIMS]
    .filter((option, index, all) => all.findIndex((other) => other.value === option.value) === index);
  if (!delims.some((option) => option.value === delim)) {
    delims.unshift({ value: delim, label: `Configured (${JSON.stringify(delim)})` });
  }
  const csvWarnings = Array.from(new Set([
    ...(activeInspect?.warnings ?? []),
    ...(csvStateCurrent ? schemaWarnings : []),
    ...(activePreview?.warnings ?? []),
  ]));
  const renderedCsvWarnings = csvWarnings.slice(0, TOOLS_CSV_WARNING_DOM_LIMIT);
  const csvWarningsOmitted = csvWarnings.length - renderedCsvWarnings.length;
  const typeOptions = (t: string) => (SQL_TYPES.includes(t) ? SQL_TYPES : [t, ...SQL_TYPES]);
  const selectedCount = activeCols.filter((c) => c.include).length;
  const renderedSchema = activeSchema.slice(0, TOOLS_CSV_COLUMN_DOM_LIMIT);
  const renderedCols = activeCols.slice(0, TOOLS_CSV_COLUMN_DOM_LIMIT);
  const schemaColumnsOmitted = Math.max(activeSchema.length, activeCols.length) - Math.max(renderedSchema.length, renderedCols.length);
  const previewColumnCount = activePreview == null
    ? 0
    : Math.max(activePreview.header.length, activePreview.rows.reduce((largest, row) => Math.max(largest, row.length), 0));
  const previewColumnsOmitted = Math.max(0, previewColumnCount - TOOLS_CSV_COLUMN_DOM_LIMIT);
  const profileColumnsOmitted = Math.max(0, (activeProfile?.columns.length ?? 0) - TOOLS_CSV_COLUMN_DOM_LIMIT);

  return (
    <aside className="q-tools" aria-labelledby="q-tools-title">
      <div className="q-tools-head">
        <h2 id="q-tools-title" className="q-tools-title">
          {isCsv ? "CSV tools" : isSql ? "SQL tools" : "Data tools unavailable"}
        </h2>
        <button type="button" className="q-icon" aria-label="Close data tools" title="Close data tools" disabled={toolBusy} onClick={onClose}>×</button>
      </div>
      <div className="q-tools-body">
        {isCsv ? (
          <CsvToolsPanel
            {...{
              delim, delims, onDelimChange, activeInspect, dialectOrigin: dialectRef.current.origin, hasHeader,
              onHeaderChange, currentCsvRefreshPending, csvWarnings, renderedCsvWarnings, csvWarningsOmitted,
              tableName, setTableName, selectedCount, activeCols, renderedCols, setCol, includeCreate,
              setIncludeCreate, typeOptions, schemaColumnsOmitted, insertMode, setInsertMode, batchSize,
              setBatchSize, nullValue, setNullValue, parsedNullValues, onInvalid, setOnInvalid,
              csvSqlTransformDisabled, doSqlPreview, doConvert, sqlPreviewText, activePreview,
              previewColumnsOmitted, dropCol, setDropCol, renderedSchema, csvTransformDisabled, activeSchema,
              doDrop, addVal, setAddVal, doAdd, redactModes, setRedactModes, redactFixed, setRedactFixed,
              redactCols, doRedact, filterCol, setFilterCol, filterOp, setFilterOp, needsValue, filterVal,
              setFilterVal, filterNeg, setFilterNeg, doFilter, dedupeKey, setDedupeKey, doDedupe,
              sampleEvery, setSampleEvery, doSampleCsv, jsonlNumbers, setJsonlNumbers, doExportJsonl,
              doCopyMarkdown, doProfile, activeProfile, profileColumnsOmitted,
            }}
          />
        ) : isSql ? (
          <SqlToolsPanel
            {...{
              toolBusy, doAnalyze, analysisJob, analysisPending, sqlSummary, onCancelJob, doSplit, doSchema,
              doSample, sampleRows, setSampleRows, doLint, lint, sqlTableFilter, setSqlTableFilter,
              filteredSqlTables, visibleSqlTables, doExtract, doData, visibleSqlTablePage, sqlTablePageCount,
              setSqlTablePage, sqlReplaceInputInfo, find, updateSqlFind, repl, updateSqlReplacement,
              sqlReplaceCaseInsensitive, setSqlReplaceCaseInsensitive, sqlReplaceWholeWord,
              setSqlReplaceWholeWord, doReplace, reshapeMode, setReshapeMode, reshapeBatch, setReshapeBatch,
              doReshape, sqlOthers, diffTarget, onDiffTargetChange, doDiff, visibleDiff,
            }}
          />
        ) : (
          <div className="q-tools-unsupported" role="status">
            Data tools are available only for files detected as CSV, TSV, or SQL. No operation can run for this file type.
          </div>
        )}
      </div>
    </aside>
  );
}
