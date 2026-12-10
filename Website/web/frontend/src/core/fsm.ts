import { ExerciseSpec, FAULT_MSGS } from "./constants";
import type { BodyAngles } from "./math";

export type FsmState = "IDLE" | "DESCENT" | "BOTTOM" | "ASCENT";

export interface RepEvent {
  count: number;
  duration: number;
  eccentric_s: number;
  concentric_s: number;
  min_angle: number;
  full_depth: boolean;
  faults: string[];
  score: number;
}

export class RepCounter {
  readonly spec: ExerciseSpec;
  state: FsmState = "IDLE";
  count = 0;
  tStart = 0.0;
  tBottom = 0.0;
  minAngle = 180.0;
  repFaultsSet: Set<string> = new Set();

  constructor(spec: ExerciseSpec) {
    this.spec = spec;
  }

  noteFault(fault: string): void {
    if (this.state !== "IDLE") {
      this.repFaultsSet.add(fault);
    }
  }

  update(angle: number, t: number): RepEvent | null {
    const sp = this.spec;
    if (this.state === "IDLE") {
      if (angle < sp.start_below) {
        this.state = "DESCENT";
        this.tStart = t;
        this.minAngle = angle;
        this.repFaultsSet = new Set();
      }
    } else if (this.state === "DESCENT") {
      this.minAngle = Math.min(this.minAngle, angle);
      if (angle < sp.bottom_below) {
        this.state = "BOTTOM";
        this.tBottom = t;
      } else if (angle > this.minAngle + 15) {
        this.state = "ASCENT";
        this.tBottom = t;
      }
    } else if (this.state === "BOTTOM") {
      this.minAngle = Math.min(this.minAngle, angle);
      if (angle > this.minAngle + 10) {
        this.state = "ASCENT";
      }
    } else if (this.state === "ASCENT") {
      if (angle > sp.lockout_above) {
        const dur = t - this.tStart;
        this.state = "IDLE";
        if (dur < sp.min_rep_s) {
          return null;
        }
        this.count += 1;
        const downS = this.tBottom - this.tStart;
        const upS = t - this.tBottom;
        const [ecc, con] =
          sp.concentric === "ascent" ? [downS, upS] : [upS, downS];
        return {
          count: this.count,
          duration: dur,
          eccentric_s: ecc,
          concentric_s: con,
          min_angle: this.minAngle,
          full_depth: this.minAngle < sp.bottom_below,
          faults: Array.from(this.repFaultsSet).sort(),
          score: 100,
        };
      }
    }
    return null;
  }
}

export class PlankTracker {
  readonly goodAbove: number;
  readonly graceS: number;
  total = 0.0;
  streak = 0.0;
  best = 0.0;
  badFor = 0.0;
  private tPrev: number | null = null;

  constructor(goodAbove = 160.0, graceS = 1.0) {
    this.goodAbove = goodAbove;
    this.graceS = graceS;
  }

  /** Returns true once when grace expires and a 'fix your line' cue should fire. */
  update(bodyLine: number, t: number): boolean {
    const dt = this.tPrev === null ? 0.0 : Math.max(t - this.tPrev, 0.0);
    this.tPrev = t;
    if (bodyLine >= this.goodAbove) {
      this.total += dt;
      this.streak += dt;
      this.best = Math.max(this.best, this.streak);
      this.badFor = 0.0;
      return false;
    }
    const wasOk = this.badFor <= this.graceS;
    this.badFor += dt;
    if (this.badFor > this.graceS) {
      this.streak = 0.0;
      return wasOk;
    }
    return false;
  }
}

export class FatigueMonitor {
  readonly threshold: number;
  vels: number[] = [];
  warned = false;
  loss = 0.0;

  constructor(threshold = 0.2) {
    this.threshold = threshold;
  }

  add(velocity: number): boolean {
    this.vels.push(velocity);
    if (this.vels.length < 4) return false;
    const base = Math.max(this.vels[0], this.vels[1], this.vels[2]);
    const cur = (this.vels[this.vels.length - 1] + this.vels[this.vels.length - 2]) / 2.0;
    this.loss = base > 0 ? Math.max(0.0, 1.0 - cur / base) : 0.0;
    if (this.loss > this.threshold && !this.warned) {
      this.warned = true;
      return true;
    }
    return false;
  }
}

