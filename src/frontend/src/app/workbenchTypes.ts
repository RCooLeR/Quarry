import type { FileMetaData, StagingStateData } from "../features/editor";
import type { ActiveRequestToken } from "../lib/requests/requestGeneration";

export interface Tab {
  fileId: string;
  meta: FileMetaData;
  startByte: number;
}

export interface PendingTabCloseFocus {
  fileId: string;
  invoker: HTMLElement;
  outcome: "removed" | "retained";
  replacementFileId?: string;
}

export interface StagedEditData {
  start: number;
  end: number;
  line: number;
  old: string;
  new: string;
}

export interface TabEditState {
  dirty: boolean;
  staging: StagingStateData | null;
}

export interface SearchContext {
  fileId: string;
  query: string;
  regex: boolean;
  caseSensitive: boolean;
  wholeWord: boolean;
}

export interface SearchResultsSession {
  request: ActiveRequestToken;
  context: SearchContext;
}

export interface ActiveInteractiveSearch {
  requestId: string;
  request: ActiveRequestToken;
}

export interface LineResolution {
  offset: number;
  resolvedLine: number;
  exact: boolean;
  found: boolean;
  indexComplete: boolean;
  limited: boolean;
}
export interface FileStateResult { size: number; modTimeNanos: number; sameOpenedFile: boolean; changedFromOpen: boolean; }
