import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  AutoDetector,
  FatigueMonitor,
  OneEuroFilter,
  PlankTracker,
  RepCounter,
  SPECS,
  TinyMLP,
  WorkoutProgram,
  bodyAngles,
  dtwDistance,
  estimated1rm,
  hrZone,
  jointAngle,
  liveFaults,
  repFaults,
  resample,
  scoreRep,
  segmentVsVertical,
  sessionPrs,
  similarity,
  windowFeatures,
  type ExerciseKey,
  type FrameFeatures,
  type LandmarkTuple,
  type PortableModelJSON,
} from "../index";

interface FsmCase {
  name: string;
  exercise: ExerciseKey;
  fps: number;
  angles: number[];
  expected: {
    count: number;
    final_state: string;
    reps: Array<{
      n: number;
      duration_s: number;
      ecc_s: number;
      con_s: number;
      min_angle: number;
      full_depth: boolean;
    }>;
  };
}

interface PlankCase {
  name: string;
  fps: number;
  body_line: number[];
  expected: {
    total_s: number;
    best_s: number;
    cues: number;
  };
}

interface WindowFeatureCase {
  name: string;
  frames: FrameFeatures[];
  expected: { x: number[] };
}

interface DetectCase {
  fps: number;
  frames: FrameFeatures[];
  expected: { at_frame: number | null; exercise: string | null };
}

interface MlpCase {
  name: string;
  x: number[];
  expected: {
    argmax: number;
    confident: boolean;
    label: string;
    probs: number[];
  };
}

interface ParityFixtures {
  schema: number;
  tolerance: number;
  fsm_cases: FsmCase[];
  plank_cases: PlankCase[];
  window_feature_cases: WindowFeatureCase[];
  detect_cases: DetectCase[];
  mlp: {
    model: PortableModelJSON;
    cases: MlpCase[];
  };
}

const fixturesPath = path.resolve(
  __dirname,
  "../../../../../data/parity_fixtures.json",
);
const fixtures: ParityFixtures = JSON.parse(
  fs.readFileSync(fixturesPath, "utf-8"),
);
const TOL = fixtures.tolerance;

describe("Python parity fixtures (data/parity_fixtures.json)", () => {
  it.each(fixtures.fsm_cases)(
    "FSM parity: $name ($exercise)",
    (tc) => {
      const counter = new RepCounter(SPECS[tc.exercise]);
      const reps = [];
      for (let i = 0; i < tc.angles.length; i++) {
        const ev = counter.update(tc.angles[i], i / tc.fps);
        if (ev) reps.push(ev);
      }
      expect(counter.count).toBe(tc.expected.count);
      expect(counter.state).toBe(tc.expected.final_state);
      expect(reps.length).toBe(tc.expected.reps.length);
      for (let i = 0; i < reps.length; i++) {
        const got = reps[i];
        const exp = tc.expected.reps[i];
        expect(got.count).toBe(exp.n);
        expect(got.full_depth).toBe(exp.full_depth);
        expect(Math.abs(got.duration - exp.duration_s)).toBeLessThanOrEqual(TOL);
        expect(Math.abs(got.eccentric_s - exp.ecc_s)).toBeLessThanOrEqual(TOL);
        expect(Math.abs(got.concentric_s - exp.con_s)).toBeLessThanOrEqual(TOL);
        expect(Math.abs(got.min_angle - exp.min_angle)).toBeLessThanOrEqual(TOL);
      }
    },
  );

  it.each(fixtures.plank_cases)("PlankTracker parity: $name", (tc) => {
    const tracker = new PlankTracker();
    let cues = 0;
    for (let i = 0; i < tc.body_line.length; i++) {
      if (tracker.update(tc.body_line[i], i / tc.fps)) {
        cues += 1;
      }
    }
    expect(cues).toBe(tc.expected.cues);
    expect(Math.abs(tracker.total - tc.expected.total_s)).toBeLessThanOrEqual(TOL);
    expect(Math.abs(tracker.best - tc.expected.best_s)).toBeLessThanOrEqual(TOL);
  });

  it.each(fixtures.window_feature_cases)(
    "windowFeatures parity: $name",
    (tc) => {
      const got = windowFeatures(tc.frames);
      expect(got.length).toBe(tc.expected.x.length);
      for (let i = 0; i < got.length; i++) {
        expect(Math.abs(got[i] - tc.expected.x[i])).toBeLessThanOrEqual(TOL);
      }
    },
  );

  it.each(fixtures.detect_cases)(
    "AutoDetector parity: expected=$expected.exercise at=$expected.at_frame",
    (tc) => {
      const det = new AutoDetector();
      let foundAt: number | null = null;
      let foundEx: string | null = null;
      for (let i = 0; i < tc.frames.length; i++) {
        const res = det.update(tc.frames[i], i / tc.fps);
        if (res && foundEx === null) {
          foundEx = res;
          foundAt = i;
        }
      }
      expect(foundEx).toBe(tc.expected.exercise);
      expect(foundAt).toBe(tc.expected.at_frame);
    },
  );

  it.each(fixtures.mlp.cases)("TinyMLP parity: $name", (tc) => {
    const mlp = new TinyMLP(fixtures.mlp.model);
    const probs = mlp.predictProba(tc.x);
    let argmax = 0;
    for (let i = 1; i < probs.length; i++) {
      if (probs[i] > probs[argmax]) argmax = i;
    }
    expect(argmax).toBe(tc.expected.argmax);
    expect(mlp.classes[argmax]).toBe(tc.expected.label);
    expect(probs[argmax] >= mlp.minProba).toBe(tc.expected.confident);
    for (let i = 0; i < probs.length; i++) {
      expect(Math.abs(probs[i] - tc.expected.probs[i])).toBeLessThanOrEqual(TOL);
    }
  });
});

