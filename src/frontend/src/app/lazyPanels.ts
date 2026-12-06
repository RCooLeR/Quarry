export type LazyPanel = "tools" | "csv" | "hex" | "diff" | "help";
export type LazyPanelEpochs = Record<LazyPanel, number>;

export const initialLazyPanelEpochs: LazyPanelEpochs = {
  tools: 0,
  csv: 0,
  hex: 0,
  diff: 0,
  help: 0,
};

/** Retry reducer: a new epoch makes App create a new React.lazy object for that panel. */
export function retryLazyPanelEpoch(current: LazyPanelEpochs, panel: LazyPanel): LazyPanelEpochs {
  return {
    ...current,
    [panel]: current[panel] + 1,
  };
}
