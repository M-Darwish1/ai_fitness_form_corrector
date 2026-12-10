import { describe, expect, it } from "vitest";
import { OneEuroFilter, SkeletonSmoother } from "../math";
import { AutoDetector } from "../detector";

describe("video loop time handling", () => {
  it("one-euro filter restarts instead of freezing when time rewinds", () => {
    const f = new OneEuroFilter();
    let v = 0;
    for (let i = 1; i <= 90; i++) v = f.update(0.9, i / 30);
    expect(v).toBeGreaterThan(0.4);

    // The clip looped: video time jumps back to 0.
    expect(f.update(0.0, 0.0)).toBe(0);
    expect(f.update(0.5, 1 / 30)).toBeGreaterThan(0.05);
  });

  it("skeleton smoother follows landmarks again after the clip loops", () => {
    const s = new SkeletonSmoother(1);
    const frame = (x: number): [number, number, number, number][] => [[x, x, 0, 0.9]];
    for (let i = 1; i <= 90; i++) s.update(frame(0.9), i / 30);
    const afterLoop = s.update(frame(0.1), 0.01);
    expect(afterLoop[0][0]).toBeCloseTo(0.1);
    expect(s.update(frame(0.2), 0.04)[0][0]).toBeGreaterThan(0.105);
  });

  it("auto detector drops its stale window on reset", () => {
    const d = new AutoDetector();
    const feat = {
      trunk: 80,
      knee: 120,
      elbow: 30,
      hip: 100,
      sho_y: 0.2,
      wri_y: 0.6,
      torso: 0.3,
      overhead: false,
      knee_split: 0.1,
    };
    for (let i = 1; i <= 90; i++) d.update(feat, i / 30);
    expect((d as unknown as { buf: unknown[] }).buf.length).toBeGreaterThan(0);
    d.reset();
    expect((d as unknown as { buf: unknown[] }).buf.length).toBe(0);
    expect(d.update(feat, 0.03)).toBe(null);
  });
});
