// CsvGrid is a lazy panel: export only its loader so a static import cannot
// pull the grid into the entry chunk.
export const loadCsvGrid = () => import("./CsvGrid");
