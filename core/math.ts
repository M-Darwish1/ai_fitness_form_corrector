import {
  L_ANK,
  L_EAR,
  L_ELB,
  L_HIP,
  L_KNE,
  L_SHO,
  L_WRI,
  NOSE,
  R_ANK,
  R_EAR,
  R_ELB,
  R_HIP,
  R_KNE,
  R_SHO,
  R_WRI,
  VIS_MIN,
} from "./constants";

/** 4-tuple [x, y, z, visibility] matching pose_coach.py landmark rows. */
export type LandmarkTuple = [number, number, number, number];

export interface BodyAngles {
  side: "L" | "R";
  knee: number;
  hip: number;
  elbow: number;
  trunk_lean: number;
  upper_arm_swing: number;
  body_line: number;
  elbow_flare: number;
  neck: number;
  valgus_ratio: number;
  wrist_y_diff: number;
  nose_above_wrists: number;
}

export class OneEuroFilter {
  readonly minCutoff: number;
  readonly beta: number;
  readonly dCutoff: number;
  private xPrev: number | null = null;
  private dxPrev = 0.0;
  private tPrev: number | null = null;

  constructor(minCutoff = 1.0, beta = 0.02, dCutoff = 1.0) {
    this.minCutoff = minCutoff;
    this.beta = beta;
    this.dCutoff = dCutoff;
  }

  private static alpha(cutoff: number, dt: number): number {
    const tau = 1.0 / (2 * Math.PI * cutoff);
    return 1.0 / (1.0 + tau / dt);
  }

  update(x: number, t: number): number {
    if (this.tPrev === null || this.xPrev === null) {
      this.xPrev = x;
      this.dxPrev = 0.0;
      this.tPrev = t;
      return x;
    }
    if (t <= this.tPrev) {
      // A backwards clock (video loop / seek) would freeze the filter, so restart it.
      this.xPrev = x;
      this.dxPrev = 0.0;
      this.tPrev = t;
      return x;
    }
    const dt = Math.max(t - this.tPrev, 1e-6);
    const dx = (x - this.xPrev) / dt;
    const aD = OneEuroFilter.alpha(this.dCutoff, dt);
    const dxHat = aD * dx + (1 - aD) * this.dxPrev;
    const cutoff = this.minCutoff + this.beta * Math.abs(dxHat);
    const a = OneEuroFilter.alpha(cutoff, dt);
    const xHat = a * x + (1 - a) * this.xPrev;
    this.xPrev = xHat;
    this.dxPrev = dxHat;
    this.tPrev = t;
    return xHat;
  }

  reset(): void {
    this.xPrev = null;
    this.dxPrev = 0.0;
    this.tPrev = null;
  }
}

export class SkeletonSmoother {
  private filters: [OneEuroFilter, OneEuroFilter, OneEuroFilter][];
  private last: LandmarkTuple[];

  constructor(nLandmarks = 33, minCutoff = 1.0, beta = 0.02) {
    this.filters = Array.from({ length: nLandmarks }, () => [
      new OneEuroFilter(minCutoff, beta),
      new OneEuroFilter(minCutoff, beta),
      new OneEuroFilter(minCutoff, beta),
    ]);
    this.last = Array.from({ length: nLandmarks }, () => [0, 0, 0, 0]);
  }

  update(pts: ReadonlyArray<LandmarkTuple>, t: number): LandmarkTuple[] {
    const out: LandmarkTuple[] = pts.map((p) => [p[0], p[1], p[2], p[3]]);
    for (let i = 0; i < out.length; i++) {
      if (out[i][3] < VIS_MIN && this.last[i][3] >= VIS_MIN) {
        out[i] = [
          this.last[i][0],
          this.last[i][1],
          this.last[i][2],
          this.last[i][3],
        ];
        continue;
      }
      for (let c = 0; c < 3; c++) {
        out[i][c] = this.filters[i][c].update(out[i][c], t);
      }
    }
    this.last = out.map((p) => [p[0], p[1], p[2], p[3]]);
    return out;
  }

  reset(): void {
    for (const triple of this.filters) {
      triple[0].reset();
      triple[1].reset();
      triple[2].reset();
    }
    this.last = this.last.map(() => [0, 0, 0, 0]);
  }
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

/** Angle ABC in degrees at vertex b (2D or 3D points). */
export function jointAngle(
  a: ReadonlyArray<number>,
  b: ReadonlyArray<number>,
  c: ReadonlyArray<number>,
): number {
  const dims = Math.min(a.length, b.length, c.length, 3);
  let dot = 0;
  let normA = 0;
  let normC = 0;
  for (let i = 0; i < dims; i++) {
    const ba = a[i] - b[i];
    const bc = c[i] - b[i];
    dot += ba * bc;
    normA += ba * ba;
    normC += bc * bc;
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normC);
  if (denom < 1e-9) return 180.0;
  const cosang = clamp(dot / denom, -1.0, 1.0);
  return (Math.acos(cosang) * 180.0) / Math.PI;
}

/** Angle of segment vs the vertical axis (image coords, degrees). */
export function segmentVsVertical(
  pTop: ReadonlyArray<number>,
  pBottom: ReadonlyArray<number>,
): number {
  const vx = pTop[0] - pBottom[0];
  const vy = pTop[1] - pBottom[1];
  const n = Math.hypot(vx, vy);
  if (n < 1e-9) return 0.0;
  return (Math.acos(clamp(-vy / n, -1.0, 1.0)) * 180.0) / Math.PI;
}

export function pickSide(pts: ReadonlyArray<LandmarkTuple>): "L" | "R" {
  const left =
    (pts[L_SHO][3] +
      pts[L_ELB][3] +
      pts[L_HIP][3] +
      pts[L_KNE][3] +
      pts[L_ANK][3]) /
    5.0;
  const right =
    (pts[R_SHO][3] +
      pts[R_ELB][3] +
      pts[R_HIP][3] +
      pts[R_KNE][3] +
      pts[R_ANK][3]) /
    5.0;
  return left >= right ? "L" : "R";
}

function sideVisibility(pts: ReadonlyArray<LandmarkTuple>, side: "L" | "R"): number {
  const idx = side === "L" ? [L_SHO, L_ELB, L_HIP, L_KNE, L_ANK] : [R_SHO, R_ELB, R_HIP, R_KNE, R_ANK];
  return idx.reduce((s, i) => s + pts[i][3], 0) / idx.length;
}

/**
 * Locks the working side for unilateral moves (e.g. a one-legged squat): the leg
 * that actually travels through a range of motion wins over the more visible one.
 */
export class WorkingSideTracker {
  private buf: Array<{ t: number; l: number; r: number }> = [];
  private side: "L" | "R" | null = null;

