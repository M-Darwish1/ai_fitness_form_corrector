import { useCallback, useEffect, useRef, useState } from "react";
import type React from "react";
import { FilesetResolver, PoseLandmarker } from "@mediapipe/tasks-vision";
import {
  EDGES,
  FAULT_REGIONS,
  FATIGUE_MSG,
  L_ANK,
  L_ELB,
  L_HIP,
  L_KNE,
  L_SHO,
  L_WRI,
  PHASE_LABELS,
  R_ANK,
  R_ELB,
  R_HIP,
  R_KNE,
  R_SHO,
  R_WRI,
  SIGNAL_REGION,
  SIGNAL_TRIPLET,
  SPECS,
  VIS_MIN,
  type ExerciseKey,
  type ExerciseSpec,
} from "../core/constants";
import { spokenCue } from "./spokenCues";
import {
  SkeletonSmoother,
  WorkingSideTracker,
  bodyAngles,
  type BodyAngles,
  type LandmarkTuple,
} from "../core/math";
import {
  FatigueMonitor,
  FeedbackEngine,
  LIVE_RULES,
  PlankTracker,
  RepCounter,
  repFaults,
  scoreRep,
  type FsmState,
} from "../core/fsm";
import {
  AutoDetector,
  MLDetector,
  TinyMLP,
  frameFeatures,
  type PortableModelJSON,
} from "../core/detector";
import { similarity } from "../core/dtw";