const MOVING = new Set<FsmState>(["DESCENT", "BOTTOM", "ASCENT"]);

export type LiveRulePredicate = (a: BodyAngles, s: FsmState) => boolean;

export const LIVE_RULES: Record<string, ReadonlyArray<readonly [string, LiveRulePredicate]>> = {
  squat: [
    ["back_lean", (a, s) => MOVING.has(s) && a.trunk_lean > 50],
    ["knees_cave", (a, s) => (s === "BOTTOM" || s === "ASCENT") && a.valgus_ratio < 0.7],
  ],
  pushup: [
    ["body_sag", (a, s) => MOVING.has(s) && a.body_line < 155],
    ["elbow_flare", (a, s) => s === "BOTTOM" && a.elbow_flare > 100],
  ],
  bench: [["uneven", (a, s) => MOVING.has(s) && a.wrist_y_diff > 0.08]],
  deadlift: [["back_round", (a, s) => MOVING.has(s) && a.neck < 150]],
  lunge: [["torso_lean", (a, s) => MOVING.has(s) && a.trunk_lean > 30]],
  shoulder_press: [
    ["lean_back", (a, s) => MOVING.has(s) && a.trunk_lean > 20],
    ["uneven", (a, s) => MOVING.has(s) && a.wrist_y_diff > 0.08],
  ],
  curl: [
    ["elbow_swing", (a, s) => MOVING.has(s) && a.upper_arm_swing > 25],
    ["torso_lean", (a, s) => MOVING.has(s) && a.trunk_lean > 20],
  ],
  pullup: [
    ["chin", (a, s) => s === "BOTTOM" && a.nose_above_wrists < 0],
    ["uneven", (a, s) => MOVING.has(s) && a.wrist_y_diff > 0.1],
  ],
  plank: [["shrug_neck", (a) => a.neck < 140]],
};

export function liveFaults(
  exercise: string,
  ang: BodyAngles,
  state: FsmState,
): string[] {
  const rules = LIVE_RULES[exercise] ?? [];
  const out: string[] = [];
  for (const [fault, pred] of rules) {
    if (pred(ang, state)) out.push(fault);
  }
  return out;
}

export function repFaults(spec: ExerciseSpec, ev: RepEvent): string[] {
  const f: string[] = [];
  if (!ev.full_depth) f.push("shallow");
  if (ev.concentric_s < spec.min_concentric_s) f.push("too_fast");
  return f;
}

export function scoreRep(ev: RepEvent): number {
  const totalPenalty = ev.faults.reduce(
    (sum, f) => sum + (FAULT_MSGS[f]?.[2] ?? 0),
    0,
  );
  return Math.max(0, 100 - totalPenalty);
}

export class FeedbackEngine {
  readonly cooldown: number;
  readonly holdS: number;
  private lastSaid: Record<string, number> = {};
  current = "";
  private since = -1e9;
  private t = -1e9;

  constructor(cooldown = 3.0, holdS = 2.5) {
    this.cooldown = cooldown;
    this.holdS = holdS;
  }

  push(faults: ReadonlyArray<string>, t: number): string | null {
    this.t = t;
    const ordered = [...faults].sort(
      (a, b) => (FAULT_MSGS[a]?.[0] ?? 99) - (FAULT_MSGS[b]?.[0] ?? 99),
    );
    for (const fault of ordered) {
      const last = this.lastSaid[fault] ?? -1e9;
      if (t - last >= this.cooldown) {
        this.lastSaid[fault] = t;
        this.current = FAULT_MSGS[fault]?.[1] ?? fault;
        this.since = t;
        return this.current;
      }
    }
    if (faults.length === 0 && t - this.since >= this.holdS) {
      this.current = "";
    }
    return null;
  }

  praise(): string {
    this.current = "Great form!";
    this.since = this.t;
    return this.current;
  }
}
