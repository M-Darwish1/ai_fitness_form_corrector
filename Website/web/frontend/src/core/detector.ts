import {
  FEAT_KEYS,
  L_HIP,
  L_KNE,
  L_SHO,
  L_WRI,
  NDIM,
  R_HIP,
  R_KNE,
  R_SHO,
  R_WRI,
} from "./constants";
import type { BodyAngles, LandmarkTuple } from "./math";

export interface FrameFeatures {
  trunk: number;
  knee: number;
  elbow: number;
  hip: number;
  sho_y: number;
  wri_y: number;
  torso: number;
  overhead: boolean | number;
  knee_split: number;
}

export function frameFeatures(
  ang: BodyAngles,
  pts: ReadonlyArray<LandmarkTuple>,
): FrameFeatures {
  const shoY = (pts[L_SHO][1] + pts[R_SHO][1]) / 2.0;
  const hipY = (pts[L_HIP][1] + pts[R_HIP][1]) / 2.0;
  const wriY = (pts[L_WRI][1] + pts[R_WRI][1]) / 2.0;
  const torso = Math.max(Math.abs(hipY - shoY), 1e-3);
  return {
    trunk: ang.trunk_lean,
    knee: ang.knee,
    elbow: ang.elbow,
    hip: ang.hip,
    sho_y: shoY,
    wri_y: wriY,
    torso,
    overhead: wriY < shoY - 0.03,
    knee_split: Math.abs(pts[L_KNE][1] - pts[R_KNE][1]) / torso,
  };
}

export function windowFeatures(frames: ReadonlyArray<FrameFeatures>): number[] {
  const n = frames.length;
  const kCount = FEAT_KEYS.length; // 9
  const means = new Array<number>(kCount).fill(0);
  const stds = new Array<number>(kCount).fill(0);
  const mins = new Array<number>(kCount).fill(Infinity);
  const maxs = new Array<number>(kCount).fill(-Infinity);

  const vals: number[][] = frames.map((f) =>
    FEAT_KEYS.map((k) => {
      const raw = f[k];
      return typeof raw === "boolean" ? (raw ? 1.0 : 0.0) : Number(raw);
    }),
  );

  for (let r = 0; r < n; r++) {
    for (let c = 0; c < kCount; c++) {
      const v = vals[r][c];
      means[c] += v;
      if (v < mins[c]) mins[c] = v;
      if (v > maxs[c]) maxs[c] = v;
    }
  }
  for (let c = 0; c < kCount; c++) {
    means[c] /= n;
  }
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < kCount; c++) {
      const d = vals[r][c] - means[c];
      stds[c] += d * d;
    }
  }
  for (let c = 0; c < kCount; c++) {
    stds[c] = Math.sqrt(stds[c] / n); // population std matching numpy .std(0)
  }

  const torsoIdx = FEAT_KEYS.indexOf("torso");
  const shoIdx = FEAT_KEYS.indexOf("sho_y");
  const wriIdx = FEAT_KEYS.indexOf("wri_y");
  const torsoMean = Math.max(means[torsoIdx], 1e-3);
  const shoRom = (maxs[shoIdx] - mins[shoIdx]) / torsoMean;
  const wriRom = (maxs[wriIdx] - mins[wriIdx]) / torsoMean;

  const out = [...means, ...stds, ...mins, ...maxs, shoRom, wriRom];
  if (out.length !== NDIM) {
    throw new Error(`Expected ${NDIM} window features, got ${out.length}`);
  }
  return out;
}

export class AutoDetector {
  static readonly WINDOW_S = 2.0;
  static readonly VOTE_EVERY_S = 0.5;
  static readonly NEED_AGREE = 3;

  protected buf: Array<{ t: number; f: FrameFeatures }> = [];
  private votes: Array<string | null> = [];
  private nextVoteT = AutoDetector.WINDOW_S;
  lastConfidence: number | null = null;

  update(feat: FrameFeatures, t: number): string | null {
    this.buf.push({ t, f: feat });
    while (this.buf.length > 0 && t - this.buf[0].t > AutoDetector.WINDOW_S) {
      this.buf.shift();
    }
    if (t < this.nextVoteT || this.buf.length < 20) {
      return null;
    }
    this.nextVoteT = t + AutoDetector.VOTE_EVERY_S;
    const vote = this.classify();
    this.votes.push(vote);
    if (this.votes.length > AutoDetector.NEED_AGREE) {
      this.votes.shift();
    }
    if (
      this.votes.length === AutoDetector.NEED_AGREE &&
      vote !== null &&
      this.votes.every((v) => v === vote)
    ) {
      return vote;
    }
    return null;
  }

  reset(): void {
    this.buf = [];
    this.votes = [];
    this.nextVoteT = AutoDetector.WINDOW_S;
    this.lastConfidence = null;
  }

