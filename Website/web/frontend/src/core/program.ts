import { ExerciseKey, SPECS, exerciseHumanName } from "./constants";

const EX_ALIASES: Record<string, ExerciseKey> = {
  push_up: "pushup",
  bench_press: "bench",
  bicep_curl: "curl",
  biceps_curl: "curl",
  pull_up: "pullup",
  chin_up: "pullup",
  overhead_press: "shoulder_press",
  ohp: "shoulder_press",
  military_press: "shoulder_press",
  press: "shoulder_press",
};

const BLOCK_RE =
  /^\s*([A-Za-z][A-Za-z _-]*?)\s*(\d+)\s*[x×]\s*(\d+)\s*(s|sec|secs|seconds)?\s*(?:rest\s*(\d+)\s*(?:s|sec|secs|seconds)?)?\s*$/i;

export function normalizeExerciseName(name: string): ExerciseKey | null {
  const n = name
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, "_")
    .replace(/^_+|_+$/g, "");
  const cands = [n, n.endsWith("s") ? n.slice(0, -1) : n];
  for (const cand of cands) {
    if (cand in SPECS) return cand as ExerciseKey;
    if (cand in EX_ALIASES) return EX_ALIASES[cand];
  }
  return null;
}

export interface ProgramBlock {
  exercise: ExerciseKey;
  sets: number;
  rest_s: number;
  reps?: number;
  hold_s?: number;
}

export interface ProgramStatus {
  exercise: ExerciseKey;
  set: number;
  sets: number;
  block: number;
  blocks: number;
  target: string;
}

export class WorkoutProgram {
  readonly blocks: ProgramBlock[];
  bi = 0;
  si = 1;

  constructor(blocks: ProgramBlock[]) {
    this.blocks = blocks;
  }

  static parse(text: string): WorkoutProgram {
    const blocks: ProgramBlock[] = [];
    const parts = String(text).split(/[,;\n]|\bthen\b/i);
    for (const raw of parts) {
      if (!raw.trim()) continue;
      const m = BLOCK_RE.exec(raw);
      if (!m) {
        throw new Error(
          `can't read '${raw.trim()}' — use e.g. 'squat 3x10 rest 60' or 'plank 2x40s'`,
        );
      }
      const [, name, setsStr, numStr, secs, restStr] = m;
      const ex = normalizeExerciseName(name);
      if (!ex) {
        throw new Error(
          `unknown exercise '${name.trim()}' — I know ${Object.keys(SPECS)
            .sort()
            .join(", ")}`,
        );
      }
      const sets = parseInt(setsStr, 10);
      const num = parseInt(numStr, 10);
      const hold = Boolean(secs) || SPECS[ex].mode === "hold";
      if (sets < 1 || sets > 10) {
        throw new Error(`sets must be 1-10 (got ${sets})`);
      }
      if (hold && (num < 5 || num > 600)) {
        throw new Error(`hold must be 5-600 seconds (got ${num})`);
      }
      if (!hold && (num < 1 || num > 100)) {
        throw new Error(`reps must be 1-100 (got ${num})`);
      }
      const restS = restStr ? Math.min(parseInt(restStr, 10), 900) : 60;
      const b: ProgramBlock = { exercise: ex, sets, rest_s: restS };
      if (hold) b.hold_s = num;
      else b.reps = num;
      blocks.push(b);
    }
    if (blocks.length === 0) {
      throw new Error("empty plan");
    }
    return new WorkoutProgram(blocks);
  }

  get current(): ProgramBlock | null {
    return this.bi < this.blocks.length ? this.blocks[this.bi] : null;
  }

  static targetText(b: ProgramBlock): string {
    return b.hold_s !== undefined ? `${b.hold_s} second hold` : `${b.reps} reps`;
  }

  overview(): string {
    return this.blocks
      .map(
        (b) =>
          `${b.exercise.replace(/_/g, " ")} ${b.sets}x${
            b.hold_s !== undefined ? `${b.hold_s}s` : String(b.reps)
          }`,
      )
      .join(", ");
  }

  describe(): string | null {
    const b = this.current;
    if (!b) return null;
    return `block ${this.bi + 1}/${this.blocks.length} ${b.exercise} set ${this.si}/${b.sets} (${WorkoutProgram.targetText(b)})`;
  }

  status(): ProgramStatus | null {
    const b = this.current;
    if (!b) return null;
    return {
      exercise: b.exercise,
      set: this.si,
      sets: b.sets,
      block: this.bi + 1,
      blocks: this.blocks.length,
      target: WorkoutProgram.targetText(b),
    };
  }

  onSetDone(): [string, number, "same" | "next" | "done"] {
    const b = this.blocks[this.bi];
    if (this.si < b.sets) {
      this.si += 1;
      return [
        `Set ${this.si - 1} of ${b.sets} done — rest ${b.rest_s} seconds, then set ${this.si}: ${WorkoutProgram.targetText(b)}.`,
        b.rest_s,
        "same",
      ];
    }
    this.bi += 1;
    this.si = 1;
    if (this.bi >= this.blocks.length) {
      return [
        "Workout complete — that was the last set. Amazing work today!",
        0,
        "done",
      ];
    }
    const nb = this.blocks[this.bi];
    return [
      `${exerciseHumanName(b.exercise)} done! Rest ${b.rest_s} seconds, then ${exerciseHumanName(nb.exercise)}: ${nb.sets} sets of ${WorkoutProgram.targetText(nb)}.`,
      b.rest_s,
      "next",
    ];
  }
}

/** Epley e1RM from heaviest load and reps done at it: load * (1 + min(reps, 30)/30). */
export function estimated1rm(
  reps: ReadonlyArray<{ load_kg?: number | null }>,
): number | null {
  const byLoad = new Map<number, number>();
  for (const r of reps) {
    if (r.load_kg && r.load_kg > 0) {
      byLoad.set(r.load_kg, (byLoad.get(r.load_kg) ?? 0) + 1);
    }
  }
  if (byLoad.size === 0) return null;
  let best = 0;
  for (const [kg, n] of byLoad.entries()) {
    const est = kg * (1 + Math.min(n, 30) / 30);
    if (est > best) best = est;
  }
  return Math.round(best * 10) / 10;
}

export interface PersonalBests {
  reps: number;
  e1rm_kg: number;
  hold_s: number;
  sessions: number;
}

export function sessionPrs(
  summary: {
    summary?: { reps?: number | null; e1rm_kg?: number | null };
    plank?: { total_hold_s?: number | null } | null;
  },
  bests: PersonalBests,
): string[] {
  const prs: string[] = [];
  if (!bests.sessions) return prs;
  const sm = summary.summary ?? {};
  if ((sm.reps ?? 0) > bests.reps) {
    prs.push(`most reps in a session: ${sm.reps}`);
  }
  if ((sm.e1rm_kg ?? 0) > bests.e1rm_kg) {
    prs.push(`estimated 1RM: ${sm.e1rm_kg} kg`);
  }
  const pl = summary.plank ?? {};
  if ((pl.total_hold_s ?? 0) > bests.hold_s) {
    prs.push(`longest hold: ${pl.total_hold_s} s`);
  }
  return prs;
}

export function hrZone(bpm: number, maxHr = 190): 1 | 2 | 3 | 4 | 5 {
  const pct = bpm / Math.max(maxHr, 100);
  if (pct < 0.6) return 1;
  if (pct < 0.7) return 2;
  if (pct < 0.8) return 3;
  if (pct < 0.9) return 4;
  return 5;
}
