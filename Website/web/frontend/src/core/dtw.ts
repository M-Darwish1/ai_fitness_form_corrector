import { REF_SAMPLES } from "./constants";

/** Linearly resample a 1-D sequence to n points. */
export function resample(values: ReadonlyArray<number>, n = REF_SAMPLES): number[] {
  if (values.length === 0) return Array(n).fill(0);
  if (values.length === 1) return Array(n).fill(values[0]);
  if (n <= 1) return [values[0]];

  const out = new Array<number>(n);
  const srcMax = values.length - 1;
  const dstMax = n - 1;
  for (let i = 0; i < n; i++) {
    const pos = (i / dstMax) * srcMax;
    const lo = Math.floor(pos);
    const hi = Math.min(lo + 1, srcMax);
    const frac = pos - lo;
    out[i] = values[lo] * (1 - frac) + values[hi] * frac;
  }
  return out;
}

/** Dynamic-time-warping distance normalized by path-length bound (n+m). */
export function dtwDistance(
  a: ReadonlyArray<number>,
  b: ReadonlyArray<number>,
): number {
  const n = a.length;
  const m = b.length;
  if (n === 0 || m === 0) return Infinity;

  const D = Array.from({ length: n + 1 }, () =>
    new Float64Array(m + 1).fill(Infinity),
  );
  D[0][0] = 0.0;
  for (let i = 1; i <= n; i++) {
    for (let j = 1; j <= m; j++) {
      const cost = Math.abs(a[i - 1] - b[j - 1]);
      D[i][j] =
        cost + Math.min(D[i - 1][j], D[i][j - 1], D[i - 1][j - 1]);
    }
  }
  return D[n][m] / (n + m);
}

/** 0-100: how closely a rep's angle trajectory matches the reference. */
export function similarity(
  userTraj: ReadonlyArray<number>,
  refTraj: ReadonlyArray<number>,
  tolDeg = 25.0,
): number {
  const d = dtwDistance(resample(userTraj), resample(refTraj));
  return Math.round(Math.max(0.0, 1.0 - d / tolDeg) * 100);
}
