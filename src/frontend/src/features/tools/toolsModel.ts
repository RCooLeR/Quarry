// Bounds, option lists and pure helpers shared by the data tools panels.

export const DELIMS: { value: string; label: string }[] = [
  { value: ",", label: "Comma  ," },
  { value: "\t", label: "Tab  \\t" },
  { value: ";", label: "Semicolon  ;" },
  { value: "|", label: "Pipe  |" },
  { value: " ", label: "Space" },
];

export const SQL_TYPES = [
  "BIGINT", "INT", "SMALLINT", "DOUBLE", "DECIMAL(10,2)", "BOOLEAN",
  "DATE", "DATETIME", "TIMESTAMP", "VARCHAR(255)", "TEXT", "LONGTEXT", "BLOB",
];

export const SQL_TABLE_PAGE_SIZE = 200;
export const SQL_DIFF_NAME_LIMIT = 200;
export const SQL_DIFF_CHANGED_LIMIT = 100;
export const SQL_DIFF_DETAIL_LIMIT = 100;
export const TOOLS_CSV_COLUMN_DOM_LIMIT = 256;
export const TOOLS_CSV_WARNING_DOM_LIMIT = 64;
export const TOOLS_CSV_IDENTIFIER_INPUT_LIMIT = 256;
export const TOOLS_CSV_VALUE_INPUT_LIMIT = 64 * 1024;
export const TOOLS_CSV_NULL_TOKEN_LIMIT = 1024;

export function boundedToolsInput(value: string, limit: number): string {
  const bounded = value.slice(0, limit);
  if (bounded.length === 0) return bounded;
  const last = bounded.charCodeAt(bounded.length - 1);
  return last >= 0xD800 && last <= 0xDBFF ? bounded.slice(0, -1) : bounded;
}

export function parseToolsCsvNullValues(value: string): { values: string[]; overflow: boolean } {
  const segments = value.split(",", TOOLS_CSV_NULL_TOKEN_LIMIT + 1);
  return {
    values: segments.slice(0, TOOLS_CSV_NULL_TOKEN_LIMIT).map((segment) => segment.trim()).filter(Boolean),
    overflow: segments.length > TOOLS_CSV_NULL_TOKEN_LIMIT,
  };
}

export function boundedNames(values: string[], limit = SQL_DIFF_NAME_LIMIT): string {
  const visible = values.slice(0, limit);
  const remainder = values.length - visible.length;
  return visible.join(", ") + (remainder > 0 ? ` … and ${remainder} more` : "");
}

export function boundedItemNames(values: Array<{ name: string }>, limit = SQL_DIFF_NAME_LIMIT): string {
  const visible = values.slice(0, limit).map((value) => value.name);
  const remainder = values.length - visible.length;
  return visible.join(", ") + (remainder > 0 ? ` … and ${remainder} more` : "");
}

/** Compact size for the analyzed-table list ("—" for zero). */
export function fmtTableBytes(n: number): string {
  if (!n) return "—";
  if (n < 1024) return `${n} B`;
  const u = ["KB", "MB", "GB", "TB"];
  let v = n / 1024, i = 0;
  while (v >= 1024 && i < u.length - 1) { v /= 1024; i++; }
  return `${v.toFixed(v < 10 ? 1 : 0)} ${u[i]}`;
}

export function requireCsvSourceGeneration(generation: number | null | undefined, operation: string): number {
  if (!Number.isSafeInteger(generation) || (generation ?? 0) <= 0) {
    throw new Error(`${operation} is not bound to a valid CSV source generation. Refresh the CSV preview and try again.`);
  }
  return generation as number;
}

export interface OtherFile { id: string; name: string; detected: string; }
