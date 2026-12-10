import { describe, expect, it } from "vitest";
import { WorkingSideTracker, bodyAngles, type LandmarkTuple } from "../math";

const L_HIP = 23;
const L_KNE = 25;
const L_ANK = 27;
const R_HIP = 24;
const R_KNE = 26;
const R_ANK = 28;

function base(): LandmarkTuple[] {
  return Array.from({ length: 33 }, () => [0.5, 0.5, 0, 0.95] as LandmarkTuple);
}

function pose(leftBent: boolean, rightBent: boolean): LandmarkTuple[] {
  const p = base();
  const kneeA = (bent: boolean): [number, number] =>
    bent ? [0.5, 0.6] : [0.5, 0.6];
  const ankleA = (bent: boolean): [number, number] => (bent ? [0.3, 0.5] : [0.5, 0.8]);
  p[L_HIP] = [0.5, 0.4, 0, 0.99];
  p[L_KNE] = [...kneeA(leftBent), 0, 0.99];
  p[L_ANK] = [...ankleA(leftBent), 0, 0.99];
  p[R_HIP] = [0.5, 0.4, 0, 0.8];
  p[R_KNE] = [...kneeA(rightBent), 0, 0.8];
  p[R_ANK] = [...ankleA(rightBent), 0, 0.8];
  return p;
}

describe("WorkingSideTracker", () => {
  it("locks onto the moving leg even when the other side is more visible", () => {
    const tracker = new WorkingSideTracker();
    let side: "L" | "R" = "L";
    // Left leg stays bent (higher visibility); right leg pumps 180 <-> 63.
    for (let i = 0; i < 40; i++) {
      const t = i * 0.05;
      side = tracker.update(pose(true, i % 2 === 0), t);
    }
    expect(side).toBe("R");
  });

  it("reports the tracked side angles through bodyAngles", () => {
    const p = pose(true, false);
    const angR = bodyAngles(p, "R");
    const angL = bodyAngles(p, "L");
    expect(angR.side).toBe("R");
    expect(angL.side).toBe("L");
    expect(angR.knee).toBeGreaterThan(170);
    expect(angL.knee).toBeLessThan(80);
  });

  it("reset returns to visibility-based choice", () => {
    const tracker = new WorkingSideTracker();
    tracker.update(pose(true, false), 0);
    tracker.reset();
    expect(tracker.update(pose(true, true), 0.05)).toBe("L");
  });
});
