import { lazy, Suspense, useCallback, useEffect, useEffectEvent, useLayoutEffect, useMemo, useReducer, useRef, useState } from "react";
import { Events } from "@wailsio/runtime";
import { AppLifecycle, FileService } from "../bindings/github.com/quarry/quarry-wails3";
import { normalizeSqlSummary } from "./api/bridgePayloads";
import type { NormalizedSqlSummaryResult } from "./api/bridgePayloads";
import { normalizeSurfaceForFile } from "./app/activeSurface";
import { EditPreparationService, FileStateService } from "./app/bridgeServices";
import { formatBuildInfo } from "./app/buildInfo";
import EmptyWorkspace from "./app/EmptyWorkspace";
import JobBar from "./app/JobBar";
import { initialLazyPanelEpochs, retryLazyPanelEpoch } from "./app/lazyPanels";
import type { MenuDef } from "./app/MenuBar";
import { normalizeNativeDrop } from "./app/nativeDrop";
import NotificationBanner from "./app/NotificationBanner";
import PanelErrorBoundary from "./app/PanelErrorBoundary";
import { RequestGenerationGate } from "./lib/requests/requestGeneration";
import type { ActiveRequestToken, FileRequestToken } from "./lib/requests/requestGeneration";
import Sidebar from "./app/Sidebar";
import { cacheSqlAnalysis } from "./state/sqlAnalysisCache";
import StatusBar from "./app/StatusBar";
import TopBar from "./app/TopBar";
import { useBackendJobs } from "./app/useBackendJobs";
import { useModalFocus } from "./app/useModalFocus";
import { useOperationNotifications } from "./app/useOperationNotifications";
import { buildWorkbenchCommands, buildWorkbenchMenus, tableJumpCommands } from "./app/workbenchMenus";
import type { WorkbenchMenuActions, WorkbenchMenuState } from "./app/workbenchMenus";
import type {
  ActiveInteractiveSearch,
  FileStateResult,
  LineResolution,
  PendingTabCloseFocus,
  SearchContext,
  SearchResultsSession,
  StagedEditData,
  Tab,
  TabEditState,
} from "./app/workbenchTypes";
import {
  browserLocalStorage,
  clearWorkspacePathData,
  commitWorkspacePreferences,
  loadLocalSettings,
  nextRecentPaths,
  normalizeBookmarks,
  persistBookmarks,
  persistRecentPaths,
  persistSessionPaths,
  saveByteOffsets,
  saveTheme,
} from "./app/workspacePrivacy";
import type { QuarryTheme, StoredBookmarks, WorkspacePreferences } from "./app/workspacePrivacy";
import { BookmarksPanel } from "./features/bookmarks";
import {
  CloseReviewDialog,
  closeBackendSession,
  resolveApplicationClose,
  resolveTabForClose,
  UnsavedChangesDialog,
} from "./features/close-safety";
import type { CloseChoice, CloseDecisionContext, CloseScope } from "./features/close-safety";
import { loadCsvGrid } from "./features/csv";
import { loadDiffView, StagedEditsPanel } from "./features/diff";
import { loadQuarryEditor } from "./features/editor";
import type { QuarryEditor, FileMetaData, StagingStateData, WindowStatus } from "./features/editor";
import { LoadingHelpDialog, loadHelp } from "./features/help";
import { loadHexView } from "./features/hex";
import { CommandPalette } from "./features/palette";
import type { Command } from "./features/palette";
import {
  FindBar,
  GOTO_POSITION_INPUT_MAX_CODE_UNITS,
  GotoBar,
  presentSearchPage,
  SearchResults,
  searchInputLimitMessage,
} from "./features/search";
import { loadTools } from "./features/tools";
import { XRay, xrayRegionsFromAnalysis } from "./features/xray";
import type { XRayRegion } from "./features/xray";
import { modalBackgroundAttributes } from "./lib/a11y/accessibilityNavigation";
import { mergeCsvDetection } from "./lib/csv/csvDialect";
import type { CsvDialect } from "./lib/csv/csvDialect";
import { fmtBytes } from "./lib/format/displayText";
import { MAX_OPEN_FILE_SESSIONS } from "./lib/limits/productLimits";
import {
  isBoundedSourcePathInput,
  SOURCE_PATH_INPUT_MAX_CODE_UNITS,
} from "./lib/limits/sourcePathInput";
import {
  boundedUtf8Text,
  SEARCH_PLAIN_INPUT_MAX_BYTES,
  SEARCH_REGEX_INPUT_MAX_BYTES,
} from "./lib/limits/textInputLimits";
import { isSQLAnalysisJob } from "./state/jobState";
import type { NotificationOwner } from "./state/notificationState";
import "./styles/quarry.css";

