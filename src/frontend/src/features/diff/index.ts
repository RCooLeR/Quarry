// DiffView is a lazy panel: loader only (see features/csv/index.ts).
export const loadDiffView = () => import("./DiffView");
export { default as StagedEditsPanel } from "./StagedEditsPanel";
