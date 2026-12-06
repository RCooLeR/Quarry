import type { NormalizedSqlSummaryResult } from "../api/bridgePayloads";
import type { Command } from "../features/palette";
import { primaryShortcut } from "../lib/a11y/accessibilityNavigation";
import { fmtBytes } from "../lib/format/displayText";
import { boundedPaletteTables } from "../lib/limits/productLimits";
import type { MenuDef, MenuItem } from "./MenuBar";
import type { QuarryTheme, WorkspacePreferences } from "./workspacePrivacy";

/** Workbench state the menu bar and command palette render from. */
export interface WorkbenchMenuState {
  hasFiles: boolean;
  hasEdits: boolean;
  hasActiveTab: boolean;
  activeTabEditable: boolean;
  activeSourceSyncPending: boolean;
  recent: string[];
  workspacePreferences: WorkspacePreferences;
  editMode: boolean;
  diffOpen: boolean;
  sidebarCollapsed: boolean;
  xrayOn: boolean;
  bookmarksOpen: boolean;
  following: boolean;
  showByteOffsets: boolean;
  theme: QuarryTheme;
  hexView: boolean;
  gridView: boolean;
  isCsv: boolean;
  isSql: boolean;
  toolsOpen: boolean;
}

/** Workbench actions shared by menu items, palette commands and shortcuts. */
export interface WorkbenchMenuActions {
  openViaDialog: () => void;
  closeActiveTab: () => void;
  openRecent: (path: string) => void;
  saveCopy: () => void;
  discardEdits: () => void;
  toggleRememberWorkspacePaths: () => void;
  toggleAutomaticSessionRestore: () => void;
  clearRememberedWorkspaceData: () => void;
  openSearch: () => void;
  openGoto: () => void;
  toggleEdit: () => void;
  toggleDiff: () => void;
  toggleSidebar: () => void;
  toggleXray: () => void;
  toggleBookmarks: () => void;
  addBookmark: () => void;
  toggleFollowing: () => void;
  openCommandPalette: () => void;
  toggleByteOffsets: () => void;
  toggleTheme: () => void;
  showText: () => void;
  toggleHexView: () => void;
  toggleGridView: () => void;
  toggleToolsPanel: () => void;
  openToolsPanel: () => void;
  openHelp: () => void;
  showAbout: () => void;
}

function toolsMenuItems(state: WorkbenchMenuState, actions: WorkbenchMenuActions): MenuItem[] {
  if (state.isCsv) {
    return [
      { label: "CSV → SQL converter…", onClick: actions.openToolsPanel },
      { label: "CSV column tools…", onClick: actions.openToolsPanel },
    ];
  }
  if (state.isSql) {
    return [
      { label: "Analyze & extract tables…", onClick: actions.openToolsPanel },
      { label: "Find & replace…", onClick: actions.openToolsPanel },
    ];
  }
  return [{ label: "No data tools for this file type", disabled: true }];
}

export function buildWorkbenchMenus(state: WorkbenchMenuState, actions: WorkbenchMenuActions): MenuDef[] {
  const {
    hasFiles, hasEdits, hasActiveTab, activeTabEditable, activeSourceSyncPending, recent,
    workspacePreferences, editMode, diffOpen, sidebarCollapsed, xrayOn, bookmarksOpen, following,
    showByteOffsets, theme, hexView, gridView, isCsv, isSql, toolsOpen,
  } = state;
  return [
    {
      label: "File",
      items: [
        { label: "Open file…", shortcut: primaryShortcut("O"), onClick: actions.openViaDialog },
        { label: "Close tab", shortcut: primaryShortcut("W"), disabled: !hasActiveTab, onClick: actions.closeActiveTab },
        ...(recent.length > 0
          ? [
              { separator: true } as MenuItem,
              { label: workspacePreferences.rememberPaths ? "Recent files" : "Recent files (this session)", disabled: true } as MenuItem,
              ...recent.slice(0, 10).map((p) => ({
                label: "  " + p.replace(/^.*[\\/]/, ""),
                onClick: () => actions.openRecent(p),
              })),
            ]
          : []),
        { separator: true },
        { label: "Save copy…", disabled: !hasEdits, onClick: actions.saveCopy },
        { label: "Discard edits", disabled: !hasEdits, onClick: actions.discardEdits },
        { separator: true },
        { label: "Remember workspace paths", checked: workspacePreferences.rememberPaths, onClick: actions.toggleRememberWorkspacePaths },
        {
          label: "Restore remembered tabs on launch",
          checked: workspacePreferences.restoreSession,
          disabled: !workspacePreferences.rememberPaths,
          onClick: actions.toggleAutomaticSessionRestore,
        },
        { label: "Clear recent, session & bookmarks", onClick: actions.clearRememberedWorkspaceData },
      ],
    },
    {
      label: "Edit",
      items: [
        { label: "Find…", shortcut: primaryShortcut("F"), disabled: !hasFiles, onClick: actions.openSearch },
        { label: "Go to line / offset…", shortcut: primaryShortcut("G"), disabled: !hasFiles, onClick: actions.openGoto },
        { separator: true },
        { label: "Edit mode", checked: editMode, disabled: !activeTabEditable || activeSourceSyncPending, onClick: actions.toggleEdit },
        { label: "Diff panel", checked: diffOpen, disabled: !hasEdits, onClick: actions.toggleDiff },
      ],
    },
    {
      label: "View",
      items: [
        { label: "Sidebar", shortcut: primaryShortcut("B"), checked: !sidebarCollapsed, onClick: actions.toggleSidebar },
        { label: "File map (X-ray)", checked: xrayOn, onClick: actions.toggleXray },
        { label: "Bookmarks", disabled: !hasFiles, checked: bookmarksOpen, onClick: actions.toggleBookmarks },
        { label: "Add bookmark here", disabled: !hasActiveTab, onClick: actions.addBookmark },
        { label: "Follow tail (live)", disabled: !following && (!hasFiles || hasEdits), checked: following, onClick: actions.toggleFollowing },
        { label: "Command palette…", shortcut: primaryShortcut("P"), onClick: actions.openCommandPalette },
        { label: "Byte offsets in gutter", checked: showByteOffsets, onClick: actions.toggleByteOffsets },
        { label: "Light theme", checked: theme === "light", onClick: actions.toggleTheme },
        { separator: true },
        { label: "Plain text", checked: !hexView && !gridView, disabled: !hasFiles, onClick: actions.showText },
        { label: "Hex view", checked: hexView, disabled: !hasFiles || editMode, onClick: actions.toggleHexView },
        { label: "Grid view", checked: gridView, disabled: !isCsv || editMode, onClick: actions.toggleGridView },
        { separator: true },
        { label: "Data tools panel", checked: toolsOpen, disabled: !(isCsv || isSql), onClick: actions.toggleToolsPanel },
      ],
    },
    { label: "Tools", items: toolsMenuItems(state, actions) },
    {
      label: "Help",
      items: [
        { label: "Help & shortcuts…", shortcut: "F1", onClick: actions.openHelp },
        { separator: true },
        { label: "About Quarry", onClick: actions.showAbout },
      ],
    },
  ];
}

