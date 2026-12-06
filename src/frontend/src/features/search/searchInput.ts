export const GOTO_POSITION_INPUT_MAX_CODE_UNITS = 128;

export function searchInputLimitMessage(useRegex: boolean): string {
  return useRegex
    ? "Regular-expression search text is limited to 64 KiB of UTF-8."
    : "Search text is limited to 1 MiB of UTF-8.";
}
