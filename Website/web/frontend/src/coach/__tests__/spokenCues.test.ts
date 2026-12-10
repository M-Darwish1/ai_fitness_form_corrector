import { describe, expect, it } from "vitest";
import { spokenCue } from "../spokenCues";
import { FATIGUE_MSG, FAULT_MSGS } from "../../core/constants";

describe("spokenCue", () => {
  it("leaves English cues untouched", () => {
    expect(spokenCue("Great form!", "en")).toBe("Great form!");
    expect(spokenCue(FATIGUE_MSG, "en-US")).toBe(FATIGUE_MSG);
  });

  it("translates every engine cue to Arabic", () => {
    const cues = [
      ...Object.values(FAULT_MSGS).map((msg) => msg[1]),
      FATIGUE_MSG,
      "Great form!",
    ];
    for (const cue of cues) {
      const ar = spokenCue(cue, "ar");
      expect(ar).not.toBe(cue);
      expect(ar).toMatch(/[\u0600-\u06FF]/);
    }
  });

  it("falls back to the original text when no translation exists", () => {
    expect(spokenCue("Rest over", "ar")).toBe("Rest over");
  });
});