describe("Core geometry, rules, DTW, program & Epley helpers", () => {
  it("computes joint angles and vertical segments", () => {
    expect(jointAngle([0, 1], [0, 0], [1, 0])).toBeCloseTo(90, 5);
    expect(jointAngle([0, 1, 0], [0, 0, 0], [0, 2, 0])).toBeCloseTo(0, 5);
    expect(segmentVsVertical([0, 0], [0, 1])).toBeCloseTo(0, 5);
    expect(segmentVsVertical([1, 1], [0, 1])).toBeCloseTo(90, 5);
  });

  it("OneEuroFilter smooths static jitter", () => {
    const f = new OneEuroFilter(1.0, 0.02);
    const vals = [0.75, 0.65, 0.74, 0.66, 0.73, 0.67].map((v, i) =>
      f.update(v, i / 30),
    );
    expect(Math.abs(vals[vals.length - 1] - 0.7)).toBeLessThan(0.05);
  });

  it("scores reps, live faults, fatigue, and DTW similarity", () => {
    const ev = {
      count: 1,
      duration: 2.0,
      eccentric_s: 1.5,
      concentric_s: 0.4,
      min_angle: 115,
      full_depth: false,
      faults: ["knees_cave"],
      score: 100,
    };
    ev.faults = Array.from(
      new Set([...ev.faults, ...repFaults(SPECS.squat, ev)]),
    ).sort();
    expect(ev.faults).toEqual(["knees_cave", "shallow", "too_fast"]);
    expect(scoreRep(ev)).toBe(100 - 25 - 20 - 10);

    const fm = new FatigueMonitor();
    const fired = [10, 10, 10, 9, 8, 7, 5].map((v) => fm.add(v));
    expect(fired).toEqual([false, false, false, false, false, true, false]);

    const t50 = Array.from(
      { length: 50 },
      (_, i) => 130 + 45 * Math.cos((2 * Math.PI * i) / 50),
    );
    const t30 = Array.from(
      { length: 30 },
      (_, i) => 130 + 45 * Math.cos((2 * Math.PI * i) / 30),
    );
    expect(similarity(t50, t50)).toBe(100);
    expect(similarity(t30, t50)).toBeGreaterThanOrEqual(95);
    expect(dtwDistance([], [1])).toBe(Infinity);
    expect(resample([1, 2, 3], 50).length).toBe(50);
  });

  it("parses WorkoutProgram and computes Epley e1RM / PRs / HR zones", () => {
    const p = WorkoutProgram.parse(
      "Squats 2x5 rest 90, push-ups 2x15 rest 45, plank 1x40s rest 30",
    );
    expect(p.blocks.map((b) => b.exercise)).toEqual(["squat", "pushup", "plank"]);
    expect(() => WorkoutProgram.parse("yoga 3x10")).toThrow(/unknown exercise/);
    expect(() => WorkoutProgram.parse("squat 0x10")).toThrow(/sets must be 1-10/);

    const reps = [
      ...Array(5).fill({ load_kg: 60 }),
      ...Array(2).fill({ load_kg: 65 }),
    ];
    expect(estimated1rm(reps)).toBe(70);
    expect(
      sessionPrs(
        { summary: { reps: 9, e1rm_kg: 66 } },
        { reps: 8, e1rm_kg: 70, hold_s: 0, sessions: 1 },
      ),
    ).toEqual(["most reps in a session: 9"]);
    expect(hrZone(105, 190)).toBe(1);
    expect(hrZone(175, 190)).toBe(5);
  });

  it("evaluates bodyAngles & liveFaults on synthetic skeleton", () => {
    const pts: LandmarkTuple[] = Array.from({ length: 33 }, () => [0, 0, 0, 1]);
    pts[11] = [0.45, 0.25, 0, 1];
    pts[12] = [0.55, 0.25, 0, 1];
    pts[23] = [0.46, 0.5, 0, 1];
    pts[24] = [0.54, 0.5, 0, 1];
    pts[25] = [0.49, 0.7, 0, 1];
    pts[26] = [0.51, 0.7, 0, 1];
    pts[27] = [0.45, 0.9, 0, 1];
    pts[28] = [0.55, 0.9, 0, 1];
    const ang = bodyAngles(pts);
    expect(ang.valgus_ratio).toBeLessThan(0.7);
    expect(liveFaults("squat", ang, "BOTTOM")).toContain("knees_cave");
  });

  it("keeps horizontal-body windows a push-up even when knees move (Python branch order)", () => {
    const frames: FrameFeatures[] = Array.from({ length: 100 }, (_, i) => {
      const ph = Math.cos((2 * Math.PI * i) / 60);
      return {
        trunk: 75,
        knee: 150 + 22 * ph, // knees-down push-up: rom 44 > 35
        elbow: 125 + 35 * ph,
        hip: 170,
        sho_y: 0.4,
        wri_y: 0.6,
        torso: 0.18,
        overhead: 0,
        knee_split: 0.05,
      };
    });
    const det = new AutoDetector();
    let found: string | null = null;
    for (let i = 0; i < frames.length; i++) {
      found ??= det.update(frames[i], i / 30);
    }
    expect(found).toBe("pushup");
  });
});
