import { FileService } from "../../bindings/github.com/quarry/quarry-wails3";
import type { StagingStateData } from "../features/editor";
import type { FileStateResult } from "./workbenchTypes";

export const FileStateService = FileService as unknown as {
  FileState: (fileId: string) => Promise<FileStateResult>;
};
// PrepareEditSession is generated with the other bridge methods. Keep this
// narrow declaration next to the temporary service facets used by the
// workbench so frontend tests can mock only the capability under test.
export const EditPreparationService = FileService as unknown as {
  PrepareEditSession: (fileId: string) => Promise<StagingStateData>;
  ReleaseCleanEditSession: (fileId: string) => Promise<StagingStateData>;
};