  constructor(
    private readonly windowS = 1.5,
    private readonly marginDeg = 12,
  ) {}

  update(pts: ReadonlyArray<LandmarkTuple>, t: number): "L" | "R" {
    const l = jointAngle(pts[L_HIP], pts[L_KNE], pts[L_ANK]);
    const r = jointAngle(pts[R_HIP], pts[R_KNE], pts[R_ANK]);
    this.buf.push({ t, l, r });
    while (this.buf.length > 0 && t - this.buf[0].t > this.windowS) this.buf.shift();
    if (this.buf.length < 8 || this.side === null) {
      this.side = pickSide(pts);
      return this.side;
    }
    let minL = Infinity;
    let maxL = -Infinity;
    let minR = Infinity;
    let maxR = -Infinity;
    for (const row of this.buf) {
      if (row.l < minL) minL = row.l;
      if (row.l > maxL) maxL = row.l;
      if (row.r < minR) minR = row.r;
      if (row.r > maxR) maxR = row.r;
    }
    const romL = maxL - minL;
    const romR = maxR - minR;
    if (romL > romR + this.marginDeg) {
      this.side = "L";
    } else if (romR > romL + this.marginDeg) {
      this.side = "R";
    } else {
      // Similar movement on both legs: keep the side visible enough, with
      // hysteresis so visibility noise does not flip it every frame.
      const lv = sideVisibility(pts, "L");
      const rv = sideVisibility(pts, "R");
      if (this.side === "L" && rv > lv + 0.15) this.side = "R";
      else if (this.side === "R" && lv > rv + 0.15) this.side = "L";
    }
    return this.side;
  }

  reset(): void {
    this.buf = [];
    this.side = null;
  }
}

export function bodyAngles(
  pts: ReadonlyArray<LandmarkTuple>,
  side?: "L" | "R",
): BodyAngles {
  const s = side ?? pickSide(pts);
  const ear = s === "L" ? L_EAR : R_EAR;
  const [sho, elb, wri] =
    s === "L" ? [L_SHO, L_ELB, L_WRI] : [R_SHO, R_ELB, R_WRI];
  const [hip, kne, ank] =
    s === "L" ? [L_HIP, L_KNE, L_ANK] : [R_HIP, R_KNE, R_ANK];

  const p = (idx: number): [number, number, number] => [
    pts[idx][0],
    pts[idx][1],
    pts[idx][2],
  ];

  const valgusRatio =
    Math.min(pts[L_KNE][3], pts[R_KNE][3], pts[L_ANK][3], pts[R_ANK][3]) >
    VIS_MIN
      ? Math.abs(pts[L_KNE][0] - pts[R_KNE][0]) /
        Math.max(Math.abs(pts[L_ANK][0] - pts[R_ANK][0]), 1e-4)
      : 1.0;

  let wristYDiff = 0.0;
  let noseAboveWrists = 1.0;
  if (Math.min(pts[L_WRI][3], pts[R_WRI][3]) > VIS_MIN) {
    wristYDiff = Math.abs(pts[L_WRI][1] - pts[R_WRI][1]);
    noseAboveWrists = (pts[L_WRI][1] + pts[R_WRI][1]) / 2.0 - pts[NOSE][1];
  }

  return {
    side: s,
    knee: jointAngle(p(hip), p(kne), p(ank)),
    hip: jointAngle(p(sho), p(hip), p(kne)),
    elbow: jointAngle(p(sho), p(elb), p(wri)),
    trunk_lean: segmentVsVertical(p(sho), p(hip)),
    upper_arm_swing: segmentVsVertical(p(sho), p(elb)),
    body_line: jointAngle(p(sho), p(hip), p(ank)),
    elbow_flare: jointAngle(p(hip), p(sho), p(elb)),
    neck:
      pts[ear][3] > VIS_MIN
        ? jointAngle(p(ear), p(sho), p(hip))
        : 180.0,
    valgus_ratio: valgusRatio,
    wrist_y_diff: wristYDiff,
    nose_above_wrists: noseAboveWrists,
  };
}