// Remote visitors (tunnel/deployment) fetch the ~11 MB wasm and ~5.7 MB model from CDNs
// instead of the host's slow upstream. Local runs keep using the bundled files.
const MEDIAPIPE_VERSION = "0.10.35";
const REMOTE_WASM_DIR = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${MEDIAPIPE_VERSION}/wasm`;
const REMOTE_MODEL_PATH =
  "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task";
const LOCAL_WASM_DIR = "/wasm";
const LOCAL_MODEL_PATH = "/pose_landmarker_lite.task";
// The model is ~5.7MB; on a slow link that can legitimately take minutes. Abort
// only when bytes stop arriving, never on a total duration, or a slow-but-alive
// download gets killed at 17% and restarts from zero forever.
const MODEL_STALL_TIMEOUT_MS = 25_000;
// Covers the wasm runtime fetch + landmarker init once the model is in memory.
const MODEL_INIT_TIMEOUT_MS = 180_000;

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = window.setTimeout(() => {
      // A late settlement must not surface as an unhandled rejection.
      promise.catch(() => undefined);
      reject(new Error("model init timeout"));
    }, ms);
    promise.then(
      (value) => {
        window.clearTimeout(timer);
        resolve(value);
      },
      (err) => {
        window.clearTimeout(timer);
        reject(err);
      },
    );
  });
}

export interface CoachSettings {
  cuesEnabled: boolean;
  voiceEnabled: boolean;
  voiceUri: string;
  lang: "en" | "ar";
}

export interface RepRecord {
  n: number;
  score: number;
  eccentric_s: number;
  concentric_s: number;
  min_angle: number;
  velocity: number;
  similarity: number | null;
  faults: string[];
  load_kg: number | null;
}

export interface CoachSnapshot {
  tracking: "none" | "partial" | "ok";
  missing: string[];
  phase: FsmState;
  phaseLabel: string;
  signalAngle: number | null;
  angles: BodyAngles | null;
  liveFaults: string[];
  cue: string;
  brightness: number;
  visibilityPct: number;
  heightPct: number;
  fps: number;
  plank: { total: number; streak: number; best: number };
  fatigueLoss: number;
  fatigueWarned: boolean;
  lastScore: number | null;
  lastTempo: [number, number] | null;
  lastSimilarity: number | null;
  detector: { backend: "ml" | "rules"; suggestion: string | null; confidence: number | null };
  reference: { score: number; recorded: string } | null;
  notice: string | null;
}

export interface ReferenceInfo {
  score: number;
  recorded: string;
  trajectory: number[];
}

interface Args {
  videoRef: React.RefObject<HTMLVideoElement | null>;
  canvasRef: React.RefObject<HTMLCanvasElement | null>;
  exercise: ExerciseKey;
  autoDetect: boolean;
  /** Auto-apply classifier suggestions; the coach gates this until the user has
   * counted reps or picked an exercise manually. */
  autoApply: boolean;
  active: boolean;
  settings: CoachSettings;
  loadKg: number | null;
  onDetected: (exercise: ExerciseKey) => void;
}

const ZERO_SNAPSHOT: CoachSnapshot = {
  tracking: "none",
  missing: [],
  phase: "IDLE",
  phaseLabel: "READY",
  signalAngle: null,
  angles: null,
  liveFaults: [],
  cue: "",
  brightness: 128,
  visibilityPct: 0,
  heightPct: 0,
  fps: 0,
  plank: { total: 0, streak: 0, best: 0 },
  fatigueLoss: 0,
  fatigueWarned: false,
  lastScore: null,
  lastTempo: null,
  lastSimilarity: null,
  detector: { backend: "rules", suggestion: null, confidence: null },
  reference: null,
  notice: null,
};

function freshEngine(sp: ExerciseSpec) {
  return {
    counter: sp.mode === "reps" ? new RepCounter(sp) : null,
    plank: new PlankTracker(160, 1),
    fatigue: new FatigueMonitor(0.2),
    feedback: new FeedbackEngine(3, 2.5),
    repTraj: [] as number[],
    lastSpoken: "",
    faults: [] as string[],
  };
}

export function usePoseCoach({
  videoRef,
  canvasRef,
  exercise,
  autoDetect,
  autoApply,
  active,
  settings,
  loadKg,
  onDetected,
}: Args) {
  const [snapshot, setSnapshot] = useState<CoachSnapshot>(ZERO_SNAPSHOT);
  const [reps, setReps] = useState<RepRecord[]>([]);
  const [modelState, setModelState] = useState<"idle" | "loading" | "ready" | "error">("idle");
  const [modelProgress, setModelProgress] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [referenceArmed, setReferenceArmed] = useState(false);

  const configRef = useRef<CoachSettings>(settings);
  configRef.current = settings;
  const loadRef = useRef<number | null>(loadKg);
  loadRef.current = loadKg;
  const autoRef = useRef(autoDetect);
  autoRef.current = autoDetect;
  const applyRef = useRef(autoApply);
  applyRef.current = autoApply;
  const detectedCbRef = useRef(onDetected);
  detectedCbRef.current = onDetected;
  const pendingDetectRef = useRef<{ key: string | null; hits: number; lastT: number }>({
    key: null,
    hits: 0,
    lastT: 0,
  });
  const specRef = useRef<ExerciseSpec>(SPECS[exercise]);
  specRef.current = SPECS[exercise];
  const exerciseRef = useRef(exercise);
  exerciseRef.current = exercise;

  const landmarkerRef = useRef<PoseLandmarker | null>(null);
  const smootherRef = useRef(new SkeletonSmoother(33));
  // Looser filter for the drawn skeleton: angles keep parity smoothing, the overlay
  // should hug the body instead of trailing it.
  const overlaySmootherRef = useRef(new SkeletonSmoother(33, 2.5, 0.35));
  // Monotonic analysis clock: video.currentTime rewinds on loop/seek and would
  // freeze the filters and the rep state machine.
  const clockRef = useRef({ lastRaw: -1, t: 0, lastTs: 0 });
  const lastFrameRef = useRef(-1);
  const lastDetectRef = useRef(0);
  const detectorRef = useRef<AutoDetector>(new AutoDetector());
  const detectorLoadedRef = useRef(false);
  const sideTrackerRef = useRef(new WorkingSideTracker());
  const refsRef = useRef<Record<string, ReferenceInfo>>({});
  const voicesRef = useRef<SpeechSynthesisVoice[]>([]);

  const engineRef = useRef(freshEngine(SPECS[exercise]));
  const statsRef = useRef({ fps: 0, lastT: 0, lastUi: 0, lastBright: 0 });
  const armedRef = useRef(false);
  const rafRef = useRef<number | null>(null);

  const publish = useCallback((patch: Partial<CoachSnapshot>) => {
    setSnapshot((prev) => ({ ...prev, ...patch }));
  }, []);

  // Rebuild the per-exercise state machine when the exercise changes.
  useEffect(() => {
    engineRef.current = freshEngine(SPECS[exercise]);
    smootherRef.current.reset();
    overlaySmootherRef.current.reset();
    sideTrackerRef.current.reset();
    clockRef.current = { lastRaw: -1, t: 0, lastTs: 0 };
    lastFrameRef.current = -1;
    detectorRef.current.reset();
    pendingDetectRef.current = { key: null, hits: 0, lastT: 0 };
    setReps([]);
    armedRef.current = false;
    setReferenceArmed(false);
    const current = refsRef.current[exercise] ?? null;
    setSnapshot({
      ...ZERO_SNAPSHOT,
      reference: current ? { score: current.score, recorded: current.recorded } : null,
    });
  }, [exercise]);

  // Load golden references once.
  useEffect(() => {
    let alive = true;
    fetch("/api/references", { credentials: "same-origin" })
      .then((r) => (r.ok ? r.json() : {}))
      .then((data: Record<string, ReferenceInfo>) => {
        if (!alive) return;
        refsRef.current = data;
        const current = data[exerciseRef.current] ?? null;
        publish({
          reference: current ? { score: current.score, recorded: current.recorded } : null,
        });
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [publish]);

  // Voice lists fill in asynchronously in Chrome; keep a live cache.
  useEffect(() => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    const synth = window.speechSynthesis;
    const refresh = () => {
      voicesRef.current = synth.getVoices();
    };
    refresh();
    synth.addEventListener?.("voiceschanged", refresh);
    return () => synth.removeEventListener?.("voiceschanged", refresh);
  }, []);

  const pickVoice = useCallback((lang: "ar" | "en"): SpeechSynthesisVoice | null => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return null;
    const voices = voicesRef.current.length
      ? voicesRef.current
      : window.speechSynthesis.getVoices();
    const cfg = configRef.current;
    if (cfg.voiceUri) {
      const exact = voices.find((v) => v.voiceURI === cfg.voiceUri);
      if (exact) return exact;
    }
    return voices.find((v) => v.lang.toLowerCase().startsWith(lang)) ?? null;
  }, []);

  const speak = useCallback(
    (text: string, spokenLang?: "ar" | "en") => {
      const cfg = configRef.current;
      if (!cfg.voiceEnabled || !text) return;
      if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
      const lang = spokenLang ?? cfg.lang;
      try {
        const utter = new SpeechSynthesisUtterance(text);
        utter.lang = lang === "ar" ? "ar-EG" : "en-US";
        utter.rate = 1.04;
        const voice = pickVoice(lang);
        if (voice) utter.voice = voice;
        window.speechSynthesis.cancel();
        window.speechSynthesis.speak(utter);
      } catch {
        // voice output is optional
      }
    },
    [pickVoice],
  );

  const speakCue = useCallback(
    (cue: string, rep?: number) => {
      if (!cue) return;
      const cfg = configRef.current;
      let lang: "ar" | "en" = cfg.lang;
      let text = spokenCue(cue, cfg.lang);
      if (cfg.lang === "ar" && !pickVoice("ar")) {
        // No Arabic voice installed: an audible English cue beats silence.
        lang = "en";
        text = cue;
      }
      speak(rep === undefined ? text : `${rep}. ${text}`, lang);
    },
    [speak, pickVoice],
  );

  // Load the pose model and the exercise classifier while the coach is active.
  useEffect(() => {
    if (!active) return;
    let cancelled = false;
    setModelState("loading");
    setModelProgress(null);
    setError(null);

    const isLocalHost =
      typeof window !== "undefined" &&
      ["localhost", "127.0.0.1", "::1"].includes(window.location.hostname);
    const sources = isLocalHost
      ? [{ wasm: LOCAL_WASM_DIR, model: LOCAL_MODEL_PATH }]
      : [
          { wasm: REMOTE_WASM_DIR, model: REMOTE_MODEL_PATH },
          { wasm: LOCAL_WASM_DIR, model: LOCAL_MODEL_PATH },
        ];

    // Download the model ourselves: one streamed fetch (so the GPU->CPU retry
    // never refetches it) and a visible progress fraction for the overlay.
    const fetchModelBuffer = async (url: string): Promise<Uint8Array> => {
      if (!cancelled) setModelProgress(0);
      const ctrl = new AbortController();
      let stallTimer: ReturnType<typeof setTimeout> | null = null;
      const armStall = () => {
        if (stallTimer) clearTimeout(stallTimer);
        stallTimer = setTimeout(
          () => ctrl.abort(new Error("model download stalled")),
          MODEL_STALL_TIMEOUT_MS,
        );
      };
      try {
        armStall();
        const res = await fetch(url, { signal: ctrl.signal });
        if (!res.ok) throw new Error(`model HTTP ${res.status}`);
        const total = Number(res.headers.get("content-length") ?? 0);
        const reader = res.body?.getReader();
        if (!reader) return new Uint8Array(await res.arrayBuffer());
        const chunks: Uint8Array[] = [];
        let got = 0;
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          armStall();
          if (value) {
            chunks.push(value);
            got += value.length;
            if (total > 0 && !cancelled) {
              setModelProgress(Math.min(got / total, 0.99));
            }
          }
        }
        const out = new Uint8Array(got);
        let off = 0;
        for (const chunk of chunks) {
          out.set(chunk, off);
          off += chunk.length;
        }
        return out;
      } finally {
        if (stallTimer) clearTimeout(stallTimer);
      }
    };

    const createLandmarker = (wasmDir: string, modelBuffer: Uint8Array) => {
      const options = (delegate: "GPU" | "CPU") => ({
        baseOptions: { modelAssetBuffer: modelBuffer, delegate },
        runningMode: "VIDEO" as const,
        numPoses: 1,
        minPoseDetectionConfidence: 0.5,
        minPosePresenceConfidence: 0.5,
        minTrackingConfidence: 0.5,
      });
      return FilesetResolver.forVisionTasks(wasmDir).then(async (vision) => {
        try {
          return await withTimeout(
            PoseLandmarker.createFromOptions(vision, options("GPU")),
            25000,
          );
        } catch {
          return await PoseLandmarker.createFromOptions(vision, options("CPU"));
        }
      });
    };

    const load = async () => {
      let lastError: unknown = null;
      for (const src of sources) {
        if (cancelled) return;
        try {
          const buffer = await fetchModelBuffer(src.model);
          if (cancelled) return;
          const landmarker = await withTimeout(
            createLandmarker(src.wasm, buffer),
            MODEL_INIT_TIMEOUT_MS,
          );
          if (cancelled) {
            landmarker.close();
            return;
          }
          landmarkerRef.current = landmarker;
          setModelProgress(null);
          setModelState("ready");
          return;
        } catch (err) {
          lastError = err;
        }
      }
      if (cancelled) return;
      setModelProgress(null);
      setModelState("error");
      setError(
        "The pose model could not load — the connection may be too slow. Try again, ideally on Wi-Fi.",
      );
      console.error(lastError);
    };

    void load();

    if (!detectorLoadedRef.current) {
      fetch("/classifier.json")
        .then((r) => (r.ok ? r.json() : null))
        .then((data: PortableModelJSON | null) => {
          if (data && Array.isArray(data.classes)) {
            detectorRef.current = new MLDetector(new TinyMLP(data));
            detectorLoadedRef.current = true;
          }
        })
        .catch(() => undefined);
    }

    return () => {
      cancelled = true;
      landmarkerRef.current?.close();
      landmarkerRef.current = null;
    };
  }, [active]);

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      landmarkerRef.current?.close();
      landmarkerRef.current = null;
    };
  }, []);

  const resetSet = useCallback(() => {
    engineRef.current = freshEngine(specRef.current);
    smootherRef.current.reset();
    overlaySmootherRef.current.reset();
    sideTrackerRef.current.reset();
    clockRef.current = { lastRaw: -1, t: 0, lastTs: 0 };
    lastFrameRef.current = -1;
    detectorRef.current.reset();
    pendingDetectRef.current = { key: null, hits: 0, lastT: 0 };
    setReps([]);
    setSnapshot((prev) => ({ ...ZERO_SNAPSHOT, reference: prev.reference, detector: prev.detector }));
  }, []);

  const recordReference = useCallback(() => {
    armedRef.current = true;
    setReferenceArmed(true);
  }, []);

  const dismissNotice = useCallback(() => {
    publish({ notice: null });
  }, [publish]);

  // Main detection loop.
  useEffect(() => {
    if (!active) return;
    let stopped = false;
    let offscreen: HTMLCanvasElement | null = null;
    let offCtx: CanvasRenderingContext2D | null = null;
    // The lite model only sees a 224 px crop internally, so feeding it a downscaled
    // frame avoids uploading a full 1080p/4K texture on every inference.
    let inferCanvas: HTMLCanvasElement | null = null;
    let inferCtx: CanvasRenderingContext2D | null = null;

    const loop = () => {
      if (stopped) return;
      rafRef.current = requestAnimationFrame(loop);
      const video = videoRef.current;
      const canvas = canvasRef.current;
      const landmarker = landmarkerRef.current;
      if (!video || !canvas || !landmarker) return;
      if (video.readyState < 2 || video.videoWidth === 0) return;

      const isCam = Boolean(video.srcObject);
      if (!isCam) {
        // Only analyse genuinely new frames while the clip plays.
        if (video.paused) return;
        if (video.currentTime === lastFrameRef.current) return;
        lastFrameRef.current = video.currentTime;
      } else {
        // The camera stream is re-analysed at most ~33 Hz; extra passes only add
        // latency on top of the model's own inference time.
        const gate = performance.now();
        if (gate - lastDetectRef.current < 30) return;
        lastDetectRef.current = gate;
      }

      const now = performance.now();
      const clock = clockRef.current;
      const rawT = isCam ? now / 1000 : video.currentTime;
      if (!isCam && clock.lastRaw >= 0 && rawT + 0.25 < clock.lastRaw) {
        // Loop restart or backward seek: stale filter timestamps freeze the skeleton
        // and poison the classifier window, so restart them.
        smootherRef.current.reset();
        overlaySmootherRef.current.reset();
        detectorRef.current.reset();
        clock.lastRaw = -1;
      }
      if (clock.lastRaw < 0) {
        clock.lastRaw = rawT;
      } else {
        const dt = Math.min(Math.max(rawT - clock.lastRaw, 0), 0.5);
        clock.lastRaw = rawT;
        clock.t += dt;
      }
      const t = clock.t;
      const ts = Math.max(clock.lastTs + 1, Math.round(now));
      clock.lastTs = ts;

      if (!inferCanvas) {
        inferCanvas = document.createElement("canvas");
        inferCtx = inferCanvas.getContext("2d");
      }
      if (!inferCtx) return;
      const MAX_INFER_W = 640;
      const infScale = Math.min(1, MAX_INFER_W / video.videoWidth);
      const iw = Math.max(1, Math.round(video.videoWidth * infScale));
      const ih = Math.max(1, Math.round(video.videoHeight * infScale));
      if (inferCanvas.width !== iw || inferCanvas.height !== ih) {
        inferCanvas.width = iw;
        inferCanvas.height = ih;
      }
      inferCtx.drawImage(video, 0, 0, iw, ih);

      let result;
      try {
        result = landmarker.detectForVideo(inferCanvas, ts);
      } catch {
        return;
      }

      // Cap the overlay backing store: painting a full 1080p/4K canvas every frame
      // is the main draw cost on phones.
      const overlayScale = Math.min(1, 960 / video.videoWidth);
      const cw = Math.max(1, Math.round(video.videoWidth * overlayScale));
      const ch = Math.max(1, Math.round(video.videoHeight * overlayScale));
      if (canvas.width !== cw || canvas.height !== ch) {
        canvas.width = cw;
        canvas.height = ch;
      }
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.clearRect(0, 0, canvas.width, canvas.height);

      const sp = specRef.current;
      const engine = engineRef.current;
      const landmarks = result.landmarks?.[0];

      if (!landmarks || landmarks.length < 33) {
        engine.faults = [];
        if (now - statsRef.current.lastUi > 120) {
          statsRef.current.lastUi = now;
          publish({
            tracking: "none",
            liveFaults: [],
            angles: null,
            signalAngle: null,
            phaseLabel: PHASE_LABELS[sp.concentric]["IDLE"],
          });
        }
        return;
      }

      const raw: LandmarkTuple[] = landmarks.map((p) => [p.x, p.y, p.z, p.visibility ?? 0]);
      const pts = smootherRef.current.update(raw, t);
      const drawPts = overlaySmootherRef.current.update(raw, t);
      const side = sideTrackerRef.current.update(pts, t);
      const ang = bodyAngles(pts, side);
      const signal = Number(ang[sp.signal as keyof BodyAngles]);

      // The model extrapolates joints that are out of frame, and the classifier
      // will confidently vote on those invented limbs — so nothing is counted,
      // scored or auto-detected while a required joint is missing.
      const missingRule: Array<[string, number[]]> =
        sp.signal === "elbow"
          ? [
              ["shoulders", [L_SHO, R_SHO]],
              ["elbows", [L_ELB, R_ELB]],
              ["wrists", [L_WRI, R_WRI]],
              ["hips", [L_HIP, R_HIP]],
            ]
          : [
              ["shoulders", [L_SHO, R_SHO]],
              ["hips", [L_HIP, R_HIP]],
              ["knees", [L_KNE, R_KNE]],
              ["ankles", [L_ANK, R_ANK]],
            ];
      const missing = missingRule
        .filter(([, idx]) => Math.max(pts[idx[0]][3], pts[idx[1]][3]) < VIS_MIN)
        .map(([name]) => name);
      const jointsVisible = missing.length === 0;

      if (sp.mode === "reps") {
        const counter = engine.counter;
        if (counter && jointsVisible) {
          const ev = counter.update(signal, t);
          if (counter.state !== "IDLE") engine.repTraj.push(signal);
          if (ev) {
            const faults = Array.from(new Set([...ev.faults, ...repFaults(sp, ev)])).sort();
            const score = scoreRep({ ...ev, faults });
            const velocity =
              Math.max(sp.lockout_above - ev.min_angle, 1) / Math.max(ev.concentric_s, 0.05);
            const trajectory = engine.repTraj.slice();
            engine.repTraj = [];
            let sim: number | null = null;
            const ref = refsRef.current[exerciseRef.current];
            if (ref && ref.trajectory?.length && trajectory.length >= 5) {
              sim = Math.round(similarity(trajectory, ref.trajectory));
            }
            const record: RepRecord = {
              n: ev.count,
              score,
              eccentric_s: ev.eccentric_s,
              concentric_s: ev.concentric_s,
              min_angle: ev.min_angle,
              velocity,
              similarity: sim,
              faults,
              load_kg: loadRef.current,
            };
            setReps((prev) => [...prev, record]);

            if (armedRef.current && trajectory.length >= 5) {
              armedRef.current = false;
              setReferenceArmed(false);
              void fetch("/api/references", {
                method: "POST",
                credentials: "same-origin",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  exercise: exerciseRef.current,
                  score: record.score,
                  trajectory,
                }),
              })
                .then(() => fetch("/api/references", { credentials: "same-origin" }))
                .then((r) => (r.ok ? r.json() : null))
                .then((data: Record<string, ReferenceInfo> | null) => {
                  if (!data) return;
                  refsRef.current = data;
                  const current = data[exerciseRef.current];
                  publish({
                    reference: current
                      ? { score: current.score, recorded: current.recorded }
                      : null,
                    notice: current ? `Golden rep saved — ${current.score}/100` : null,
                  });
                })
                .catch(() => undefined);
            }

            let cue = "";
            if (engine.fatigue.add(velocity)) {
              cue = FATIGUE_MSG;
              engine.feedback.current = cue;
              speakCue(cue);
            } else if (faults.length) {
              cue = engine.feedback.push(faults, t) ?? "";
              if (cue) speakCue(cue, record.n);
            } else {
              cue = engine.feedback.praise();
              speakCue(cue, record.n);
            }
            publish({
              lastScore: score,
              lastTempo: [record.eccentric_s, record.concentric_s],
              lastSimilarity: sim,
              fatigueLoss: engine.fatigue.loss,
              fatigueWarned: engine.fatigue.warned,
              cue,
              phaseLabel: PHASE_LABELS[sp.concentric][counter.state],
            });
          }
        }
      } else if (jointsVisible) {
        const plankBad = engine.plank.update(ang.body_line, t);
        if (plankBad) {
          engine.feedback.current = "Keep your body in a straight line.";
          speakCue(engine.feedback.current);
        }
      }

      const tracking = missing.length ? "partial" : "ok";

      const liveF = jointsVisible
        ? (LIVE_RULES[exerciseRef.current] ?? [])
            .filter(([, pred]) => pred(ang, engine.counter?.state ?? "IDLE"))
            .map(([fault]) => fault)
        : [];
      engine.faults = liveF;
      for (const fault of liveF) engine.counter?.noteFault(fault);

      const visMask = pts.map((p) => p[3] > VIS_MIN);
      const visibilityPct = (visMask.filter(Boolean).length / visMask.length) * 100;
      const ys = pts.filter((p) => p[3] > VIS_MIN).map((p) => p[1]);
      const heightPct = ys.length ? (Math.max(...ys) - Math.min(...ys)) * 100 : 0;

      if (now - statsRef.current.lastBright > 500) {
        statsRef.current.lastBright = now;
        if (!offscreen) {
          offscreen = document.createElement("canvas");
          offscreen.width = 64;
          offscreen.height = 36;
          offCtx = offscreen.getContext("2d", { willReadFrequently: true });
        }
        if (offCtx) {
          offCtx.drawImage(video, 0, 0, 64, 36);
          const data = offCtx.getImageData(0, 0, 64, 36).data;
          let sum = 0;
          for (let i = 0; i < data.length; i += 4) {
            sum += 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
          }
          publish({ brightness: Math.round(sum / (data.length / 4)) });
        }
      }

      // Detector votes on a 2 s window, every 0.5 s inside AutoDetector, and only
      // speaks once three consecutive classifications agree. While a set is live
      // (reps/hold already counted) a switch additionally needs three suggestion
      // events in a row, so one stray suggestion can't wipe a set — but a clip
      // that opened on the wrong default exercise can still correct itself
      // instead of staying stuck forever.
      const ml = detectorRef.current instanceof MLDetector ? detectorRef.current : null;
      const suggestion =
        autoRef.current && jointsVisible
          ? detectorRef.current.update(frameFeatures(ang, pts), t)
          : null;
      if (suggestion && suggestion in SPECS) {
        publish({
          detector: {
            backend: ml ? "ml" : "rules",
            suggestion,
            confidence: ml ? ml.lastConfidence : null,
          },
        });
        const counted = (engine.counter?.count ?? 0) > 0 || engine.plank.total > 1;
        if (applyRef.current && suggestion !== exerciseRef.current) {
          const pending = pendingDetectRef.current;
          // Only suggestions close in time chain together; pausing for a while
          // must restart the evidence count.
          if (pending.key === suggestion && t - pending.lastT <= 6) {
            pending.hits += 1;
          } else {
            pending.key = suggestion;
            pending.hits = 1;
          }
          pending.lastT = t;
          if (pending.hits >= (counted ? 3 : 1)) {
            pendingDetectRef.current = { key: null, hits: 0, lastT: 0 };
            detectedCbRef.current(suggestion as ExerciseKey);
          }
        } else {
          pendingDetectRef.current = { key: null, hits: 0, lastT: 0 };
        }
      }

      if (statsRef.current.lastT) {
        const inst = (1 / Math.max(now - statsRef.current.lastT, 1)) * 1000;
        statsRef.current.fps = statsRef.current.fps
          ? statsRef.current.fps * 0.9 + inst * 0.1
          : inst;
      }
      statsRef.current.lastT = now;

      if (now - statsRef.current.lastUi > 110) {
        statsRef.current.lastUi = now;
        setSnapshot((prev) => ({
          ...prev,
          tracking,
          missing,
          phase: engine.counter?.state ?? "IDLE",
          phaseLabel: PHASE_LABELS[sp.concentric][engine.counter?.state ?? "IDLE"],
          signalAngle: signal,
          angles: ang,
          liveFaults: liveF,
          cue: configRef.current.cuesEnabled ? engine.feedback.current : "",
          visibilityPct,
          heightPct,
          fps: Math.round(statsRef.current.fps),
          plank: { total: engine.plank.total, streak: engine.plank.streak, best: engine.plank.best },
          fatigueLoss: engine.fatigue.loss,
          fatigueWarned: engine.fatigue.warned,
          detector: ml
            ? {
                backend: "ml",
                suggestion: suggestion ?? prev.detector.suggestion,
                confidence: ml.lastConfidence ?? prev.detector.confidence,
              }
            : {
                backend: "rules",
                suggestion: suggestion ?? prev.detector.suggestion,
                confidence: null,
              },
        }));
      }

      drawOverlay(ctx, canvas, drawPts, engine.faults, sp.signal);
    };

    rafRef.current = requestAnimationFrame(loop);
    return () => {
      stopped = true;
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, [active, canvasRef, publish, speak, videoRef]);

  return {
    snapshot,
    reps,
    modelState,
    modelProgress,
    error,
    referenceArmed,
    resetSet,
    recordReference,
    dismissNotice,
  };
}

function drawOverlay(
  ctx: CanvasRenderingContext2D,
  canvas: HTMLCanvasElement,
  pts: LandmarkTuple[],
  faults: string[],
  signal: string,
) {
  const w = canvas.width;
  const h = canvas.height;
  const unit = Math.max(w / 640, 0.8);

  const hot = new Set<string>();
  for (const fault of faults) {
    for (const region of FAULT_REGIONS[fault] ?? []) {
      hot.add(region === "driver" ? SIGNAL_REGION[signal] ?? "trunk" : region);
    }
  }

  const regionEdges: Record<string, Array<[number, number]>> = {
    trunk: [[11, 12], [11, 23], [12, 24], [23, 24]],
    neck: [[7, 8], [7, 11], [8, 12]],
    legs: [[23, 25], [25, 27], [24, 26], [26, 28]],
    knees: [[23, 25], [25, 27], [24, 26], [26, 28]],
    arms: [[11, 13], [13, 15], [12, 14], [14, 16]],
    wrists: [[13, 15], [14, 16]],
    head: [[7, 8], [7, 11], [8, 12]],
  };
  const hotEdge = new Set<string>();
  for (const region of hot) {
    for (const [a, b] of regionEdges[region] ?? []) {
      hotEdge.add(`${Math.min(a, b)}-${Math.max(a, b)}`);
    }
  }

  ctx.lineCap = "round";
  for (const [a, b] of EDGES) {
    if (pts[a][3] < 0.25 || pts[b][3] < 0.25) continue;
    const key = `${Math.min(a, b)}-${Math.max(a, b)}`;
    const isHot = hotEdge.has(key);
    ctx.strokeStyle = isHot ? "rgba(251, 191, 36, 0.95)" : "rgba(255, 255, 255, 0.45)";
    ctx.lineWidth = (isHot ? 4.5 : 2.5) * unit;
    ctx.beginPath();
    ctx.moveTo(pts[a][0] * w, pts[a][1] * h);
    ctx.lineTo(pts[b][0] * w, pts[b][1] * h);
    ctx.stroke();
  }

  const triplet = SIGNAL_TRIPLET[signal];
  for (const idx of triplet?.[0] ?? []) {
    if (pts[idx][3] >= 0.3) {
      ctx.fillStyle = "rgba(96, 165, 250, 0.95)";
      ctx.beginPath();
      ctx.arc(pts[idx][0] * w, pts[idx][1] * h, 4 * unit, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  for (let i = 0; i < pts.length; i++) {
    if (pts[i][3] < 0.3) continue;
    const isSignal = triplet?.[0].includes(i) || triplet?.[1].includes(i);
    ctx.fillStyle = isSignal ? "rgba(96, 165, 250, 1)" : "rgba(255, 255, 255, 0.7)";
    ctx.beginPath();
    ctx.arc(pts[i][0] * w, pts[i][1] * h, (isSignal ? 3.5 : 2.2) * unit, 0, Math.PI * 2);
    ctx.fill();
  }
}
