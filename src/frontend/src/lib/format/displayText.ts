/** Binary-unit size for the status bar and palette hints. */
export function fmtBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  const units = ["KiB", "MiB", "GiB", "TiB"];
  let v = n / 1024;
  let i = 0;
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i++;
  }
  return `${v.toFixed(v < 10 ? 2 : 1)} ${units[i]}`;
}

/** One-line, bounded preview of user text. */
export function snippet(value: unknown): string {
  return String(value ?? "").replace(/\n/g, "⏎").slice(0, 120);
}
