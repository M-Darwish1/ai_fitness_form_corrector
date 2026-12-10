import { describe, expect, it } from "vitest";
import { SkeletonSmoother, bodyAngles } from "../math";
import type { LandmarkTuple } from "../math";
import { RepCounter } from "../fsm";
import { SPECS, VIS_MIN } from "../constants";
import type { ExerciseSpec } from "../constants";

// Side-view squat geometry: fixed ankle, hip drops straight down, knee solves
// so that |hip-knee| = |knee-ankle| = L.
const L = 0.17;
const ANKLE: [number, number] = [0.5, 0.82];

function squatFrame(hipY: number): LandmarkTuple[] {
  const pts: LandmarkTuple[] = Array.from({ length: 33 }, () => [0.5, 0.5, 0, 0.02]);
  const d = ANKLE[1] - hipY;
  const h = Math.sqrt(Math.max(L * L - (d / 2) * (d / 2), 0));
  const midY = (hipY + ANKLE[1]) / 2;
  const vis = 0.9;
  pts[23] = [0.5, hipY, 0, vis]; // L hip
  pts[25] = [0.5 + h, midY, 0, vis]; // L knee (forward)
  pts[27] = [ANKLE[0], ANKLE[1], 0, vis]; // L ankle
  pts[11] = [0.5, hipY - 0.18, 0, vis]; // L shoulder
  pts[13] = [0.52, hipY - 0.06, 0, vis]; // L elbow
  pts[15] = [0.52, hipY + 0.04, 0, vis]; // L wrist
  pts[7] = [0.5, hipY - 0.28, 0, vis]; // L ear
  pts[0] = [0.52, hipY - 0.3, 0, vis]; // nose
  // Right side stays low-visibility so pickSide selects the left.
  pts[24] = [0.5, hipY, 0, 0.05];
  pts[26] = [0.5 + h, midY, 0, 0.05];
  pts[28] = [ANKLE[0], ANKLE[1], 0, 0.05];
  pts[12] = [0.5, hipY - 0.18, 0, 0.05];
  pts[14] = [0.5, hipY - 0.06, 0, 0.05];
  pts[16] = [0.5, hipY + 0.04, 0, 0.05];
  pts[8] = [0.5, hipY - 0.28, 0, 0.05];
  return pts;
}

const STAND_Y = ANKLE[1] - 2 * L + 0.001; // ~171 deg knee
const BOTTOM_Y = 0.62; // ~72 deg knee

function hipTrajectory(t: number): number {
  const down = 0.9;
  const hold = 0.15;
  const up = 0.9;
  let phase: number;
  if (t < 0.4) phase = 0;
  else if (t < 0.4 + down) phase = (t - 0.4) / down;
  else if (t < 0.4 + down + hold) phase = 1;
  else if (t < 0.4 + down + hold + up) phase = 1 - (t - 0.4 - down - hold) / up;
  else phase = 0;
  const eased = 0.5 - 0.5 * Math.cos(Math.PI * phase);
  return STAND_Y + (BOTTOM_Y - STAND_Y) * eased;
}

function runPipeline(spec: ExerciseSpec): { kneeMin: number; reps: number } {
  const smoother = new SkeletonSmoother(33);
  const counter = new RepCounter(spec);
  let reps = 0;
  let kneeMin = 180;
  for (let i = 0; i <= 90; i++) {
    const t = i / 30;
    const pts = smoother.update(squatFrame(hipTrajectory(t)), t);
    const ang = bodyAngles(pts);
    expect(pts[25][3]).toBeGreaterThan(VIS_MIN);
    kneeMin = Math.min(kneeMin, ang.knee);
    const ev = counter.update(Number(ang[spec.signal as "knee"]), t);
    if (ev) reps += 1;
  }
  return { kneeMin, reps };
}

describe("synthetic squat rep pipeline", () => {
  it("counts a rep from raw geometry through smoothing and the FSM", () => {
    const { kneeMin, reps } = runPipeline(SPECS.squat);
    expect(kneeMin).toBeLessThan(110);
    expect(reps).toBe(1);
  });
});
