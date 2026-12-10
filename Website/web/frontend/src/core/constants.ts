export const NOSE = 0;
export const L_EAR = 7;
export const R_EAR = 8;
export const L_SHO = 11;
export const R_SHO = 12;
export const L_ELB = 13;
export const R_ELB = 14;
export const L_WRI = 15;
export const R_WRI = 16;
export const L_HIP = 23;
export const R_HIP = 24;
export const L_KNE = 25;
export const R_KNE = 26;
export const L_ANK = 27;
export const R_ANK = 28;
export const L_HEE = 29;
export const R_HEE = 30;
export const L_TOE = 31;
export const R_TOE = 32;

export const VIS_MIN = 0.5;

export const EDGES: ReadonlyArray<readonly [number, number]> = [
  [L_SHO, R_SHO],
  [L_SHO, L_ELB],
  [L_ELB, L_WRI],
  [R_SHO, R_ELB],
  [R_ELB, R_WRI],
  [L_SHO, L_HIP],
  [R_SHO, R_HIP],
  [L_HIP, R_HIP],
  [L_HIP, L_KNE],
  [L_KNE, L_ANK],
  [R_HIP, R_KNE],
  [R_KNE, R_ANK],
  [L_ANK, L_HEE],
  [L_HEE, L_TOE],
  [R_ANK, R_HEE],
  [R_HEE, R_TOE],
];

export type ExerciseKey =
  | "squat"
  | "pushup"
  | "bench"
  | "deadlift"
  | "lunge"
  | "shoulder_press"
  | "curl"
  | "pullup"
  | "plank";

export type SignalKey = "knee" | "hip" | "elbow" | "body_line";

export interface ExerciseSpec {
  name: ExerciseKey;
  signal: SignalKey;
  start_below: number;
  bottom_below: number;
  lockout_above: number;
  concentric: "ascent" | "descent";
  min_rep_s: number;
  min_concentric_s: number;
  mode: "reps" | "hold";
  camera_hint: string;
}

export const SPECS: Record<ExerciseKey, ExerciseSpec> = {
  squat: {
    name: "squat",
    signal: "knee",
    start_below: 150,
    bottom_below: 100,
    lockout_above: 165,
    concentric: "ascent",
    min_rep_s: 0.8,
    min_concentric_s: 0.6,
    mode: "reps",
    camera_hint: "side or 45° front",
  },
  pushup: {
    name: "pushup",
    signal: "elbow",
    start_below: 140,
    bottom_below: 95,
    lockout_above: 155,
    concentric: "ascent",
    min_rep_s: 0.8,
    min_concentric_s: 0.4,
    mode: "reps",
    camera_hint: "side view",
  },
  bench: {
    name: "bench",
    signal: "elbow",
    start_below: 140,
    bottom_below: 90,
    lockout_above: 160,
    concentric: "ascent",
    min_rep_s: 0.8,
    min_concentric_s: 0.6,
    mode: "reps",
    camera_hint: "side, camera at head height",
  },
  deadlift: {
    name: "deadlift",
    signal: "hip",
    start_below: 150,
    bottom_below: 100,
    lockout_above: 165,
    concentric: "ascent",
    min_rep_s: 0.8,
    min_concentric_s: 0.6,
    mode: "reps",
    camera_hint: "side view",
  },
  lunge: {
    name: "lunge",
    signal: "knee",
    start_below: 150,
    bottom_below: 110,
    lockout_above: 165,
    concentric: "ascent",
    min_rep_s: 0.8,
    min_concentric_s: 0.6,
    mode: "reps",
    camera_hint: "side (45° front for knee tracking)",
  },
  shoulder_press: {
    name: "shoulder_press",
    signal: "elbow",
    start_below: 150,
    bottom_below: 100,
    lockout_above: 160,
    concentric: "ascent",
    min_rep_s: 0.8,
    min_concentric_s: 0.6,
    mode: "reps",
    camera_hint: "front view",
  },
  curl: {
    name: "curl",
    signal: "elbow",
    start_below: 140,
    bottom_below: 70,
    lockout_above: 155,
    concentric: "descent",
    min_rep_s: 0.8,
    min_concentric_s: 0.5,
    mode: "reps",
    camera_hint: "side view",
  },
  pullup: {
    name: "pullup",
    signal: "elbow",
    start_below: 140,
    bottom_below: 80,
    lockout_above: 160,
    concentric: "descent",
    min_rep_s: 0.8,
    min_concentric_s: 0.6,
    mode: "reps",
    camera_hint: "front view",
  },
  plank: {
    name: "plank",
    signal: "body_line",
    start_below: 0,
    bottom_below: 0,
    lockout_above: 0,
    concentric: "ascent",
    min_rep_s: 0.8,
    min_concentric_s: 0.6,
    mode: "hold",
    camera_hint: "side view",
  },
};

export const EXERCISE_KEYS: ReadonlyArray<ExerciseKey> = [
  "squat",
  "pushup",
  "bench",
  "deadlift",
  "lunge",
  "shoulder_press",
  "curl",
  "pullup",
  "plank",
];

export const EXERCISE_NAMES: Record<string, string> = {
  squat: "squat",
  pushup: "push-up",
  bench: "bench press",
  deadlift: "deadlift",
  lunge: "lunge",
  shoulder_press: "shoulder press",
  curl: "bicep curl",
  pullup: "pull-up",
  plank: "plank",
  auto: "Auto-detected",
};