export function buildWorkbenchCommands(state: WorkbenchMenuState, actions: WorkbenchMenuActions): Command[] {
  const {
    hasFiles, hasEdits, hasActiveTab, activeTabEditable, activeSourceSyncPending, editMode,
    following, showByteOffsets, theme, isCsv, isSql,
  } = state;
  return [
    { id: "open", group: "File", label: "Open file…", hint: primaryShortcut("O"), run: actions.openViaDialog },
    { id: "close", group: "File", label: "Close tab", hint: primaryShortcut("W"), enabled: hasActiveTab, disabledReason: "No file is open", run: actions.closeActiveTab },
    { id: "savecopy", group: "File", label: "Save copy…", enabled: hasEdits, disabledReason: "No edits to save", run: actions.saveCopy },
    { id: "discard", group: "File", label: "Discard edits", enabled: hasEdits, disabledReason: "No edits to discard", run: actions.discardEdits },
    { id: "find", group: "Edit", label: "Find…", hint: primaryShortcut("F"), enabled: hasFiles, disabledReason: "No file is open", run: actions.openSearch },
    { id: "goto", group: "Edit", label: "Go to line / offset…", hint: primaryShortcut("G"), enabled: hasFiles, disabledReason: "No file is open", run: actions.openGoto },
    { id: "edit", group: "Edit", label: editMode ? "Turn editing off" : "Turn editing on", enabled: editMode || (activeTabEditable && !activeSourceSyncPending), disabledReason: activeSourceSyncPending ? "The refreshed file view is still synchronizing" : "This file cannot be edited safely", run: actions.toggleEdit },
    { id: "sidebar", group: "View", label: "Toggle sidebar", hint: primaryShortcut("B"), run: actions.toggleSidebar },
    { id: "theme", group: "View", label: theme === "light" ? "Switch to dark theme" : "Switch to light theme", run: actions.toggleTheme },
    { id: "byteoffsets", group: "View", label: showByteOffsets ? "Hide byte offsets in gutter" : "Show byte offsets in gutter", run: actions.toggleByteOffsets },
    { id: "bookmark", group: "View", label: "Add bookmark here", enabled: hasActiveTab, disabledReason: "No file is open", run: actions.addBookmark },
    { id: "bookmarks", group: "View", label: "Toggle bookmarks panel", enabled: hasFiles, disabledReason: "No file is open", run: actions.toggleBookmarks },
    { id: "follow", group: "View", label: following ? "Stop following tail" : "Follow tail (live)", enabled: following || (hasFiles && !hasEdits), disabledReason: hasEdits ? "Save or discard edits first" : "No file is open", run: actions.toggleFollowing },
    { id: "text", group: "View", label: "Plain text view", enabled: hasFiles, disabledReason: "No file is open", run: actions.showText },
    { id: "hex", group: "View", label: "Toggle hex view", enabled: hasFiles && !editMode, disabledReason: editMode ? "Turn editing off before changing the primary view" : "No file is open", run: actions.toggleHexView },
    { id: "grid", group: "View", label: "Toggle grid view", enabled: isCsv && !editMode, disabledReason: editMode ? "Turn editing off before changing the primary view" : "Grid view requires a CSV or TSV file", run: actions.toggleGridView },
    { id: "tools", group: "Tools", label: (isCsv || isSql) ? "Toggle data tools panel" : "Data tools (CSV/SQL only)", enabled: isCsv || isSql, disabledReason: "Data tools require a CSV, TSV, or SQL file", run: actions.toggleToolsPanel },
    { id: "help", group: "Help", label: "Help & shortcuts", hint: "F1", run: actions.openHelp },
  ];
}

/** "Jump to <table>" palette commands from the active file's cached SQL analysis. */
export function tableJumpCommands(analysis: NormalizedSqlSummaryResult, seekTo: (byte: number) => void): Command[] {
  const commands: Command[] = [];
  for (const t of boundedPaletteTables(analysis.tables)) {
    const off = t.createOffset >= 0 ? t.createOffset : t.insertOffset;
    if (off >= 0) {
      commands.push({ id: "tbl:" + t.name, group: "Table", label: "Jump to " + t.name, hint: fmtBytes(t.bytes), run: () => seekTo(off) });
    }
  }
  return commands;
}