function App() {
  const hostRef = useRef<HTMLDivElement>(null);
  const editorRef = useRef<QuarryEditor | null>(null);
  const editorReadyRef = useRef<Promise<QuarryEditor> | null>(null);
  const [storage] = useState(() => browserLocalStorage());
  const [initialSettings] = useState(() => loadLocalSettings(storage));
  const [lazyPanelEpochs, retryLazyPanel] = useReducer(retryLazyPanelEpoch, initialLazyPanelEpochs);
  // A new lazy component object owns a new loader promise. Merely remounting
  // the same React.lazy object cannot recover from a cached import rejection.
  const Tools = useMemo(() => lazy(loadTools), [lazyPanelEpochs.tools]);
  const CsvGrid = useMemo(() => lazy(loadCsvGrid), [lazyPanelEpochs.csv]);
  const HexView = useMemo(() => lazy(loadHexView), [lazyPanelEpochs.hex]);
  const DiffView = useMemo(() => lazy(loadDiffView), [lazyPanelEpochs.diff]);
  const Help = useMemo(() => lazy(loadHelp), [lazyPanelEpochs.help]);

  const [tabs, setTabs] = useState<Tab[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [status, setStatus] = useState<WindowStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [path, setPath] = useState("");
  const [pathInputInfo, setPathInputInfo] = useState("");

  const [searchOpen, setSearchOpen] = useState(false);
  const [gotoOpen, setGotoOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [regex, setRegex] = useState(false);
  const [caseSensitive, setCaseSensitive] = useState(false);
  const [wholeWord, setWholeWord] = useState(false);
  const [searching, setSearching] = useState(false);
  const [activeSearchRequestId, setActiveSearchRequestId] = useState<string | null>(null);
  const [searchInfo, setSearchInfo] = useState("");
  const [results, setResults] = useState<{ offset: number; length: number; line: number; preview: string }[] | null>(null);
  const [resultsInfo, setResultsInfo] = useState("");
  const [gotoValue, setGotoValue] = useState("");
  const lastMatch = useRef<number | null>(null);

  const [editMode, setEditMode] = useState(false);
  const [tabEditStates, setTabEditStates] = useState<Record<string, TabEditState>>({});
  const [diffOpen, setDiffOpen] = useState(false);
  const [diffMode, setDiffMode] = useState<"list" | "side">("list");
  const [stagedEdits, setStagedEdits] = useState<StagedEditData[]>([]);
  const [toolsOpen, setToolsOpen] = useState(false);
  const [gridView, setGridView] = useState(false);
  const [hexView, setHexView] = useState(false);
  const [csvDialects, setCsvDialects] = useState<Record<string, CsvDialect>>({});
  // RefreshFile keeps the backend file ID stable while replacing every
  // generation-bound view of the source. Track that transition explicitly so
  // React panels cannot retain state merely because the file ID/type did not
  // change (for example, after a same-size external rewrite).
  const [sourceRefreshEpochs, setSourceRefreshEpochs] = useState<Record<string, number>>({});
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const {
    paletteOpen,
    helpOpen,
    paletteReturnFocusRef,
    helpReturnFocusRef,
    openCommandPalette,
    closeCommandPalette,
    openHelp,
    closeHelp,
  } = useModalFocus();
  const [analyses, setAnalyses] = useState<Record<string, NormalizedSqlSummaryResult>>({});
  const [xrayOn, setXrayOn] = useState(true);
  const [theme, setTheme] = useState<QuarryTheme>(initialSettings.theme);
  // Byte-offset gutter is opt-in: most users only need line numbers. "1" = shown.
  const [showByteOffsets, setShowByteOffsets] = useState<boolean>(initialSettings.showByteOffsets);
  const [workspacePreferences, setWorkspacePreferences] = useState<WorkspacePreferences>(initialSettings.workspace);
  const [recent, setRecent] = useState<string[]>(initialSettings.recentPaths);
  const restoredRef = useRef(false);
  const [bookmarks, setBookmarks] = useState<StoredBookmarks>(initialSettings.bookmarks);
  const [bookmarksOpen, setBookmarksOpen] = useState(false);
  const [following, setFollowing] = useState(false);
  // RefreshFile can replace the backend generation before the shared editor
  // has successfully loaded its new window. Keep that committed-but-unsynced
  // state outside the follow effect so turning follow off cannot discard it.
  const [pendingSourceSyncEpoch, bumpPendingSourceSyncEpoch] = useReducer((value: number) => value + 1, 0);
  const [closeDecision, setCloseDecision] = useState<CloseDecisionContext | null>(null);
  const [closeReview, setCloseReview] = useState<CloseScope | null>(null);

  const activeIdRef = useRef<string | null>(null);
  const editorFileIdRef = useRef<string | null>(null);
  const tabsRef = useRef<Tab[]>([]);
  const tabEditStatesRef = useRef<Record<string, TabEditState>>({});
  const busyRef = useRef(false);
  const operationBusyGenerationRef = useRef(0);
  const editModeRef = useRef(false);
  const closeFlowRef = useRef(false);
  const tabTransitionRef = useRef(false);
  const diffOpenRef = useRef(false);
  const requestGateRef = useRef(new RequestGenerationGate());
  const resultsRequestRef = useRef<SearchResultsSession | null>(null);
  const activeSearchRef = useRef<ActiveInteractiveSearch | null>(null);
  const statusRef = useRef<WindowStatus | null>(null);
  const sourceRefreshEpochsRef = useRef<Record<string, number>>({});
  const pendingSourceRefreshMetaRef = useRef(new Map<string, FileMetaData>());
  const tabPositionsRef = useRef<Record<string, number>>({});
  const tabStatusesRef = useRef<Record<string, WindowStatus>>({});
  const preparedEditFilesRef = useRef<Set<string>>(new Set());
  const csvDialectsRef = useRef<Record<string, CsvDialect>>({});
  const previousSurfaceFileRef = useRef<string | null>(null);
  const searchConfigRef = useRef({ query, regex, caseSensitive, wholeWord });
  const closeDecisionResolverRef = useRef<((choice: CloseChoice) => void) | null>(null);
  const closeTabRef = useRef<(fileId: string) => Promise<void>>(async () => {});
  const requestApplicationCloseRef = useRef<() => Promise<void>>(async () => {});
  const pendingTabCloseFocusRef = useRef<PendingTabCloseFocus | null>(null);
  const pendingApplicationCloseFocusRef = useRef<HTMLElement | null>(null);
  const closeReviewDialogRef = useRef<HTMLElement | null>(null);
  const nativeDropQueueRef = useRef<Promise<void>>(Promise.resolve());
  const workspacePreferencesRef = useRef(workspacePreferences);
  activeIdRef.current = activeId;
  tabsRef.current = tabs;
  busyRef.current = busy;
  editModeRef.current = editMode;
  diffOpenRef.current = diffOpen;
  workspacePreferencesRef.current = workspacePreferences;
  searchConfigRef.current = { query, regex, caseSensitive, wholeWord };
  const notifications = useOperationNotifications({ activeIdRef, editorFileIdRef });
  const {
    notificationState,
    applyNotificationAction,
    beginOperation,
    finishOperation,
    publishOperation,
    notifyInstant,
    copyNotificationDetails,
  } = notifications;
  const { job, jobRef, cancelJob, cancelJobAndWait } = useBackendJobs({
    notifications,
    activeIdRef,
    editorFileIdRef,
    tabsRef,
  });

  useLayoutEffect(() => {
    if (closeReview !== null && closeDecision === null) {
      closeReviewDialogRef.current?.focus({ preventScroll: true });
      return;
    }
    if (closeReview !== null || closeDecision !== null) return;
    const applicationInvoker = pendingApplicationCloseFocusRef.current;
    if (applicationInvoker) {
      pendingApplicationCloseFocusRef.current = null;
      if (applicationInvoker.isConnected) applicationInvoker.focus({ preventScroll: true });
      return;
    }
    const pending = pendingTabCloseFocusRef.current;
    if (!pending) return;
    pendingTabCloseFocusRef.current = null;

    const app = (hostRef.current?.closest(".q-app") as HTMLElement | null) ?? document.body;
    const closeButtonFor = (fileId: string) => Array.from(
      app.querySelectorAll<HTMLButtonElement>("button.q-sb-close[data-file-id]"),
    ).find((button) => button.dataset.fileId === fileId);

    if (pending.outcome === "retained") {
      const target = pending.invoker.isConnected ? pending.invoker : closeButtonFor(pending.fileId);
      target?.focus({ preventScroll: true });
      return;
    }

    if (pending.replacementFileId) {
      const replacement = closeButtonFor(pending.replacementFileId);
      if (replacement) {
        replacement.focus({ preventScroll: true });
        return;
      }
    }

    if (tabs.length > 0) {
      const editorTarget = hostRef.current?.querySelector<HTMLElement>('.cm-content[contenteditable="true"]')
        ?? hostRef.current;
      editorTarget?.focus({ preventScroll: true });
      return;
    }
    app.querySelector<HTMLButtonElement>("button.q-empty-open")?.focus({ preventScroll: true });
  }, [closeDecision, closeReview, sidebarCollapsed, tabs]);

  const isActiveRequest = (request: ActiveRequestToken): boolean =>
    requestGateRef.current.isActive(request, activeIdRef.current, editorFileIdRef.current);

  const isActiveContext = (fileId: string, activeEpoch: number): boolean =>
    requestGateRef.current.isActiveContext(
      { fileId, activeEpoch },
      activeIdRef.current,
      editorFileIdRef.current,
    );

  const isOpenSessionResponse = (request: FileRequestToken): boolean =>
    requestGateRef.current.isLatest(request)
    && tabsRef.current.some((tab) => tab.fileId === request.fileId);

  const recordEditorStatus = (next: WindowStatus | null) => {
    if (!next) {
      statusRef.current = null;
      setStatus(null);
      return;
    }
    if (!tabsRef.current.some((tab) => tab.fileId === next.fileId)) return;
    const position = Number.isSafeInteger(next.positionByte) && next.positionByte >= 0
      ? next.positionByte
      : next.startByte;
    const ownedStatus = position === next.positionByte ? next : { ...next, positionByte: position };
    tabPositionsRef.current[next.fileId] = position;
    tabStatusesRef.current[next.fileId] = ownedStatus;
    if (activeIdRef.current === next.fileId && editorFileIdRef.current === next.fileId) {
      statusRef.current = ownedStatus;
      setStatus(ownedStatus);
    }
  };

  const persistOwnedPosition = () => {
    const owner = editorFileIdRef.current;
    const current = statusRef.current;
    if (owner && current?.fileId === owner) {
      tabPositionsRef.current[owner] = current.positionByte;
    }
  };

  const searchContextFor = (fileId: string): SearchContext => ({
    fileId,
    query: searchConfigRef.current.query,
    regex: searchConfigRef.current.regex,
    caseSensitive: searchConfigRef.current.caseSensitive,
    wholeWord: searchConfigRef.current.wholeWord,
  });

  const sameSearchContext = (left: SearchContext, right: SearchContext): boolean =>
    left.fileId === right.fileId
    && left.query === right.query
    && left.regex === right.regex
    && left.caseSensitive === right.caseSensitive
    && left.wholeWord === right.wholeWord;

  const isCurrentSearchContext = (context: SearchContext): boolean =>
    activeIdRef.current === context.fileId
    && editorFileIdRef.current === context.fileId
    && sameSearchContext(context, searchContextFor(context.fileId));

  const isCurrentResultsSession = (session: SearchResultsSession): boolean =>
    resultsRequestRef.current === session
    && isActiveRequest(session.request)
    && isCurrentSearchContext(session.context);

  const currentSearchOrigin = (fileId: string, fallback: number): number => {
    const current = statusRef.current;
    if (current?.fileId === fileId && editorFileIdRef.current === fileId) return current.positionByte;
    return tabPositionsRef.current[fileId] ?? fallback;
  };

  const cancelSearchRequest = (requestId: string) => {
    void FileService.CancelSearch(requestId).catch((cause: unknown) => {
      const message = cause instanceof Error ? cause.message : String(cause);
      console.error("Unable to cancel interactive search", message.slice(0, 600));
    });
  };

  const cancelBackendSearch = (): boolean => {
    const active = activeSearchRef.current;
    if (!active) return false;
    activeSearchRef.current = null;
    setActiveSearchRequestId(null);
    cancelSearchRequest(active.requestId);
    return true;
  };

  const invalidateSearch = () => {
    cancelBackendSearch();
    requestGateRef.current.invalidateChannel("search");
    resultsRequestRef.current = null;
    lastMatch.current = null;
    setSearching(false);
    setSearchInfo("");
    setResults(null);
    setResultsInfo("");
  };

  const updateSearchQuery = (value: string) => {
    const bounded = boundedUtf8Text(
      value,
      regex ? SEARCH_REGEX_INPUT_MAX_BYTES : SEARCH_PLAIN_INPUT_MAX_BYTES,
    );
    invalidateSearch();
    setQuery(bounded.value);
    if (bounded.truncated) setSearchInfo(searchInputLimitMessage(regex));
  };

  const toggleSearchRegex = () => {
    const nextRegex = !regex;
    const bounded = boundedUtf8Text(
      query,
      nextRegex ? SEARCH_REGEX_INPUT_MAX_BYTES : SEARCH_PLAIN_INPUT_MAX_BYTES,
    );
    invalidateSearch();
    setRegex(nextRegex);
    if (bounded.value !== query) setQuery(bounded.value);
    if (bounded.truncated) setSearchInfo(searchInputLimitMessage(nextRegex));
  };

  const invalidateActiveRequests = (clearDiff = true) => {
    cancelBackendSearch();
    requestGateRef.current.invalidateActive();
    resultsRequestRef.current = null;
    lastMatch.current = null;
    setSearching(false);
    setSearchInfo("");
    setResults(null);
    setResultsInfo("");
    if (clearDiff) setStagedEdits([]);
  };

  const invalidateRefreshedSource = (fileId: string) => {
    // If this is still the attached file, prevent any request started against
    // the pre-refresh backend generation from committing after RefreshFile.
    // A tab switch already invalidates that ownership, so do not disturb work
    // for a different active file when a late refresh finishes.
    if (activeIdRef.current === fileId && editorFileIdRef.current === fileId) {
      invalidateActiveRequests();
    }

    setAnalyses((previous) => {
      if (!(fileId in previous)) return previous;
      const next = { ...previous };
      delete next[fileId];
      return next;
    });

    // Detector-owned CSV configuration belongs to the replaced generation.
    // Preserve only an explicit user override; otherwise the remounted grid
    // and Tools panel must inspect the refreshed source again.
    if (csvDialectsRef.current[fileId]?.origin === "detected") {
      const nextDialects = { ...csvDialectsRef.current };
      delete nextDialects[fileId];
      csvDialectsRef.current = nextDialects;
      setCsvDialects(nextDialects);
    }

    const nextEpoch = (sourceRefreshEpochsRef.current[fileId] ?? 0) + 1;
    const nextEpochs = { ...sourceRefreshEpochsRef.current, [fileId]: nextEpoch };
    sourceRefreshEpochsRef.current = nextEpochs;
    setSourceRefreshEpochs(nextEpochs);
  };

  const rememberPendingSourceRefresh = (meta: FileMetaData) => {
    pendingSourceRefreshMetaRef.current.set(meta.fileId, meta);
    bumpPendingSourceSyncEpoch();
  };

  const completePendingSourceRefresh = (fileId: string, expected: FileMetaData) => {
    // A late renderer completion must not clear a newer committed replacement
    // for the same stable file ID.
    if (pendingSourceRefreshMetaRef.current.get(fileId) !== expected) return;
    pendingSourceRefreshMetaRef.current.delete(fileId);
    bumpPendingSourceSyncEpoch();
  };

  const setOperationBusy = (value: boolean): number => {
    // Close requests arrive through a native event and can race React's next
    // render. Keep the synchronous ref authoritative as soon as an operation
    // starts, including while a native file dialog is opening.
    const generation = ++operationBusyGenerationRef.current;
    busyRef.current = value;
    setBusy(value);
    return generation;
  };

  const releaseOwnedOperationBusy = (generation: number) => {
    // A stale background continuation must never clear a later operation's
    // reservation. Ordinary UI operations remain serialized by busyRef; this
    // token is for background follow work that began between two awaits.
    if (operationBusyGenerationRef.current === generation) setOperationBusy(false);
  };

  const updateTabEditState = (fileId: string, patch: Partial<TabEditState>) => {
    if (!fileId) return;
    const previous = tabEditStatesRef.current[fileId] ?? { dirty: false, staging: null };
    const next = {
      ...tabEditStatesRef.current,
      [fileId]: { ...previous, ...patch },
    };
    tabEditStatesRef.current = next;
    setTabEditStates(next);
  };

  const forgetTabEditState = (fileId: string) => {
    requestGateRef.current.forgetFile("staging", fileId);
    if (!(fileId in tabEditStatesRef.current)) return;
    const next = { ...tabEditStatesRef.current };
    delete next[fileId];
    tabEditStatesRef.current = next;
    setTabEditStates(next);
  };

  const updateCsvDialect = (fileId: string, proposed: CsvDialect) => {
    if (!fileId) return;
    const current = csvDialectsRef.current[fileId];
    const effective = proposed.origin === "detected"
      ? mergeCsvDetection(current, proposed)
      : proposed;
    if (
      current?.delimiter === effective.delimiter
      && current.hasHeader === effective.hasHeader
      && current.origin === effective.origin
    ) return;
    const next = { ...csvDialectsRef.current, [fileId]: effective };
    csvDialectsRef.current = next;
    setCsvDialects(next);
    if (activeIdRef.current === fileId && editorFileIdRef.current === fileId) {
      editorRef.current?.setCsvDelimiter?.(fileId, effective.delimiter);
    }
  };

  const forgetCsvDialect = (fileId: string) => {
    if (!(fileId in csvDialectsRef.current)) return;
    const next = { ...csvDialectsRef.current };
    delete next[fileId];
    csvDialectsRef.current = next;
    setCsvDialects(next);
  };

  useEffect(() => {
    if (!hostRef.current) return;
    let cancelled = false;
    let ed: QuarryEditor | null = null;
    const initialTheme = initialSettings.theme;
    const initialBytes = initialSettings.showByteOffsets;
    const host = hostRef.current;
    const ready = loadQuarryEditor().then(({ QuarryEditor: Editor }) => {
      if (cancelled) throw new Error("editor initialization was cancelled");
      const instance = new Editor(host, {
        onStatus: recordEditorStatus,
        onDirty: (value) => {
          const fileId = editorFileIdRef.current;
          if (fileId) updateTabEditState(fileId, { dirty: value });
        },
        onStaging: (value) => {
          const fileId = editorFileIdRef.current;
          if (fileId) updateTabEditState(fileId, { staging: value });
        },
        onMode: (on) => {
          editModeRef.current = on;
          setEditMode(on);
        },
        onError: (value) => {
          const fileId = editorFileIdRef.current ?? undefined;
          const activeTab = tabsRef.current.find((tab) => tab.fileId === fileId);
          notifyInstant("Editor", {
            severity: "error",
            message: String((value as { message?: unknown })?.message ?? value),
          }, { fileId, path: activeTab?.meta.path });
        },
      }, initialTheme, initialBytes);
      ed = instance;
      editorRef.current = instance;
      return instance;
    });
    editorReadyRef.current = ready;
    void ready.catch((cause: unknown) => {
      if (!cancelled) notifyInstant("Initialize editor", {
        severity: "error",
        message: "Unable to initialise the editor",
        details: cause instanceof Error ? cause.message : String(cause),
      });
    });
    const blockEditorInputDuringClose = (e: Event) => {
      if (!closeFlowRef.current) return;
      const dialog = document.querySelector(".q-close-dialog");
      if (dialog && e.target instanceof Node && dialog.contains(e.target)) return;
      e.preventDefault();
      e.stopImmediatePropagation();
    };
    const onKey = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey;
      if (closeFlowRef.current && (mod || e.key === "F1")) {
        e.preventDefault();
        return;
      }
      if (mod && e.key.toLowerCase() === "o") {
        e.preventDefault();
        void openViaDialog();
      } else if (mod && e.key.toLowerCase() === "f") {
        e.preventDefault();
        if (!activeIdRef.current) return;
        requestGateRef.current.invalidateChannel("goto");
        setGotoOpen(false);
        setSearchOpen(true);
      } else if (mod && e.key.toLowerCase() === "g") {
        e.preventDefault();
        if (!activeIdRef.current) return;
        invalidateSearch();
        requestGateRef.current.invalidateChannel("goto");
        setGotoOpen(true);
      } else if (mod && e.key.toLowerCase() === "b") {
        e.preventDefault();
        setSidebarCollapsed((v) => !v);
      } else if (mod && e.key.toLowerCase() === "w") {
        if (activeIdRef.current) {
          e.preventDefault();
          void closeTabRef.current(activeIdRef.current);
        }
      } else if (mod && e.key.toLowerCase() === "p") {
        e.preventDefault();
        openCommandPalette();
      } else if (e.key === "F1") {
        e.preventDefault();
        openHelp();
      } else if (e.key === "Escape") {
        invalidateSearch();
        requestGateRef.current.invalidateChannel("goto");
        setSearchOpen(false);
        setGotoOpen(false);
        closeCommandPalette();
        closeHelp();
      }
    };
    window.addEventListener("keydown", blockEditorInputDuringClose, true);
    window.addEventListener("beforeinput", blockEditorInputDuringClose, true);
    window.addEventListener("keydown", onKey);
    return () => {
      cancelled = true;
      window.removeEventListener("keydown", blockEditorInputDuringClose, true);
      window.removeEventListener("beforeinput", blockEditorInputDuringClose, true);
      window.removeEventListener("keydown", onKey);
      ed?.destroy();
      editorRef.current = null;
      if (editorReadyRef.current === ready) editorReadyRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Apply the theme to the document root + editor whenever it changes.
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    saveTheme(storage, theme);
    editorRef.current?.setTheme(theme);
  }, [storage, theme]);

  const toggleTheme = () => setTheme((t) => (t === "light" ? "dark" : "light"));

  const showAbout = useCallback(async () => {
    const owner = beginOperation("Read build information");
    try {
      publishOperation(owner, { severity: "info", message: formatBuildInfo(await FileService.GetBuildInfo()) });
    } catch (cause: unknown) {
      const message = cause instanceof Error ? cause.message : String(cause);
      publishOperation(owner, {
        severity: "error",
        message: "Unable to read build information",
        details: message,
      });
    } finally {
      finishOperation(owner);
    }
  }, []);

  // Show/hide the per-line byte-offset gutter (persisted).
  useEffect(() => {
    saveByteOffsets(storage, showByteOffsets);
    editorRef.current?.setShowByteOffsets(showByteOffsets);
  }, [showByteOffsets, storage]);

  // Tail/follow uses a non-overlapping poll. Size, mtime, and retained-handle
  // identity detect append, truncate, and rename/recreate rotation. State is
  // advanced only after a successful refresh so transient failures retry.
  useEffect(() => {
    if (!following) return;
    const id = activeId;
    if (!id) return;
    let lastState: FileStateResult | null = null;
    let stop = false;
    let timer: number | null = null;
    let degraded = false;
    let owner: NotificationOwner | null = null;
    const nextOwner = () => beginOperation("Follow file", {
      fileId: id,
      path: tabsRef.current.find((tab) => tab.fileId === id)?.meta.path,
    });
    const schedule = () => {
      if (!stop) timer = window.setTimeout(() => void tick(), 1500);
    };
    const tick = async () => {
      if (stop) return;
      if (editModeRef.current || busyRef.current || closeFlowRef.current || tabTransitionRef.current) {
        schedule();
        return;
      }
      try {
        const state = await FileStateService.FileState(id);
        const tabSize = tabsRef.current.find((t) => t.fileId === id)?.meta.size ?? 0;
        const changed = pendingSourceRefreshMetaRef.current.has(id)
          || !state.sameOpenedFile
          || state.changedFromOpen
          || state.size !== (lastState?.size ?? tabSize)
          || (lastState != null && state.modTimeNanos !== lastState.modTimeNanos);
        if (changed) {
          // FileState awaited outside the global busy state. Recheck every
          // transition guard, then reserve synchronously before RefreshFile so
          // edit/tab/close operations cannot overlap the generation commit.
          if (
            stop
            || editModeRef.current
            || busyRef.current
            || closeFlowRef.current
            || tabTransitionRef.current
            || activeIdRef.current !== id
            || editorFileIdRef.current !== id
          ) return;
          const busyGeneration = setOperationBusy(true);
          try {
            let m = pendingSourceRefreshMetaRef.current.get(id) ?? null;
            if (m == null) {
              m = (await FileService.RefreshFile(id)) as FileMetaData;
              // A fulfilled RefreshFile is authoritative even when it reports
              // a bounded warning about closing the replaced session.
              // Invalidate generation-owned results before metadata,
              // navigation, or notice work so no old completion can commit.
              invalidateRefreshedSource(id);
              preparedEditFilesRef.current.delete(id);
              if (m.fileId !== id) {
                throw new Error(`refresh response file mismatch: expected ${id}, received ${m.fileId || "empty file ID"}`);
              }
              rememberPendingSourceRefresh(m);
              const currentTabs = tabsRef.current;
              if (currentTabs.some((tab) => tab.fileId === id)) {
                const nextTabs = currentTabs.map((tab) => (tab.fileId === id ? { ...tab, meta: m! } : tab));
                tabsRef.current = nextTabs;
                setTabs(nextTabs);
              }
              const refreshWarning = typeof m.refreshWarning === "string" ? m.refreshWarning.trim() : "";
              if (refreshWarning) {
                const warningOwner = nextOwner();
                publishOperation(warningOwner, {
                  severity: "warning",
                  message: "File refreshed with a session-cleanup warning",
                  details: refreshWarning,
                });
                finishOperation(warningOwner);
              }
            }
            const editor = editorRef.current;
            if (!editor || editModeRef.current || activeIdRef.current !== id || editorFileIdRef.current !== id) {
              throw new Error("refreshed source no longer owns the attached read-only editor");
            }
            await editor.refreshSource(m, csvDialectsRef.current[id]?.delimiter ?? "");
            completePendingSourceRefresh(id, m);
            if (stop) return;
            lastState = await FileStateService.FileState(id);
          } finally {
            releaseOwnedOperationBusy(busyGeneration);
          }

        } else {
          lastState = state;
        }
        if (degraded) {
          degraded = false;
          owner = nextOwner();
          publishOperation(owner, { severity: "success", message: "Live follow resumed" });
        }
      } catch (e: any) {
        if (!degraded) owner = nextOwner();
        degraded = true;
        if (!stop && owner) publishOperation(owner, {
          severity: "warning",
          message: "Live follow could not refresh; retrying",
          details: String(e?.message ?? e),
        });
      } finally {
        schedule();
      }
    };
    timer = window.setTimeout(() => void tick(), 0);
    return () => {
      stop = true;
      if (timer != null) window.clearTimeout(timer);
      if (owner) finishOperation(owner);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [following, activeId]);

  // Stopping follow must not strand an editor on generation N after
  // RefreshFile already committed generation N+1. This small recovery loop is
  // independent of follow polling: it retries only the renderer attachment,
  // never RefreshFile, and retains ownership until the authoritative metadata
  // and tail window are paired again.
  useEffect(() => {
    if (following || !activeId || !pendingSourceRefreshMetaRef.current.has(activeId)) return;
    const id = activeId;
    let stop = false;
    let timer: number | null = null;
    let owner: NotificationOwner | null = null;
    const schedule = () => {
      if (!stop) timer = window.setTimeout(() => void synchronize(), 1500);
    };
    const synchronize = async () => {
      if (stop) return;
      const meta = pendingSourceRefreshMetaRef.current.get(id);
      if (!meta) return;
      if (
        busyRef.current
        || editModeRef.current
        || closeFlowRef.current
        || tabTransitionRef.current
        || activeIdRef.current !== id
        || editorFileIdRef.current !== id
      ) {
        schedule();
        return;
      }

      const busyGeneration = setOperationBusy(true);
      try {
        const editor = editorRef.current;
        if (!editor) throw new Error("the refreshed file no longer owns an editor");
        await editor.refreshSource(meta, csvDialectsRef.current[id]?.delimiter ?? "");
        completePendingSourceRefresh(id, meta);
        owner ??= beginOperation("Synchronize refreshed file", { fileId: id, path: meta.path });
        publishOperation(owner, {
          severity: "success",
          message: "Refreshed file view synchronized",
        });
        finishOperation(owner);
        owner = null;
      } catch (e: any) {
        if (!stop && pendingSourceRefreshMetaRef.current.get(id) === meta) {
          owner ??= beginOperation("Synchronize refreshed file", { fileId: id, path: meta.path });
          publishOperation(owner, {
            severity: "warning",
            message: "The refreshed file view is still synchronizing; retrying",
            details: String(e?.message ?? e),
          });
        }
      } finally {
        releaseOwnedOperationBusy(busyGeneration);
        if (pendingSourceRefreshMetaRef.current.has(id)) schedule();
      }
    };
    timer = window.setTimeout(() => void synchronize(), 0);
    return () => {
      stop = true;
      if (timer != null) window.clearTimeout(timer);
      if (owner) finishOperation(owner);
    };
    // The epoch makes a committed refresh that lands after follow cleanup
    // start this recovery worker without coupling it back into the poller.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [following, activeId, pendingSourceSyncEpoch]);

  // Following reloads from disk, so turn it off as soon as the user starts editing.
  useEffect(() => { if (editMode && following) setFollowing(false); }, [editMode]); // eslint-disable-line react-hooks/exhaustive-deps

  // Open a file by path (used by drag-drop and session restore).
  const openFilePath = async (p: string) => {
    if (!isBoundedSourcePathInput(p)) return;
    if (busyRef.current || closeFlowRef.current) return;
    const owner = beginOperation("Open file", { path: p });
    setOperationBusy(true);
    try {
      const meta = (await FileService.OpenFile(p)) as FileMetaData;
      await showMeta(meta);
    } catch (e: any) {
      publishOperation(owner, { severity: "error", message: "Unable to open file", details: String(e?.message ?? e) });
    } finally {
      finishOperation(owner);
      setOperationBusy(false);
    }
  };
  const openFileFromEffect = useEffectEvent(openFilePath);

  // Native file drops (Wails) → open each dropped path.
  useEffect(() => {
    const off = Events.On("quarry:files-dropped", (e: any) => {
      // Apply the absolute product bound synchronously so a renderer-side
      // event cannot enqueue an unbounded array while earlier drops are open.
      const bounded = normalizeNativeDrop(e?.data, MAX_OPEN_FILE_SESSIONS);
      nativeDropQueueRef.current = nativeDropQueueRef.current.then(async () => {
        const remainingSlots = Math.max(0, MAX_OPEN_FILE_SESSIONS - tabsRef.current.length);
        const paths = bounded.paths.slice(0, remainingSlots);
        let omitted = Math.min(
          Number.MAX_SAFE_INTEGER,
          bounded.omitted + bounded.paths.length - paths.length,
        );
        if (closeFlowRef.current || tabTransitionRef.current || busyRef.current) {
          omitted = Math.min(Number.MAX_SAFE_INTEGER, omitted + paths.length);
        } else {
          for (const file of paths) await openFileFromEffect(file);
        }
        if (omitted > 0) {
          notifyInstant("Open dropped files", {
            severity: "warning",
            message: `${omitted} dropped ${omitted === 1 ? "file was" : "files were"} omitted`,
            details: `Quarry accepts at most ${MAX_OPEN_FILE_SESSIONS} open files. Invalid entries, excess paths, and drops received while another transition is active are omitted.`,
          });
        }
      });
    });
    return () => { try { off(); } catch { /* ignore */ } };
  }, []);

  // The native Wails hooks have already cancelled the close by the time this
  // event arrives. The frontend must explicitly approve or cancel that one
  // pending request after resolving every dirty/staged tab.
  useEffect(() => {
    const off = Events.On("quarry:close-requested", () => {
      void requestApplicationCloseRef.current();
    });
    return () => { try { off(); } catch { /* ignore */ } };
  }, []);

  const pushRecent = (p: string) => {
    if (!p) return;
    setRecent((prev) => {
      const next = nextRecentPaths(prev, p);
      persistRecentPaths(storage, workspacePreferencesRef.current, next);
      return next;
    });
  };

  const saveBookmarks = (next: StoredBookmarks) => {
    const normalized = normalizeBookmarks(next);
    setBookmarks(normalized);
    persistBookmarks(storage, workspacePreferencesRef.current, normalized);
  };
  const addBookmark = () => {
    const t = tabsRef.current.find((x) => x.fileId === activeIdRef.current);
    if (!t) return;
    const offset = status?.positionByte ?? status?.startByte ?? 0;
    const label = `line ~${status?.firstLine ?? "?"}`;
    const list = bookmarks[t.meta.path] ?? [];
    if (list.some((b) => b.offset === offset)) { setBookmarksOpen(true); return; }
    const next = { ...bookmarks, [t.meta.path]: [...list, { offset, label }].sort((a, b) => a.offset - b.offset) };
    saveBookmarks(next);
    setBookmarksOpen(true);
    notifyInstant("Add bookmark", {
      severity: "success",
      message: `Bookmarked 0x${offset.toString(16)}`,
    }, { fileId: t.fileId, path: t.meta.path });
  };
  const removeBookmark = (path: string, offset: number) => {
    const list = (bookmarks[path] ?? []).filter((b) => b.offset !== offset);
    const next = { ...bookmarks };
    if (list.length) next[path] = list; else delete next[path];
    saveBookmarks(next);
  };

  // Persist only an explicitly enabled, bounded open-file set.
  useEffect(() => {
    if (!restoredRef.current) return; // don't clobber saved session before restore
    const paths = tabs.map((t) => t.meta.path).filter(Boolean);
    persistSessionPaths(storage, workspacePreferences, paths);
  }, [storage, tabs, workspacePreferences]);

  // Restore only the validated, count-bounded opt-in snapshot loaded at mount.
  useEffect(() => {
    if (!initialSettings.workspace.rememberPaths || !initialSettings.workspace.restoreSession) {
      restoredRef.current = true;
      return;
    }
    let cancelled = false;
    const saved = initialSettings.sessionPaths;
    void (async () => {
      for (const p of saved) {
        if (cancelled) return;
        await openFileFromEffect(p);
      }
      if (!cancelled) restoredRef.current = true;
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const refreshStaging = async (fileId: string): Promise<StagingStateData | null> => {
    const request = requestGateRef.current.beginFile("staging", fileId);
    try {
      const s = (await FileService.GetStagingState(fileId)) as StagingStateData;
      if (!isOpenSessionResponse(request)) return null;
      updateTabEditState(fileId, { staging: s });
      if (diffOpenRef.current && activeIdRef.current === fileId && editorFileIdRef.current === fileId) {
        await loadDiff(fileId);
      }
      return s;
    } catch {
      return null;
    }
  };

  const requireStaging = async (fileId: string): Promise<StagingStateData> => {
    const request = requestGateRef.current.beginFile("staging", fileId);
    const s = (await FileService.GetStagingState(fileId)) as StagingStateData;
    if (isOpenSessionResponse(request)) updateTabEditState(fileId, { staging: s });
    return s;
  };

  const releasePreparedEditSessionIfClean = async (fileId: string): Promise<void> => {
    if (!preparedEditFilesRef.current.has(fileId)) return;
    // The caller must first make the attached editor read-only; that transition
    // drains debounce-pending text. Re-read authoritative staging afterward and
    // never ask the backend to release a session that owns edits.
    const staging = await requireStaging(fileId);
    if (staging.editCount !== 0) return;
    const released = await EditPreparationService.ReleaseCleanEditSession(fileId);
    if (released.editCount !== 0) {
      throw new Error(`clean edit-session release returned ${released.editCount} staged edits`);
    }
    preparedEditFilesRef.current.delete(fileId);
    updateTabEditState(fileId, { dirty: false, staging: released });
  };

  const loadDiff = async (fileId: string) => {
    const request = requestGateRef.current.beginActive("diff", fileId);
    try {
      const edits = (await FileService.GetStagedEdits(fileId)) as StagedEditData[] | null;
      if (isActiveRequest(request)) setStagedEdits(edits ?? []);
    } catch {
      if (isActiveRequest(request)) setStagedEdits([]);
    }
  };

  // Run (or re-run) SQL analysis and cache it per file; shared by the Tools
  // panel, the command palette (jump-to-table), and the file X-ray.
  const analyze = async (fileId: string): Promise<NormalizedSqlSummaryResult> => {
    if (activeIdRef.current !== fileId || editorFileIdRef.current !== fileId) {
      throw new Error("analysis request no longer belongs to the active file");
    }
    const request = requestGateRef.current.beginActive("analysis", fileId);
    const s = normalizeSqlSummary(await FileService.SqlAnalyze(fileId));
    if (isActiveRequest(request)) {
      setAnalyses((previous) => cacheSqlAnalysis(previous, fileId, s));
    }
    return s;
  };

  const activateAttachedTab = async (fileId: string) => {
    const ed = editorRef.current ?? await editorReadyRef.current;
    const t = tabsRef.current.find((tab) => tab.fileId === fileId);
    if (!ed || !t) return;
    if (editorFileIdRef.current === fileId && activeIdRef.current === fileId) return;

    const currentJob = jobRef.current;
    if (isSQLAnalysisJob(currentJob) && currentJob.fileId !== fileId) {
      await cancelJobAndWait(currentJob.id);
    }

    // Invalidate every active-file response before attach starts. Keeping the
    // old activeId until attach succeeds is intentional, but must not allow an
    // old search/diff/tool callback to act on the shared editor mid-transition.
    invalidateActiveRequests();

    // Status callbacks carry their owning file ID. Snapshot the currently
    // owned raw position before attach flushes or replaces the editor window.
    persistOwnedPosition();
    const restorePosition = tabPositionsRef.current[fileId] ?? t.startByte;

    const previousFileId = editorFileIdRef.current;
    if (previousFileId
        && previousFileId !== fileId
        && preparedEditFilesRef.current.has(previousFileId)) {
      // Release only a confirmed-clean prepared session before transferring the
      // shared editor. A flush, staging lookup, or release failure leaves the
      // previous tab active and read-only; attach never runs after that failure.
      if (editModeRef.current) await ed.setEditMode(false);
      else await ed.flush();
      if (editorFileIdRef.current !== previousFileId || activeIdRef.current !== previousFileId) {
        throw new Error("editor ownership changed while preparing a tab switch");
      }
      await releasePreparedEditSessionIfClean(previousFileId);
    }

    // attach() first drains the currently attached editor. Do not change the
    // callback ownership ref until that flush has completed successfully.
    await ed.attach(
      fileId,
      t.meta.detected,
      t.meta.path,
      restorePosition,
      csvDialectsRef.current[fileId]?.delimiter ?? "",
    );
    const pendingRefresh = pendingSourceRefreshMetaRef.current.get(fileId);
    if (pendingRefresh) completePendingSourceRefresh(fileId, pendingRefresh);
    const targetEditState = tabEditStatesRef.current[fileId];
    const targetHasEdits = (targetEditState?.dirty ?? false) || (targetEditState?.staging?.editCount ?? 0) > 0;
    const targetSurface = normalizeSurfaceForFile(t.meta.detected, targetHasEdits, {
      gridView,
      hexView,
      toolsOpen,
      diffOpen: diffOpenRef.current,
    }, true);
    setGridView(targetSurface.gridView);
    setHexView(targetSurface.hexView);
    setToolsOpen(targetSurface.toolsOpen);
    if (targetSurface.diffOpen !== diffOpenRef.current) {
      diffOpenRef.current = targetSurface.diffOpen;
      if (!targetSurface.diffOpen) requestGateRef.current.invalidateChannel("diff");
      setDiffOpen(targetSurface.diffOpen);
    }
    editorFileIdRef.current = fileId;
    setActiveId(fileId);
    activeIdRef.current = fileId;
    applyNotificationAction({ type: "active-file", fileId });
    const attachedStatus = tabStatusesRef.current[fileId] ?? null;
    statusRef.current = attachedStatus;
    setStatus(attachedStatus);
    lastMatch.current = null;
    updateTabEditState(fileId, tabEditStatesRef.current[fileId] ?? { dirty: false, staging: null });
    await requireStaging(fileId);
    if (diffOpenRef.current && activeIdRef.current === fileId && editorFileIdRef.current === fileId) {
      await loadDiff(fileId);
    }
  };

  const activate = async (fileId: string, allowBusy = false) => {
    if (closeFlowRef.current || tabTransitionRef.current || (busyRef.current && !allowBusy)) return;
    const owner = beginOperation("Switch tab", {
      path: tabsRef.current.find((tab) => tab.fileId === fileId)?.meta.path,
    });
    tabTransitionRef.current = true;
    try {
      await activateAttachedTab(fileId);
    } catch (e: any) {
      publishOperation(owner, { severity: "error", message: "Unable to switch tabs", details: String(e?.message ?? e) });
    } finally {
      finishOperation(owner);
      tabTransitionRef.current = false;
    }
  };

  const showMeta = async (meta: FileMetaData) => {
    if (!meta.fileId) return;
    if (tabsRef.current.some((t) => t.fileId === meta.fileId)) {
      await activate(meta.fileId, true);
      return;
    }
    if (closeFlowRef.current || tabTransitionRef.current) {
      throw new Error("another tab transition is still in progress");
    }
    tabTransitionRef.current = true;
    const tab: Tab = { fileId: meta.fileId, meta, startByte: 0 };
    try {
      tabPositionsRef.current[meta.fileId] = 0;
      setTabs((prev) => [...prev, tab]);
      tabsRef.current = [...tabsRef.current, tab];
      updateTabEditState(meta.fileId, { dirty: false, staging: null });
      if (meta.encodingRequiresConfirmation) {
        throw new Error(
          `Encoding detection is ambiguous (${meta.encoding || "unknown encoding"}). `
          + "Convert a copy to UTF-8 or another known encoding, then open that copy. The source file was not changed.",
        );
      }
      await activateAttachedTab(meta.fileId);
      if (activeIdRef.current !== meta.fileId || editorFileIdRef.current !== meta.fileId) {
        throw new Error(`file activation did not attach ${meta.path}`);
      }
      pushRecent(meta.path);
    } catch (activationError) {
      // attach() is transactional, so a rejected initial window leaves the
      // previous editor identity and bytes intact. Roll back only while that
      // previous owner is still authoritative; failures after a committed
      // activation must retain the tab rather than closing the editor's owner.
      if (activeIdRef.current !== meta.fileId && editorFileIdRef.current !== meta.fileId) {
        const remaining = tabsRef.current.filter((item) => item.fileId !== meta.fileId);
        tabsRef.current = remaining;
        setTabs(remaining);
        delete tabPositionsRef.current[meta.fileId];
        delete tabStatusesRef.current[meta.fileId];
        preparedEditFilesRef.current.delete(meta.fileId);
        forgetTabEditState(meta.fileId);
        forgetCsvDialect(meta.fileId);
        try {
          await FileService.CloseFile(meta.fileId);
        } catch (closeError: any) {
          throw new Error(
            `${String((activationError as any)?.message ?? activationError)} `
            + `The failed file session could not be released: ${String(closeError?.message ?? closeError)}`,
          );
        }
      }
      throw activationError;
    } finally {
      tabTransitionRef.current = false;
    }
  };

  const openViaDialog = async () => {
    if (busyRef.current || closeFlowRef.current) return;
    const owner = beginOperation("Open file");
    setOperationBusy(true);
    try {
      const meta = (await FileService.OpenViaDialog()) as FileMetaData;
      await showMeta(meta);
    } catch (e: any) {
      publishOperation(owner, { severity: "error", message: "Unable to open file", details: String(e?.message ?? e) });
    } finally {
      finishOperation(owner);
      setOperationBusy(false);
    }
  };

  const openPath = async () => {
    const p = path;
    if (!isBoundedSourcePathInput(p)) return;
    if (busyRef.current || closeFlowRef.current) return;
    const owner = beginOperation("Open file", { path: p });
    setOperationBusy(true);
    try {
      const meta = (await FileService.OpenFile(p)) as FileMetaData;
      await showMeta(meta);
      setPath("");
    } catch (e: any) {
      publishOperation(owner, { severity: "error", message: "Unable to open file", details: String(e?.message ?? e) });
    } finally {
      finishOperation(owner);
      setOperationBusy(false);
    }
  };

  const askCloseDecision = (context: CloseDecisionContext): Promise<CloseChoice> => {
    if (closeDecisionResolverRef.current) {
      return Promise.reject(new Error("another unsaved-changes decision is already open"));
    }
    setCloseDecision(context);
    return new Promise<CloseChoice>((resolve) => {
      closeDecisionResolverRef.current = resolve;
    });
  };

  const chooseCloseDecision = (choice: CloseChoice) => {
    const resolve = closeDecisionResolverRef.current;
    if (!resolve) return;
    closeDecisionResolverRef.current = null;
    setCloseDecision(null);
    resolve(choice);
  };

  const resolveCloseTarget = async (
    tab: Tab,
    scope: CloseScope,
    position?: number,
    total?: number,
  ) => {
    const editState = tabEditStatesRef.current[tab.fileId] ?? { dirty: false, staging: null };
    const editorAttached = editorFileIdRef.current === tab.fileId;
    return resolveTabForClose(
      {
        fileId: tab.fileId,
        path: tab.meta.path,
        dirty: editState.dirty,
        editorAttached,
        scope,
        position,
        total,
      },
      {
        flushEditor: async () => {
          const ed = editorRef.current;
          if (!ed || editorFileIdRef.current !== tab.fileId) {
            throw new Error(`editor is not attached to ${tab.meta.path}`);
          }
          await ed.flush();
        },
        getStaging: requireStaging,
        choose: askCloseDecision,
        saveCopy: async (fileId) => await FileService.SaveCopyViaDialog(fileId),
        makeEditorReadOnly: async () => {
          const ed = editorRef.current;
          if (!ed || editorFileIdRef.current !== tab.fileId) {
            throw new Error(`editor is not attached to ${tab.meta.path}`);
          }
          await ed.setEditMode(false);
        },
        discard: async (fileId) => {
          const discarded = await FileService.DiscardEdits(fileId) as StagingStateData;
          // Keep ownership when a malformed/failed backend discard reports
          // retained edits. resolveTabForClose will fail closed on that result,
          // and later transitions must still know a prepared session exists.
          if (discarded.editCount === 0) preparedEditFilesRef.current.delete(fileId);
          return discarded;
        },
        onStaging: (fileId, value) => {
          updateTabEditState(fileId, { dirty: false, staging: value });
          if (diffOpenRef.current && activeIdRef.current === fileId && editorFileIdRef.current === fileId) {
            void loadDiff(fileId);
          }
        },
      },
    );
  };

  const closeTab = async (fileId: string, e?: React.MouseEvent) => {
    const closeInvoker = e?.currentTarget instanceof HTMLElement ? e.currentTarget : null;
    e?.stopPropagation();
    if (closeFlowRef.current || tabTransitionRef.current || busyRef.current) {
      notifyInstant("Close tab", {
        severity: "warning",
        message: "Finish or cancel the current operation before closing a tab",
      });
      return;
    }
    const tabIndex = tabsRef.current.findIndex((item) => item.fileId === fileId);
    const tab = tabsRef.current[tabIndex];
    if (!tab) return;
    if (closeInvoker) {
      pendingTabCloseFocusRef.current = {
        fileId,
        invoker: closeInvoker,
        outcome: "retained",
      };
    }
    const owner = beginOperation("Close tab", { path: tab.meta.path });
    let tabRemoved = false;

    closeFlowRef.current = true;
    tabTransitionRef.current = true;
    busyRef.current = true;
    invalidateActiveRequests(false);
    setCloseReview("tab");
    setOperationBusy(true);
    try {
      const currentJob = jobRef.current;
      if (isSQLAnalysisJob(currentJob, fileId)) {
        await cancelJobAndWait(currentJob.id);
      }
      const resolution = await resolveCloseTarget(tab, "tab");
      if (resolution.outcome === "cancelled") {
        publishOperation(owner, { severity: "info", message: "Tab close cancelled; edits were kept" });
        return;
      }
      if (resolution.outcome === "saved") {
        publishOperation(owner, {
          severity: "success",
          message: `Saved copy → ${resolution.save.outputPath} (${fmtBytes(resolution.save.bytesWritten)})`,
        });
      }

      const wasActive = activeIdRef.current === fileId;
      const remaining = tabsRef.current.filter((item) => item.fileId !== fileId);
      const next = wasActive ? remaining[remaining.length - 1] : undefined;
      if (next) {
        // Move the editor before closing its old backend session. If activation
        // fails, CloseFile is never called and the original tab remains intact.
        await activateAttachedTab(next.fileId);
      }

      // Backend close is part of the transaction: UI removal happens only
      // after it succeeds. A rejection leaves this tab in tabsRef/state.
      await closeBackendSession(fileId, FileService.CloseFile, () => {
        preparedEditFilesRef.current.delete(fileId);
        setTabs(remaining);
        tabsRef.current = remaining;
        delete tabPositionsRef.current[fileId];
        delete tabStatusesRef.current[fileId];
        pendingSourceRefreshMetaRef.current.delete(fileId);
        forgetTabEditState(fileId);
        forgetCsvDialect(fileId);
        setAnalyses((previous) => {
          if (!(fileId in previous)) return previous;
          const nextAnalyses = { ...previous };
          delete nextAnalyses[fileId];
          return nextAnalyses;
        });
        if (fileId in sourceRefreshEpochsRef.current) {
          const nextEpochs = { ...sourceRefreshEpochsRef.current };
          delete nextEpochs[fileId];
          sourceRefreshEpochsRef.current = nextEpochs;
          setSourceRefreshEpochs(nextEpochs);
        }
      });
      tabRemoved = true;
      if (closeInvoker) {
        const replacement = remaining[Math.min(tabIndex, remaining.length - 1)];
        pendingTabCloseFocusRef.current = {
          fileId,
          invoker: closeInvoker,
          outcome: "removed",
          ...(replacement ? { replacementFileId: replacement.fileId } : {}),
        };
      }
      if (wasActive && !next) {
        invalidateActiveRequests();
        setActiveId(null);
        activeIdRef.current = null;
        editorFileIdRef.current = null;
        applyNotificationAction({ type: "active-file", fileId: null });
        editorRef.current?.clear();
        statusRef.current = null;
        setStatus(null);
      }
    } catch (e: any) {
      publishOperation(owner, {
        severity: "error",
        message: `Could not close ${tab.meta.path}`,
        details: String(e?.message ?? e),
      });
    } finally {
      if (closeInvoker && !tabRemoved) {
        pendingTabCloseFocusRef.current = {
          fileId,
          invoker: closeInvoker,
          outcome: "retained",
        };
      }
      finishOperation(owner);
      closeFlowRef.current = false;
      tabTransitionRef.current = false;
      busyRef.current = false;
      setCloseReview(null);
      setOperationBusy(false);
    }
  };
  closeTabRef.current = (fileId: string) => closeTab(fileId);

  const cancelPendingApplicationClose = async (owner?: NotificationOwner) => {
    try {
      await AppLifecycle.CancelClose();
    } catch (e: any) {
      const target = owner ?? beginOperation("Cancel application close");
      publishOperation(target, {
        severity: "error",
        message: "Application close remains blocked",
        details: String(e?.message ?? e),
      });
      finishOperation(target);
    }
  };

  const requestApplicationClose = async () => {
    if (closeFlowRef.current || tabTransitionRef.current || busyRef.current) {
      const owner = notifyInstant("Close application", {
        severity: "warning",
        message: "Application close cancelled because another operation is active",
      });
      await cancelPendingApplicationClose(owner);
      return;
    }
    const owner = beginOperation("Close application");
    const activeElement = document.activeElement;
    pendingApplicationCloseFocusRef.current = activeElement instanceof HTMLElement
      && activeElement !== document.body
      && !activeElement.closest('[role="dialog"][aria-modal="true"]')
      ? activeElement
      : null;

    closeFlowRef.current = true;
    tabTransitionRef.current = true;
    busyRef.current = true;
    invalidateActiveRequests(false);
    setCloseReview("application");
    setOperationBusy(true);
    let approved = false;
    try {
      const currentJob = jobRef.current;
      if (currentJob) {
        await cancelJobAndWait(currentJob.id);
      }
      const snapshot = [...tabsRef.current];
      const editorFileId = editorFileIdRef.current;
      const ordered = [
        ...snapshot.filter((tab) => tab.fileId === editorFileId),
        ...snapshot.filter((tab) => tab.fileId !== editorFileId),
      ];
      const resolved = await resolveApplicationClose(ordered, async (tab, position, total) => {
        return await resolveCloseTarget(tab, "application", position, total);
      });
      if (!resolved) {
        publishOperation(owner, { severity: "info", message: "Application close cancelled; unresolved edits were kept" });
        await cancelPendingApplicationClose(owner);
        return;
      }

      // Keep React's tab list intact so the existing session-restore list is
      // not erased during an orderly application exit.
      await AppLifecycle.ApproveClose();
      approved = true;
    } catch (e: any) {
      publishOperation(owner, {
        severity: "error",
        message: "Application close was blocked",
        details: String(e?.message ?? e),
      });
      await cancelPendingApplicationClose(owner);
    } finally {
      finishOperation(owner);
      if (!approved) {
        closeFlowRef.current = false;
        tabTransitionRef.current = false;
        busyRef.current = false;
        setCloseReview(null);
        setOperationBusy(false);
      } else {
        pendingApplicationCloseFocusRef.current = null;
      }
    }
  };
  requestApplicationCloseRef.current = requestApplicationClose;

  // ---- search / goto ----
  const runFind = async (dir: "next" | "prev") => {
    const id = activeIdRef.current;
    if (!id) return;
    const context = searchContextFor(id);
    if (!context.query.trim()) return;
    if (busyRef.current || closeFlowRef.current || tabTransitionRef.current) return;
    const tab = tabsRef.current.find((t) => t.fileId === id);
    if (!tab) return;
    const request = requestGateRef.current.beginActive("search", id);
    resultsRequestRef.current = null;
    setResults(null);
    setSearching(true);
    setSearchInfo("Searching…");
    let requestId = "";
    try {
      requestId = await FileService.BeginSearchRequest(id);
      if (!isActiveRequest(request) || !isCurrentSearchContext(context)) {
        cancelSearchRequest(requestId);
        return;
      }
      activeSearchRef.current = { requestId, request };
      setActiveSearchRequestId(requestId);
      let hit;
      const origin = currentSearchOrigin(id, tab.startByte);
      if (dir === "next") {
        const from = lastMatch.current != null ? lastMatch.current + 1 : origin;
        hit = await FileService.FindNextRequest(requestId, context.query, from, context.regex, context.caseSensitive, context.wholeWord);
      } else {
        const before = lastMatch.current != null ? lastMatch.current : origin;
        hit = await FileService.FindPrevRequest(requestId, context.query, before, context.regex, context.caseSensitive, context.wholeWord);
      }
      if (!isActiveRequest(request) || !isCurrentSearchContext(context)) return;
      if (hit.unsupported) {
        setSearchInfo(hit.message || "Search not supported for this file's encoding");
        return;
      }
      if (hit.timedOut) {
        setSearchInfo("Timed out — narrow the query");
        return;
      }
      if (!hit.found) {
        setSearchInfo(dir === "next" ? "No matches below" : "No matches above");
        return;
      }
      lastMatch.current = hit.offset;
      const ed = editorRef.current;
      if (!ed) return;
      await ed.showMatch(
        hit.offset,
        hit.length,
        context.query,
        context.regex,
        context.caseSensitive,
        () => isActiveRequest(request) && isCurrentSearchContext(context),
      );
      if (isActiveRequest(request) && isCurrentSearchContext(context)) {
        setSearchInfo(`0x${hit.offset.toString(16)} · line ~${hit.line}`);
      }
    } catch (e: any) {
      if (isActiveRequest(request) && isCurrentSearchContext(context)) setSearchInfo(String(e?.message ?? e));
    } finally {
      if (activeSearchRef.current?.requestId === requestId) {
        activeSearchRef.current = null;
        setActiveSearchRequestId(null);
      }
      if (isActiveRequest(request) && isCurrentSearchContext(context)) setSearching(false);
    }
  };

  const runSearchAll = async () => {
    const id = activeIdRef.current;
    if (!id) return;
    const context = searchContextFor(id);
    if (!context.query.trim()) return;
    if (busyRef.current || closeFlowRef.current || tabTransitionRef.current) return;
    const request = requestGateRef.current.beginActive("search", id);
    const session: SearchResultsSession = { request, context };
    resultsRequestRef.current = session;
    setSearching(true);
    setResultsInfo("Searching whole file…");
    setResults([]);
    let requestId = "";
    try {
      requestId = await FileService.BeginSearchRequest(id);
      if (!isCurrentResultsSession(session)) {
        cancelSearchRequest(requestId);
        return;
      }
      activeSearchRef.current = { requestId, request };
      setActiveSearchRequestId(requestId);
      const r = await FileService.SearchAllRequest(requestId, context.query, context.regex, context.caseSensitive, context.wholeWord, 1000);
      if (!isCurrentResultsSession(session)) return;
      if (r.unsupported) {
        resultsRequestRef.current = null;
        setResultsInfo(r.message || "Unsupported for this encoding");
        setResults(null);
        return;
      }
      const presentation = presentSearchPage<{ offset: number; length: number; line: number; preview: string }>(r);
      setResults(presentation.hits);
      setResultsInfo(presentation.info);
    } catch (e: any) {
      if (isCurrentResultsSession(session)) {
        resultsRequestRef.current = null;
        setResultsInfo(String(e?.message ?? e));
        setResults(null);
      }
    } finally {
      if (activeSearchRef.current?.requestId === requestId) {
        activeSearchRef.current = null;
        setActiveSearchRequestId(null);
      }
      if (isActiveRequest(request) && isCurrentSearchContext(context)) setSearching(false);
    }
  };

  const cancelActiveSearch = (requestId: string) => {
    const active = activeSearchRef.current;
    if (!active || active.requestId !== requestId) return;
    activeSearchRef.current = null;
    setActiveSearchRequestId(null);
    cancelSearchRequest(requestId);
    requestGateRef.current.invalidateChannel("search");
    resultsRequestRef.current = null;
    lastMatch.current = null;
    setSearching(false);
    setSearchInfo("Search cancelled");
    setResults(null);
    setResultsInfo("");
  };

  const harvest = async () => {
    const q = query;
    const id = activeIdRef.current;
    if (!q.trim() || !id) return;
    if (!regex) {
      setSearchInfo("Turn on regular-expression search before extracting matches");
      return;
    }
    if (busyRef.current || closeFlowRef.current || tabTransitionRef.current) return;
    const request = requestGateRef.current.beginActive("harvest", id);
    const activePath = tabsRef.current.find((tab) => tab.fileId === id)?.meta.path;
    const owner = beginOperation("Extract search matches", { fileId: id, path: activePath, jobCandidate: true });
    setOperationBusy(true);
    try {
      const r = await FileService.HarvestMatchesViaDialog(id, q, !caseSensitive);
      if (isActiveRequest(request) && r.outputPath) {
        publishOperation(owner, {
          severity: "success",
          message: `Extracted ${r.recordsWritten} matches → ${r.outputPath}`,
        });
      }
    } catch (e: any) {
      if (isActiveRequest(request)) publishOperation(owner, {
        severity: "error",
        message: "Unable to extract search matches",
        details: String(e?.message ?? e),
      });
    } finally {
      finishOperation(owner);
      setOperationBusy(false);
    }
  };

  const doGoto = async () => {
    const v = gotoValue.trim();
    const id = activeIdRef.current;
    if (!v || !id) return;
    if (busyRef.current || closeFlowRef.current || tabTransitionRef.current) return;
    const request = requestGateRef.current.beginActive("goto", id);
    const tab = tabsRef.current.find((t) => t.fileId === id);
    const owner = beginOperation("Go to position", { fileId: id, path: tab?.meta.path });
    try {
      let offset: number | null = null;
      let goToEnd = false;
      let retainGotoStatus = false;
      const pct = v.match(/^(\d{1,3}(?:\.\d+)?)\s*%$/);
      if (pct && tab) {
        const p = Number(pct[1]);
        if (!Number.isFinite(p) || p < 0 || p > 100) {
          setSearchInfo("Percentage must be between 0 and 100");
          return;
        }
        if (p === 100) goToEnd = true;
        else offset = Math.floor((tab.meta.size * p) / 100);
      } else if (/^0x[0-9a-f]+$/i.test(v)) {
        offset = Number.parseInt(v.slice(2), 16);
        if (!Number.isSafeInteger(offset)) {
          setSearchInfo("Byte offset is outside the exact supported range");
          return;
        }
      }
      else if (/^\d+$/.test(v)) {
        const line = Number(v);
        if (!Number.isSafeInteger(line) || line < 1) {
          setSearchInfo("Line number is outside the exact supported range");
          return;
        }
        const resolved = (await FileService.ResolveLine(id, line)) as unknown as LineResolution;
        if (!isActiveRequest(request)) return;
        if (!resolved.found) {
          if (resolved.limited) {
            setSearchInfo("Exact line lookup reached its bounded scan limit before a usable known position was available");
          } else {
            setSearchInfo(resolved.indexComplete ? "Line does not exist" : "Line index is not ready yet");
          }
          return;
        }
        offset = resolved.offset;
        if (!resolved.exact) {
          const resolvedPosition = Number.isSafeInteger(resolved.resolvedLine) && resolved.resolvedLine > 0
            ? `nearest known line ${resolved.resolvedLine}`
            : "the nearest known position";
          setSearchInfo(resolved.limited
            ? `Exact line lookup reached its bounded scan limit; using ${resolvedPosition} instead`
            : `Using ${resolvedPosition} while indexing continues`);
          retainGotoStatus = true;
        }
      }
      if (!isActiveRequest(request)) return;
      if (!goToEnd && (offset == null || Number.isNaN(offset))) {
        setSearchInfo("Enter a line number, 0xHEX offset, or NN%");
        return;
      }
      lastMatch.current = null;
      const ed = editorRef.current;
      if (!ed) return;
      if (goToEnd) await ed.gotoEnd();
      else await ed.gotoByte(offset!);
      if (isActiveRequest(request) && !retainGotoStatus) setGotoOpen(false);
    } catch (e: any) {
      if (isActiveRequest(request)) publishOperation(owner, {
        severity: "error",
        message: "Unable to go to the requested position",
        details: String(e?.message ?? e),
      });
    } finally {
      finishOperation(owner);
    }
  };

  const showListedMatch = async (result: { offset: number; length: number }) => {
    const session = resultsRequestRef.current;
    if (!session || !isCurrentResultsSession(session)) return;
    if (busyRef.current || closeFlowRef.current || tabTransitionRef.current) return;
    const ed = editorRef.current;
    if (!ed) return;
    lastMatch.current = result.offset;
    try {
      await ed.showMatch(
        result.offset,
        result.length,
        session.context.query,
        session.context.regex,
        session.context.caseSensitive,
        () => isCurrentResultsSession(session),
      );
    } catch (e: any) {
      if (isCurrentResultsSession(session)) setSearchInfo(String(e?.message ?? e));
    }
  };

  const seekActiveFile = async (fileId: string, offset: number) => {
    if (activeIdRef.current !== fileId || editorFileIdRef.current !== fileId) return;
    if (busyRef.current || closeFlowRef.current || tabTransitionRef.current) return;
    const request = requestGateRef.current.beginActive("seek", fileId);
    const owner = beginOperation("Go to byte offset", {
      fileId,
      path: tabsRef.current.find((tab) => tab.fileId === fileId)?.meta.path,
    });
    const ed = editorRef.current;
    if (!ed) {
      finishOperation(owner);
      return;
    }
    try {
      await ed.gotoByte(offset);
    } catch (e: any) {
      if (isActiveRequest(request)) publishOperation(owner, {
        severity: "error",
        message: "Unable to go to the requested byte offset",
        details: String(e?.message ?? e),
      });
    } finally {
      finishOperation(owner);
    }
  };

  // ---- editing / save ----
  const toggleEdit = async () => {
    const ed = editorRef.current;
    const id = activeIdRef.current;
    if (!ed || !id) return;
    if (busyRef.current || closeFlowRef.current || tabTransitionRef.current) return;
    const currentTab = tabsRef.current.find((tab) => tab.fileId === id);
    const turningOn = !editModeRef.current;
    if (turningOn && pendingSourceRefreshMetaRef.current.has(id)) {
      notifyInstant("Start editing", {
        severity: "warning",
        message: "Wait for the refreshed file view to finish synchronizing before editing",
      }, { fileId: id, path: currentTab?.meta.path });
      return;
    }
    if (turningOn && !currentTab?.meta.editable) {
      notifyInstant("Start editing", {
        severity: "error",
        message: "Editing is unavailable for this file encoding or line-ending format",
      }, { fileId: id, path: currentTab?.meta.path });
      return;
    }
    const request = requestGateRef.current.beginActive("editor-operation", id);
    const owner = beginOperation(turningOn ? "Start editing" : "Stop editing", {
      fileId: id,
      path: tabsRef.current.find((tab) => tab.fileId === id)?.meta.path,
      jobCandidate: turningOn,
    });
    setOperationBusy(true);
    try {
      if (turningOn) {
        // The initial exact source fingerprint is O(file size). Run it through
        // the managed backend job before requesting an editable window so the
        // existing progress/cancel surface owns the operation. A cancelled or
        // failed preparation installs no session and must never enable editing.
        const prepared = await EditPreparationService.PrepareEditSession(id);
        preparedEditFilesRef.current.add(id);
        if (!isActiveRequest(request)) return;
        updateTabEditState(id, { dirty: false, staging: prepared });
      }
      if (!isActiveRequest(request)) return;
      await ed.setEditMode(turningOn);
      if (!isActiveRequest(request)) return;
      if (turningOn) {
        // Editing always owns the visible editor surface; an editable
        // CodeMirror must not remain focusable behind a grid or hex overlay.
        setGridView(false);
        setHexView(false);
      }
      if (!turningOn) await releasePreparedEditSessionIfClean(id);
    } catch (e: any) {
      if (isActiveRequest(request)) publishOperation(owner, {
        severity: "error",
        message: "Unable to change editor mode",
        details: String(e?.message ?? e),
      });
    } finally {
      finishOperation(owner);
      setOperationBusy(false);
    }
  };

  const toggleDiff = async () => {
    const id = activeIdRef.current;
    if (busyRef.current || closeFlowRef.current || tabTransitionRef.current) return;
    const next = !diffOpenRef.current;
    setDiffOpen(next);
    diffOpenRef.current = next;
    if (!next) requestGateRef.current.invalidateChannel("diff");
    if (next && id) await loadDiff(id);
  };

  const closeDiff = () => {
    diffOpenRef.current = false;
    requestGateRef.current.invalidateChannel("diff");
    setDiffOpen(false);
  };

  const discardEdits = async () => {
    const ed = editorRef.current;
    const id = activeIdRef.current;
    if (!ed || !id) return;
    if (busyRef.current || closeFlowRef.current || tabTransitionRef.current) return;
    const request = requestGateRef.current.beginActive("editor-operation", id);
    const owner = beginOperation("Discard edits", {
      fileId: id,
      path: tabsRef.current.find((tab) => tab.fileId === id)?.meta.path,
    });
    setOperationBusy(true);
    try {
      // Drain the current draft and close the editable surface before backend
      // staging is cleared. Otherwise input arriving during DiscardEdits can be
      // stranded against the now-released prepared edit session.
      await ed.setEditMode(false);
      if (!isActiveRequest(request)) return;
      const s = (await FileService.DiscardEdits(id)) as StagingStateData;
      if (s.editCount !== 0) {
        throw new Error(`discard did not clear staged edits for ${id}`);
      }
      preparedEditFilesRef.current.delete(id);
      if (!isActiveRequest(request)) return;
      updateTabEditState(id, { dirty: false, staging: s });
      setStagedEdits([]);
      if (isActiveRequest(request)) publishOperation(owner, { severity: "success", message: "Edits discarded" });
    } catch (e: any) {
      if (isActiveRequest(request)) publishOperation(owner, {
        severity: "error",
        message: "Unable to discard edits",
        details: String(e?.message ?? e),
      });
    } finally {
      finishOperation(owner);
      setOperationBusy(false);
    }
  };

  const saveCopy = async () => {
    const ed = editorRef.current;
    const id = activeIdRef.current;
    if (!ed || !id) return;
    if (busyRef.current || closeFlowRef.current || tabTransitionRef.current) return;
    const request = requestGateRef.current.beginActive("editor-operation", id);
    const owner = beginOperation("Save copy", {
      fileId: id,
      path: tabsRef.current.find((tab) => tab.fileId === id)?.meta.path,
      jobCandidate: true,
    });
    setOperationBusy(true);
    try {
      await ed.flush();
      if (!isActiveRequest(request)) return;
      const r = await FileService.SaveCopyViaDialog(id);
      if (!isActiveRequest(request)) return;
      if (r.mode === "copy") {
        publishOperation(owner, {
          severity: "success",
          message: `Saved copy → ${r.outputPath} (${fmtBytes(r.bytesWritten)})`,
        });
        await refreshStaging(id);
      }
    } catch (e: any) {
      if (isActiveRequest(request)) publishOperation(owner, {
        severity: "error",
        message: "Unable to save a copy",
        details: String(e?.message ?? e),
      });
    } finally {
      finishOperation(owner);
      setOperationBusy(false);
    }
  };

  const hasFiles = tabs.length > 0;
  const activeTab = tabs.find((t) => t.fileId === activeId);
  const activeEditState = activeId ? tabEditStates[activeId] : undefined;
  const dirty = activeEditState?.dirty ?? false;
  const staging = activeEditState?.staging ?? null;
  const editCount = staging?.editCount ?? 0;
  const hasEdits = editCount > 0 || dirty;
  const activeSourceSyncPending = activeId != null && pendingSourceRefreshMetaRef.current.has(activeId);
  const detected = (activeTab?.meta.detected ?? "").toLowerCase();
  const isCsv = detected === "csv" || detected === "tsv";
  const isSql = detected === "sql";
  const activeViewContext = activeTab
    ? requestGateRef.current.captureActive(activeTab.fileId)
    : null;
  const activeViewFileId = activeViewContext?.fileId ?? null;
  const activeViewEpoch = activeViewContext?.activeEpoch ?? -1;
  const activeViewPath = activeTab?.meta.path;
  const activeViewIsCurrent = (): boolean =>
    activeViewContext != null
    && isActiveContext(activeViewContext.fileId, activeViewContext.activeEpoch);
  const activeViewStart = (operation: string, jobCandidate = false): NotificationOwner =>
    beginOperation(operation, {
      fileId: activeViewFileId ?? undefined,
      path: activeViewPath,
      jobCandidate,
    });
  const activeViewNotice = (owner: NotificationOwner, value: string, details?: string) => {
    if (activeViewIsCurrent() && owner.fileId === activeViewFileId) {
      publishOperation(owner, { severity: "success", message: value, details });
    }
    finishOperation(owner);
  };
  const activeViewOwnedError = (owner: NotificationOwner, value: string, details?: string) => {
    if (activeViewIsCurrent() && owner.fileId === activeViewFileId) {
      publishOperation(owner, { severity: "error", message: value, details });
    }
    finishOperation(owner);
  };
  const activeViewComplete = (owner: NotificationOwner) => finishOperation(owner);
  const activePanelError = useCallback((value: string) => {
    if (activeViewFileId != null && requestGateRef.current.isActiveContext(
      { fileId: activeViewFileId, activeEpoch: activeViewEpoch },
      activeIdRef.current,
      editorFileIdRef.current,
    )) {
      notifyInstant("Active file panel", { severity: "error", message: value }, {
        fileId: activeViewFileId,
        path: tabsRef.current.find((tab) => tab.fileId === activeViewFileId)?.meta.path,
      });
    }
  }, [activeViewEpoch, activeViewFileId]);

  useEffect(() => {
    const fileChanged = previousSurfaceFileRef.current !== activeId;
    previousSurfaceFileRef.current = activeId;
    const normalized = normalizeSurfaceForFile(detected, hasEdits, {
      gridView,
      hexView,
      toolsOpen,
      diffOpen,
    }, fileChanged);
    if (normalized.gridView !== gridView) setGridView(normalized.gridView);
    if (normalized.hexView !== hexView) setHexView(normalized.hexView);
    if (normalized.toolsOpen !== toolsOpen) setToolsOpen(normalized.toolsOpen);
    if (normalized.diffOpen !== diffOpen) {
      diffOpenRef.current = normalized.diffOpen;
      if (!normalized.diffOpen) requestGateRef.current.invalidateChannel("diff");
      setDiffOpen(normalized.diffOpen);
    }
    // Re-normalize only at a file/type/edit-capability boundary. Including the
    // view flags would immediately undo a user's valid same-file selection.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeId, detected, hasEdits]);

  const analyzeActiveView = async (fileId: string): Promise<NormalizedSqlSummaryResult> => {
    if (!activeViewContext || fileId !== activeViewContext.fileId || !activeViewIsCurrent()) {
      throw new Error("tool request no longer belongs to the active file");
    }
    return analyze(fileId);
  };
  const closeToolsPanel = () => {
    if (busyRef.current || closeFlowRef.current || tabTransitionRef.current) return;
    if (!activeViewIsCurrent()) return;
    const currentJob = jobRef.current;
    if (isSQLAnalysisJob(currentJob, activeViewFileId)) {
      void cancelJob(currentJob.id);
    }
    setToolsOpen(false);
  };
  const toggleToolsPanel = () => {
    if (toolsOpen) closeToolsPanel();
    else if (isCsv || isSql) setToolsOpen(true);
  };
  const openSearch = () => {
    requestGateRef.current.invalidateChannel("goto");
    setGotoOpen(false);
    setSearchOpen(true);
  };
  const openGoto = () => {
    invalidateSearch();
    requestGateRef.current.invalidateChannel("goto");
    setSearchOpen(false);
    setGotoOpen(true);
  };
  const closeSearch = () => {
    invalidateSearch();
    setSearchOpen(false);
  };
  const showText = () => { setHexView(false); setGridView(false); };
  const toggleFollowing = () => {
    if (following) {
      setFollowing(false);
      return;
    }
    if (!hasFiles || hasEdits) {
      notifyInstant("Follow tail", {
        severity: "warning",
        message: hasEdits ? "Save or discard edits before following the file tail" : "Open a file before enabling live follow",
      }, { fileId: activeId ?? undefined, path: activeTab?.meta.path });
      return;
    }
    setFollowing(true);
  };

  const toggleRememberWorkspacePaths = () => {
    const enabling = !workspacePreferences.rememberPaths;
    const requested: WorkspacePreferences = enabling
      ? { rememberPaths: true, restoreSession: false }
      : { rememberPaths: false, restoreSession: false };
    const result = commitWorkspacePreferences(storage, requested);
    workspacePreferencesRef.current = result.preferences;
    setWorkspacePreferences(result.preferences);

    if (!enabling) {
      // Clear path-bearing UI history without touching the live backend tabs.
      setRecent([]);
      setBookmarks(normalizeBookmarks(null));
      notifyInstant("Update workspace privacy", {
        severity: result.persisted ? "success" : "warning",
        message: result.persisted
          ? "Workspace path memory is off; remembered paths were cleared. Open tabs were kept."
          : "Workspace path memory is off for this run, but browser storage could not be fully cleared.",
      });
      return;
    }
    if (!result.preferences.rememberPaths) {
      notifyInstant("Update workspace privacy", {
        severity: "error",
        message: "Workspace path memory could not be enabled because the preference could not be stored",
      });
      return;
    }
    persistRecentPaths(storage, result.preferences, recent);
    persistBookmarks(storage, result.preferences, bookmarks);
    notifyInstant("Update workspace privacy", {
      severity: "success",
      message: "Workspace path memory is on. Current recent files and bookmarks may now be stored locally.",
    });
  };

  const toggleAutomaticSessionRestore = () => {
    if (!workspacePreferences.rememberPaths) return;
    const enabling = !workspacePreferences.restoreSession;
    const result = commitWorkspacePreferences(storage, {
      rememberPaths: true,
      restoreSession: enabling,
    });
    workspacePreferencesRef.current = result.preferences;
    setWorkspacePreferences(result.preferences);
    if (!result.preferences.rememberPaths) {
      setRecent([]);
      setBookmarks(normalizeBookmarks(null));
      notifyInstant("Update session restore", {
        severity: "error",
        message: "The session-restore preference could not be stored; workspace path memory was disabled and cleared",
      });
      return;
    }
    notifyInstant("Update session restore", {
      severity: "success",
      message: enabling
        ? "Automatic restore is on; up to 16 open paths will be remembered for the next launch."
        : "Automatic restore is off; the stored session path list was cleared.",
    });
  };

  const clearRememberedWorkspaceData = () => {
    const cleared = clearWorkspacePathData(storage);
    setRecent([]);
    setBookmarks(normalizeBookmarks(null));
    notifyInstant("Clear workspace data", {
      severity: cleared ? "success" : "warning",
      message: cleared
        ? "Recent files, stored session paths, and bookmarks were cleared. Open tabs were kept."
        : "Open tabs were kept, but browser storage could not be fully cleared.",
    });
  };

  const menuState: WorkbenchMenuState = {
    hasFiles,
    hasEdits,
    hasActiveTab: Boolean(activeTab),
    activeTabEditable: Boolean(activeTab?.meta.editable),
    activeSourceSyncPending,
    recent,
    workspacePreferences,
    editMode,
    diffOpen,
    sidebarCollapsed,
    xrayOn,
    bookmarksOpen,
    following,
    showByteOffsets,
    theme,
    hexView,
    gridView,
    isCsv,
    isSql,
    toolsOpen,
  };
  const menuActions: WorkbenchMenuActions = {
    openViaDialog: () => void openViaDialog(),
    closeActiveTab: () => activeId && void closeTab(activeId),
    openRecent: (p) => void openFilePath(p),
    saveCopy: () => void saveCopy(),
    discardEdits: () => void discardEdits(),
    toggleRememberWorkspacePaths,
    toggleAutomaticSessionRestore,
    clearRememberedWorkspaceData,
    openSearch,
    openGoto,
    toggleEdit: () => void toggleEdit(),
    toggleDiff: () => void toggleDiff(),
    toggleSidebar: () => setSidebarCollapsed((v) => !v),
    toggleXray: () => setXrayOn((v) => !v),
    toggleBookmarks: () => setBookmarksOpen((v) => !v),
    addBookmark,
    toggleFollowing,
    openCommandPalette,
    toggleByteOffsets: () => setShowByteOffsets((v) => !v),
    toggleTheme,
    showText,
    toggleHexView: () => { setGridView(false); setHexView((v) => !v); },
    toggleGridView: () => { setHexView(false); setGridView((v) => !v); },
    toggleToolsPanel,
    openToolsPanel: () => setToolsOpen(true),
    openHelp,
    showAbout: () => void showAbout(),
  };
  const menus: MenuDef[] = buildWorkbenchMenus(menuState, menuActions);
  const commands: Command[] = buildWorkbenchCommands(menuState, menuActions);

  // File X-ray regions + table-jump commands, from cached analysis of the active file.
  const analysis = activeId ? analyses[activeId] : null;
  const activeSourceRefreshEpoch = activeTab
    ? sourceRefreshEpochs[activeTab.fileId] ?? 0
    : 0;
  const xrayRegions: XRayRegion[] = analysis && activeTab
    ? xrayRegionsFromAnalysis(analysis, activeTab.meta.size)
    : [];
  const seekFileId = activeTab?.fileId ?? null;
  const seekTo = (byte: number) => {
    if (seekFileId) void seekActiveFile(seekFileId, byte);
  };
  if (analysis) commands.push(...tableJumpCommands(analysis, seekTo));

  const modalOpen = paletteOpen || helpOpen || closeReview !== null || closeDecision !== null;
  const notification = notificationState.current;

  return (
    <div className="q-app" data-file-drop-target>
      <div className="q-workbench" {...modalBackgroundAttributes(modalOpen)}>
      <TopBar
        menus={menus}
        hasFiles={hasFiles}
        activeTabEditable={Boolean(activeTab?.meta.editable)}
        editMode={editMode}
        activeSourceSyncPending={activeSourceSyncPending}
        hasEdits={hasEdits}
        diffOpen={diffOpen}
        editCount={editCount}
        busy={busy}
        onFind={openSearch}
        onToggleEdit={() => void toggleEdit()}
        onToggleDiff={() => void toggleDiff()}
        onSaveCopy={() => void saveCopy()}
        onOpenFile={() => void openViaDialog()}
      />

      {notification && (
        <NotificationBanner
          notification={notification}
          onCopyDetails={() => void copyNotificationDetails()}
          onAction={applyNotificationAction}
        />
      )}

      {job && <JobBar job={job} onCancel={(jobId) => void cancelJob(jobId)} />}

      <div className="q-body">
        {hasFiles && (
          <Sidebar
            tabs={tabs.map((tab) => ({
              ...tab,
              pendingEdits:
                (tabEditStates[tab.fileId]?.dirty ?? false) ||
                (tabEditStates[tab.fileId]?.staging?.editCount ?? 0) > 0,
            }))}
            activeId={activeId}
            collapsed={sidebarCollapsed}
            onActivate={(id) => void activate(id)}
            onClose={(id, e) => void closeTab(id, e)}
            onToggle={() => setSidebarCollapsed((v) => !v)}
          />
        )}
        <div className="q-stage">
          <div
            className={"q-editor" + (xrayOn && hasFiles ? " q-editor-xray" : "")}
            ref={hostRef}
            tabIndex={-1}
          />

          {xrayOn && activeTab && status && (
            <XRay
              key={`xray:${activeTab.fileId}:${activeSourceRefreshEpoch}`}
              size={activeTab.meta.size}
              regions={xrayRegions}
              vpStart={status.startByte}
              vpEnd={status.endByte}
              onSeek={seekTo}
            />
          )}

        {gridView && activeTab && ["csv", "tsv"].includes(activeTab.meta.detected.toLowerCase()) && (
          <PanelErrorBoundary
            key={`csv-grid:${activeTab.fileId}:${activeSourceRefreshEpoch}`}
            panelName="CSV grid"
            resetKey={`${activeTab.fileId}:${activeSourceRefreshEpoch}`}
            onClose={() => setGridView(false)}
            onRetry={() => retryLazyPanel("csv")}
            onError={activePanelError}
          >
            <Suspense fallback={<div className="q-panel-loading" role="status">Loading CSV grid…</div>}>
              <CsvGrid
                key={`${activeTab.fileId}:${activeSourceRefreshEpoch}`}
                fileId={activeTab.fileId}
                detected={activeTab.meta.detected}
                dialect={csvDialects[activeTab.fileId]}
                onDialectChange={(dialect) => updateCsvDialect(activeTab.fileId, dialect)}
                onError={activePanelError}
              />
            </Suspense>
          </PanelErrorBoundary>
        )}

        {hexView && activeTab && (
          <PanelErrorBoundary
            key={`hex-view:${activeTab.fileId}:${activeSourceRefreshEpoch}`}
            panelName="Hex view"
            resetKey={`${activeTab.fileId}:${activeSourceRefreshEpoch}`}
            onClose={() => setHexView(false)}
            onRetry={() => retryLazyPanel("hex")}
            onError={activePanelError}
          >
            <Suspense fallback={<div className="q-panel-loading" role="status">Loading hex view…</div>}>
              <HexView
                key={`${activeTab.fileId}:${activeSourceRefreshEpoch}`}
                fileId={activeTab.fileId}
                onError={activePanelError}
              />
            </Suspense>
          </PanelErrorBoundary>
        )}

        {searchOpen && hasFiles && (
          <FindBar
            query={query}
            regex={regex}
            caseSensitive={caseSensitive}
            wholeWord={wholeWord}
            searching={searching}
            busy={busy}
            activeSearchRequestId={activeSearchRequestId}
            searchInfo={searchInfo}
            onQueryChange={updateSearchQuery}
            onFind={(direction) => void runFind(direction)}
            onToggleCaseSensitive={() => { invalidateSearch(); setCaseSensitive((v) => !v); }}
            onToggleWholeWord={() => { invalidateSearch(); setWholeWord((v) => !v); }}
            onToggleRegex={toggleSearchRegex}
            onSearchAll={() => void runSearchAll()}
            onCancelSearch={cancelActiveSearch}
            onHarvest={() => void harvest()}
            onClose={closeSearch}
          />
        )}

        {searchOpen && results && hasFiles && (
          <SearchResults
            results={results}
            resultsInfo={resultsInfo}
            onShowMatch={(match) => void showListedMatch(match)}
            onClose={invalidateSearch}
          />
        )}

        {bookmarksOpen && activeTab && (
          <BookmarksPanel
            bookmarks={bookmarks[activeTab.meta.path] ?? []}
            onAdd={addBookmark}
            onClose={() => setBookmarksOpen(false)}
            onSeek={(offset) => void seekActiveFile(activeTab.fileId, offset)}
            onRemove={(offset) => removeBookmark(activeTab.meta.path, offset)}
          />
        )}

        {gotoOpen && hasFiles && (
          <GotoBar
            value={gotoValue}
            info={searchInfo}
            onValueInput={(value) => {
              requestGateRef.current.invalidateChannel("goto");
              if (value.length > GOTO_POSITION_INPUT_MAX_CODE_UNITS) {
                setSearchInfo(`Position input is limited to ${GOTO_POSITION_INPUT_MAX_CODE_UNITS} characters`);
                return;
              }
              setGotoValue(value);
              setSearchInfo("");
            }}
            onGo={() => void doGoto()}
            onClose={() => { requestGateRef.current.invalidateChannel("goto"); setGotoOpen(false); }}
          />
        )}

        {diffOpen && hasFiles && (
          <StagedEditsPanel
            mode={diffMode}
            stagedEdits={stagedEdits}
            onModeChange={setDiffMode}
            onClose={closeDiff}
            renderSideView={() => (
              <PanelErrorBoundary
                panelName="Side-by-side diff"
                resetKey={`${activeId ?? ""}:${activeSourceRefreshEpoch}:${status?.startByte ?? 0}`}
                onClose={closeDiff}
                onRetry={() => retryLazyPanel("diff")}
                onError={activePanelError}
              >
                <Suspense fallback={<div className="q-panel-loading" role="status">Loading side-by-side diff…</div>}>
                  <DiffView
                    key={(activeId ?? "") + ":" + (status?.startByte ?? 0)}
                    fileId={activeId ?? ""}
                    startByte={status?.startByte ?? 0}
                    theme={theme}
                    onError={activePanelError}
                  />
                </Suspense>
              </PanelErrorBoundary>
            )}
          />
        )}

        {toolsOpen && activeTab && (isCsv || isSql) && (
          <PanelErrorBoundary
            key={`data-tools:${activeTab.fileId}:${detected}:${activeSourceRefreshEpoch}`}
            panelName="Data tools"
            resetKey={`${activeTab.fileId}:${detected}:${activeSourceRefreshEpoch}`}
            onClose={closeToolsPanel}
            onRetry={() => retryLazyPanel("tools")}
            onError={activePanelError}
          >
            <Suspense fallback={<div className="q-panel-loading q-panel-loading-tools" role="status">Loading data tools…</div>}>
              <Tools
                key={`${activeTab.fileId}:${detected}:${activeSourceRefreshEpoch}`}
                fileId={activeTab.fileId}
                detected={activeTab.meta.detected}
                dialect={csvDialects[activeTab.fileId]}
                onDialectChange={(dialect) => updateCsvDialect(activeTab.fileId, dialect)}
                analysis={activeId ? analyses[activeId] ?? null : null}
                otherFiles={tabs.filter((t) => t.fileId !== activeTab.fileId).map((t) => ({ id: t.fileId, name: t.meta.path.replace(/^.*[\\/]/, ""), detected: t.meta.detected }))}
                onAnalyze={analyzeActiveView}
                activeJob={job}
                onCancelJob={cancelJob}
                onOperationStart={activeViewStart}
                onOperationComplete={activeViewComplete}
                onWorkbenchBusyChange={setOperationBusy}
                onNotice={activeViewNotice}
                onError={activeViewOwnedError}
                onClose={closeToolsPanel}
              />
            </Suspense>
          </PanelErrorBoundary>
        )}

        {!hasFiles && (
          <EmptyWorkspace
            path={path}
            pathInputInfo={pathInputInfo}
            busy={busy}
            onOpenDialog={() => void openViaDialog()}
            onPathInput={(value) => {
              if (value.length > SOURCE_PATH_INPUT_MAX_CODE_UNITS) {
                setPathInputInfo(`Source paths are limited to ${SOURCE_PATH_INPUT_MAX_CODE_UNITS} characters.`);
                return;
              }
              setPath(value);
              setPathInputInfo("");
            }}
            onOpenPath={() => void openPath()}
          />
        )}
        </div>
      </div>

      <StatusBar
        status={status}
        meta={activeTab?.meta ?? null}
        following={following}
        editMode={editMode}
        dirty={dirty}
        hasEdits={hasEdits}
        editCount={editCount}
        staging={staging}
      />
      </div>

      {paletteOpen && (
        <CommandPalette
          commands={commands}
          onClose={closeCommandPalette}
          returnFocusTo={paletteReturnFocusRef.current}
        />
      )}
      {helpOpen && (
        <PanelErrorBoundary
          panelName="Help"
          resetKey="help"
          onClose={closeHelp}
          onRetry={() => retryLazyPanel("help")}
          modal
          returnFocusTo={helpReturnFocusRef.current}
        >
          <Suspense fallback={(
            <LoadingHelpDialog
              onClose={closeHelp}
              returnFocusTo={helpReturnFocusRef.current}
            />
          )}>
            <Help onClose={closeHelp} returnFocusTo={helpReturnFocusRef.current} />
          </Suspense>
        </PanelErrorBoundary>
      )}
      {closeReview && !closeDecision && (
        <CloseReviewDialog scope={closeReview} dialogRef={closeReviewDialogRef} />
      )}
      {closeDecision && <UnsavedChangesDialog context={closeDecision} onChoose={chooseCloseDecision} />}
    </div>
  );
}

export default App;
