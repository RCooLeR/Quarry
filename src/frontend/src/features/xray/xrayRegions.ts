import type { NormalizedSqlSummaryResult } from "../../api/bridgePayloads";
import type { XRayRegion } from "./XRay";

export const MAX_XRAY_REGIONS = 512;

/** File-map regions from a cached SQL analysis, evenly sampled to a bounded count. */
export function xrayRegionsFromAnalysis(analysis: NormalizedSqlSummaryResult, fileSize: number): XRayRegion[] {
  const xrayRegions: XRayRegion[] = [];
  const sorted = analysis.tables
    .map((t) => ({ off: t.createOffset >= 0 ? t.createOffset : t.insertOffset, name: t.name, bytes: t.bytes }))
    .filter((t) => t.off >= 0)
    .sort((x, y) => x.off - y.off);
  const visibleRegions = sorted.length <= MAX_XRAY_REGIONS
    ? sorted
    : Array.from({ length: MAX_XRAY_REGIONS }, (_, index) => sorted[Math.floor((index * sorted.length) / MAX_XRAY_REGIONS)]);
  for (let i = 0; i < visibleRegions.length; i++) {
    const t = visibleRegions[i];
    const end = t.bytes > 0 ? t.off + t.bytes : visibleRegions[i + 1]?.off ?? fileSize;
    xrayRegions.push({ start: t.off, end, name: t.name });
  }
  return xrayRegions;
}