export const FAULT_MSGS: Record<string, readonly [number, string, number]> = {
  back_lean: [0, "Straighten your back — chest up!", 25],
  back_round: [0, "Keep your back flat.", 30],
  body_sag: [0, "Keep your body in a straight line.", 25],
  knees_cave: [0, "Push your knees out — don't let them cave in.", 25],
  shallow: [1, "Go deeper — full range of motion.", 20],
  elbow_swing: [1, "Keep your elbows pinned to your sides.", 20],
  elbow_flare: [1, "Tuck your elbows closer to your body.", 15],
  torso_lean: [1, "Keep your torso upright.", 15],
  lean_back: [1, "Don't lean back — brace your core.", 15],
  uneven: [1, "Even it out — both sides together.", 15],
  chin: [1, "Pull higher — chin over the bar.", 15],
  shrug_neck: [1, "Keep your neck neutral.", 10],
  too_fast: [2, "Slow down — control the movement.", 10],
};

export const FAULT_NAMES: Record<string, string> = {
  back_lean: "back leaning",
  back_round: "rounded back",
  body_sag: "hips sagging",
  knees_cave: "knees caving in",
  knees_in: "knees caving in",
  shallow: "not deep enough",
  elbow_swing: "elbows swinging",
  elbow_flare: "elbows flaring",
  swing: "elbows swinging",
  torso_lean: "torso leaning",
  lean_back: "leaning back",
  uneven: "uneven sides",
  chin: "chin under bar",
  shrug_neck: "neck shrugged",
  too_fast: "too fast",
};

export const REGION_EDGES: Record<string, ReadonlyArray<readonly [number, number]>> = {
  trunk: [
    [L_SHO, L_HIP],
    [R_SHO, R_HIP],
    [L_SHO, R_SHO],
    [L_HIP, R_HIP],
  ],
  neck: [
    [L_EAR, L_SHO],
    [R_EAR, R_SHO],
  ],
  legs: [
    [L_HIP, L_KNE],
    [L_KNE, L_ANK],
    [R_HIP, R_KNE],
    [R_KNE, R_ANK],
  ],
  knees: [
    [L_HIP, L_KNE],
    [L_KNE, L_ANK],
    [R_HIP, R_KNE],
    [R_KNE, R_ANK],
  ],
  arms: [
    [L_SHO, L_ELB],
    [L_ELB, L_WRI],
    [R_SHO, R_ELB],
    [R_ELB, R_WRI],
  ],
  wrists: [
    [L_ELB, L_WRI],
    [R_ELB, R_WRI],
  ],
  head: [
    [L_EAR, L_SHO],
    [R_EAR, R_SHO],
  ],
};

export const FAULT_REGIONS: Record<string, ReadonlyArray<string>> = {
  back_lean: ["trunk"],
  back_round: ["trunk", "neck"],
  torso_lean: ["trunk"],
  lean_back: ["trunk"],
  body_sag: ["trunk", "legs"],
  knees_cave: ["knees"],
  shallow: ["driver"],
  too_fast: ["driver"],
  elbow_swing: ["arms"],
  elbow_flare: ["arms"],
  uneven: ["wrists"],
  chin: ["head", "arms"],
  shrug_neck: ["neck"],
};

export const SIGNAL_REGION: Record<string, string> = {
  knee: "legs",
  elbow: "arms",
  hip: "trunk",
  body_line: "trunk",
};

export const SIGNAL_TRIPLET: Record<
  string,
  readonly [readonly [number, number, number], readonly [number, number, number]]
> = {
  knee: [
    [L_HIP, L_KNE, L_ANK],
    [R_HIP, R_KNE, R_ANK],
  ],
  hip: [
    [L_SHO, L_HIP, L_KNE],
    [R_SHO, R_HIP, R_KNE],
  ],
  elbow: [
    [L_SHO, L_ELB, L_WRI],
    [R_SHO, R_ELB, R_WRI],
  ],
  body_line: [
    [L_SHO, L_HIP, L_ANK],
    [R_SHO, R_HIP, R_ANK],
  ],
};

export const PHASE_LABELS: Record<"ascent" | "descent", Record<string, string>> = {
  ascent: {
    IDLE: "READY",
    DESCENT: "LOWERING",
    BOTTOM: "BOTTOM",
    ASCENT: "LIFTING",
  },
  descent: {
    IDLE: "READY",
    DESCENT: "LIFTING",
    BOTTOM: "TOP",
    ASCENT: "LOWERING",
  },
};

export const FATIGUE_MSG = "You're slowing down — keep form tight or end the set.";

export const ML_CLASSES = [
  "curl",
  "deadlift",
  "lunge",
  "plank",
  "pullup",
  "pushup",
  "shoulder_press",
  "squat",
] as const;

export const FEAT_KEYS = [
  "trunk",
  "knee",
  "elbow",
  "hip",
  "sho_y",
  "wri_y",
  "torso",
  "overhead",
  "knee_split",
] as const;

export const NDIM = 4 * FEAT_KEYS.length + 2; // 38
export const REF_SAMPLES = 50;

export function scoreColorHex(score: number | null | undefined): string {
  if (score === null || score === undefined) return "#94a3b8";
  return score >= 85 ? "var(--accent-green)" : score >= 65 ? "#fbbf24" : "#f87171";
}

export function faultHumanName(key: string): string {
  return FAULT_NAMES[key] ?? key.replace(/_/g, " ");
}

export function exerciseHumanName(key: string): string {
  return EXERCISE_NAMES[key] ?? key.replace(/_/g, " ");
}