  protected classify(): string | null {
    const f = this.buf.map((item) => item.f);
    const n = f.length;
    const mean = (k: keyof FrameFeatures) =>
      f.reduce(
        (s, x) =>
          s + (typeof x[k] === "boolean" ? (x[k] ? 1 : 0) : Number(x[k])),
        0,
      ) / n;
    const max = (k: keyof FrameFeatures) =>
      Math.max(...f.map((x) => Number(x[k])));
    const min = (k: keyof FrameFeatures) =>
      Math.min(...f.map((x) => Number(x[k])));
    const rom = (k: keyof FrameFeatures) => max(k) - min(k);

    const torso = mean("torso");
    const trunkMean = mean("trunk");
    const trunkMax = max("trunk");
    const romKnee = rom("knee");
    const romElbow = rom("elbow");
    const romHip = rom("hip");
    const overhead = mean("overhead");
    const dispSho = rom("sho_y") / torso;
    const dispWri = rom("wri_y") / torso;
    const kneeSplit = max("knee_split");

    // Branch order mirrors Python AutoDetector._classify (source of truth):
    // horizontal body first, so a push-up window that happens to include knee
    // movement (knees-down push-ups, getting into position) stays a push-up.
    if (trunkMean > 55) {
      return romElbow > 25 ? "pushup" : "plank";
    }
    if (overhead > 0.7 && romElbow > 30) {
      return dispSho > 1.3 * dispWri ? "pullup" : "shoulder_press";
    }
    if (romKnee > 35) {
      if (trunkMax > 55) return "deadlift";
      if (kneeSplit > 0.35) return "lunge";
      return "squat";
    }
    if (trunkMax > 55 && romHip > 30) {
      return "deadlift";
    }
    if (romElbow > 40 && overhead < 0.3) {
      return "curl";
    }
    return null;
  }
}

export interface PortableModelJSON {
  schema?: number;
  classes: string[];
  feat_keys?: string[];
  min_proba?: number;
  W1: number[][];
  b1: number[];
  W2: number[][];
  b2: number[];
  mu: number[];
  sd: number[];
  manifest?: Record<string, unknown>;
}

export class TinyMLP {
  readonly classes: string[];
  readonly W1: number[][];
  readonly b1: number[];
  readonly W2: number[][];
  readonly b2: number[];
  readonly mu: number[];
  readonly sd: number[];
  readonly minProba: number;
  readonly manifest: Record<string, unknown>;

  constructor(data: PortableModelJSON) {
    this.classes = [...data.classes];
    this.W1 = data.W1;
    this.b1 = data.b1;
    this.W2 = data.W2;
    this.b2 = data.b2;
    this.mu = data.mu;
    this.sd = data.sd;
    this.minProba = data.min_proba ?? 0.75;
    this.manifest = data.manifest ?? { model_version: "unknown" };
  }

  predictProba(x: ReadonlyArray<number>): number[] {
    const nIn = this.mu.length;
    const nHid = this.b1.length;
    const nOut = this.b2.length;

    const xn = new Array<number>(nIn);
    for (let i = 0; i < nIn; i++) {
      xn[i] = (x[i] - this.mu[i]) / this.sd[i];
    }

    const h = new Array<number>(nHid);
    for (let j = 0; j < nHid; j++) {
      let acc = this.b1[j];
      for (let i = 0; i < nIn; i++) {
        acc += xn[i] * this.W1[i][j];
      }
      h[j] = acc > 0 ? acc : 0;
    }

    const z = new Array<number>(nOut);
    let zmax = -Infinity;
    for (let k = 0; k < nOut; k++) {
      let acc = this.b2[k];
      for (let j = 0; j < nHid; j++) {
        acc += h[j] * this.W2[j][k];
      }
      z[k] = acc;
      if (acc > zmax) zmax = acc;
    }

    const exps = new Array<number>(nOut);
    let sum = 0;
    for (let k = 0; k < nOut; k++) {
      const e = Math.exp(z[k] - zmax);
      exps[k] = e;
      sum += e;
    }
    return exps.map((e) => e / sum);
  }
}

export class MLDetector extends AutoDetector {
  readonly model: TinyMLP;

  constructor(model: TinyMLP) {
    super();
    this.model = model;
  }

  protected override classify(): string | null {
    const x = windowFeatures(this.buf.map((item) => item.f));
    const p = this.model.predictProba(x);
    let bestIdx = 0;
    for (let i = 1; i < p.length; i++) {
      if (p[i] > p[bestIdx]) bestIdx = i;
    }
    this.lastConfidence = p[bestIdx];
    return p[bestIdx] >= this.model.minProba
      ? this.model.classes[bestIdx]
      : null;
  }
}
