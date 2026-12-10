import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import {
  Activity,
  AlertTriangle,
  Camera,
  CameraOff,
  CheckCircle2,
  ChevronRight,
  Download,
  Eye,
  Heart,
  Keyboard,
  Loader2,
  Mic,
  MonitorPlay,
  Play,
  RotateCcw,
  Save,
  Square,
  SwitchCamera,
  Timer,
  Upload,
  Video,
  Volume2,
  VolumeX,
} from "lucide-react";
import { PageHeader, SectionCard, Chip, ScoreRing, inputCls, Modal, Segmented } from "../components/ui";
import { GlassCard } from "../components/GlassPrimitives";
import { Reveal } from "../components/Reveal";
import { usePreferences } from "../context/PreferencesContext";
import { useBluetoothHr } from "../context/BluetoothHrContext";
import { useCopy } from "../lib/useCopy";
import { useSaveSession } from "../api/hooks";
import { usePoseCoach, type RepRecord } from "../coach/usePoseCoach";
import { estimated1rm } from "../core/program";
import {
  EXERCISE_KEYS,
  SPECS,
  faultHumanName,
  type ExerciseKey,
  type ExerciseSpec,
} from "../core/constants";

const COPY = {
  en: {
    eyebrow: "Pose analysis · runs in this browser",
    title: "Live coach",
    subtitle:
      "Frames are processed by the pose model on this device. Only a finished set is written to workout_log.json.",
    camera: "Live camera",
    file: "Video file",
    startCamera: "Start camera",
    startFile: "Choose a video and start",
    stopCamera: "Stop camera",
    pickVideo: "Choose video",
    changeVideo: "Change video",
    cameraOff: "Camera is off",
    cameraOffBody: "Start the camera or load a recorded clip to begin. Nothing is uploaded while you train.",
    replay: "Replay clip",
    loadingModel: "Loading pose model…",
    tracking: "Tracking",
    partial: "Partially tracked",
    noPose: "No pose",
    missing: "Missing",
    phase: "Phase",
    fps: "fps",
    mirror: "Mirror",
    backCam: "Back camera",
    frontCam: "Front camera",
    voice: "Voice",
    cues: "Cues",
    finish: "Finish set",
    autoDetect: "Auto-detect",
    detected: "Detected",
    useSuggestion: "Use suggestion",
    manual: "Manual",
    exercise: "Exercise",
    liveCue: "Live cue",
    noCue: "Form looks fine. Keep the pace controlled.",
    lastRep: "Last rep",
    faultsNow: "Faults right now",
    angles: "Joint angles",
    signal: "signal",
    trunk: "Trunk lean",
    body: "Body line",
    knee: "Knee",
    hip: "Hip",
    elbow: "Elbow",
    environment: "Framing & light",
    brightness: "Brightness",
    visibility: "Visible joints",
    height: "Body height in frame",
    envOk: "Framing looks good.",
    envDark: "Add light — the camera picture is dim.",
    envFar: "Move back so your whole body is in the frame.",
    envHidden: "Step into the frame — some joints are hidden.",
    envPose: "No pose detected yet. Face the camera with your full body visible.",
    set: "This set",
    reps: "reps",
    avgScore: "Avg score",
    tempo: "Avg tempo",
    volume: "Volume",
    e1rm: "Est. 1RM",
    reference: "Golden rep",
    noReference: "Not recorded",
    recordRef: "Record golden rep",
    recordingRef: "Next good rep will be saved",
    referenceSaved: "Golden rep saved",
    rest: "Rest timer",
    restStart: "Start rest",
    restStop: "Stop",
    restOver: "Rest over. Next set when you are ready.",
    load: "Load (kg)",
    goal: "Rep goal",
    hr: "Heart rate",
    hrOff: "Connect a strap in Devices",
    golden: "Golden rep similarity",
    repsList: "Reps in this set",
    noReps: "No reps counted yet.",
    goalDone: "Rep goal reached.",
    helpPrivacy: "Camera frames stay in this tab; they are not sent to the backend.",
    helpSave: "Saving writes one finished set to workout_log.json.",
    helpMedical: "Stop the set if you feel pain. This tool gives form cues, not medical advice.",
    shortcuts: "Shortcuts",
    shortcutsBody:
      "A auto-detect · R reset set · V voice · C cues · M mirror · Space play/pause clip · H help · Q finish set · Esc close",
    helpTitle: "Keyboard shortcuts",
    program: "Program",
    setOf: "Set {s} of {n}",
    target: "{n} reps",
    nextSet: "Next set",
    endProgram: "End program",
    programDone: "Program complete.",
    programRest: "Resting",
    skipRest: "Skip rest",
    summaryTitle: "Set summary",
    summaryEmpty: "No reps were counted. Check that your full body is visible in the frame.",
    saveSet: "Save session",
    saving: "Saving…",
    savedMsg: "Saved. The dashboard and session log now include this set.",
    savedDashboard: "Open dashboard",
    another: "Another set",
    ask: "Ask the coach about this set",
    duration: "Duration",
    holdTotal: "Total hold",
    holdBest: "Best hold",
    fatigue: "Velocity loss",
    faultList: "Faults",
    noFaults: "No faults detected in this set.",
    hrAvg: "Avg HR",
    hrPeak: "Peak HR",
    saveError: "The session could not be saved",
    cameraBlocked:
      "The browser blocked the camera. Allow camera access from the lock icon in the address bar and try again.",
    noCamera: "No camera was found. You can analyse a video file instead.",
    cameraBusy: "The camera is busy in another app. Close it and try again.",
    insecure: "Camera access needs HTTPS or localhost. Open the app on https:// or http://localhost.",
    unsupported: "This browser does not expose camera access. Use Chrome or Edge.",
    fileError: "That video could not be opened. Try MP4 or WebM.",
    modelError: "The pose model failed to start.",
    armRefHint: "Start the set, then perform one clean rep.",
    on: "On",
    off: "Off",
    notYet: "—",
  },
  ar: {
    eyebrow: "تحليل الحركة · يعمل داخل المتصفح",
    title: "المدرب المباشر",
    subtitle:
      "تُعالَج الإطارات بواسطة نموذج الحركة على هذا الجهاز. لا تُكتب في workout_log.json إلا المجموعة المنتهية.",
    camera: "كاميرا مباشرة",
    file: "ملف فيديو",
    startCamera: "تشغيل الكاميرا",
    startFile: "اختر فيديو وابدأ",
    stopCamera: "إيقاف الكاميرا",
    pickVideo: "اختيار فيديو",
    changeVideo: "تغيير الفيديو",
    cameraOff: "الكاميرا متوقفة",
    cameraOffBody: "شغّل الكاميرا أو حمّل مقطعاً مسجلاً للبدء. لا يُرفع أي شيء أثناء التمرين.",
    replay: "إعادة المقطع",
    loadingModel: "جاري تحميل نموذج الحركة…",
    tracking: "التتبع",
    partial: "تتبع جزئي",
    noPose: "لا يوجد جسم",
    missing: "المفقود",
    phase: "المرحلة",
    fps: "إطار/ث",
    mirror: "عكس",
    backCam: "الكاميرا الخلفية",
    frontCam: "الكاميرا الأمامية",
    voice: "الصوت",
    cues: "التنبيهات",
    finish: "إنهاء المجموعة",
    autoDetect: "كشف تلقائي",
    detected: "مكتشف",
    useSuggestion: "استخدم الاقتراح",
    manual: "يدوي",
    exercise: "التمرين",
    liveCue: "توجيه مباشر",
    noCue: "الأداء سليم. حافظ على إيقاع متحكم فيه.",
    lastRep: "آخر تكرار",
    faultsNow: "أخطاء الآن",
    angles: "زوايا المفاصل",
    signal: "الإشارة",
    trunk: "ميل الجذع",
    body: "خط الجسم",
    knee: "الركبة",
    hip: "الورك",
    elbow: "المرفق",
    environment: "التأطير والإضاءة",
    brightness: "الإضاءة",
    visibility: "المفاصل الظاهرة",
    height: "حجم الجسم في الإطار",
    envOk: "التأطير جيد.",
    envDark: "زد الإضاءة — الصورة معتمة.",
    envFar: "ابعد قليلاً ليظهر الجسم كاملاً.",
    envHidden: "ادخل في الإطار — بعض المفاصل غير ظاهرة.",
    envPose: "لا يوجد جسم بعد. اجعل جسمك كاملاً أمام الكاميرا.",
    set: "هذه المجموعة",
    reps: "تكرارات",
    avgScore: "متوسط التقييم",
    tempo: "متوسط الإيقاع",
    volume: "الحجم",
    e1rm: "1RM التقديري",
    reference: "التكرار المرجعي",
    noReference: "غير مسجل",
    recordRef: "سجّل تكراراً مرجعياً",
    recordingRef: "سيُحفظ أول تكرار سليم",
    referenceSaved: "تم حفظ المرجعي",
    rest: "مؤقت الراحة",
    restStart: "ابدأ الراحة",
    restStop: "إيقاف",
    restOver: "انتهت الراحة. ابدأ المجموعة التالية عندما تجهز.",
    load: "الوزن (كجم)",
    goal: "هدف التكرارات",
    hr: "معدل النبض",
    hrOff: "اربط حزام النبض من صفحة الأجهزة",
    golden: "تطابق التكرار المرجعي",
    repsList: "تكرارات المجموعة",
    noReps: "لم يُحتسب أي تكرار بعد.",
    goalDone: "تحقق هدف التكرارات.",
    helpPrivacy: "إطارات الكاميرا تبقى في هذه النافذة ولا تُرسل إلى الخادم.",
    helpSave: "الحفظ يكتب مجموعة منتهية واحدة في workout_log.json.",
    helpMedical: "أوقف المجموعة إذا شعرت بألم. الأداة تعطي توجيهات للأداء وليست نصيحة طبية.",
    shortcuts: "الاختصارات",
    shortcutsBody:
      "A كشف تلقائي · R تصفير · V الصوت · C التنبيهات · M العكس · Space تشغيل/إيقاف المقطع · H مساعدة · Q إنهاء · Esc إغلاق",
    helpTitle: "اختصارات لوحة المفاتيح",
    program: "البرنامج",
    setOf: "المجموعة {s} من {n}",
    target: "{n} تكرار",
    nextSet: "المجموعة التالية",
    endProgram: "إنهاء البرنامج",
    programDone: "اكتمل البرنامج.",
    programRest: "راحة",
    skipRest: "تخطي الراحة",
    summaryTitle: "ملخص المجموعة",
    summaryEmpty: "لم يُحتسب أي تكرار. تأكد من ظهور الجسم كاملاً في الإطار.",
    saveSet: "حفظ الجلسة",
    saving: "جاري الحفظ…",
    savedMsg: "تم الحفظ. أصبحت الجلسة ظاهرة في اللوحة والسجل.",
    savedDashboard: "فتح لوحة التحليلات",
    another: "مجموعة أخرى",
    ask: "اسأل المدرب عن هذه المجموعة",
    duration: "المدة",
    holdTotal: "إجمالي الثبات",
    holdBest: "أفضل ثبات",
    fatigue: "فقدان السرعة",
    faultList: "الأخطاء",
    noFaults: "لم تُكتشف أخطاء في هذه المجموعة.",
    hrAvg: "متوسط النبض",
    hrPeak: "أعلى نبض",
    saveError: "تعذر حفظ الجلسة",
    cameraBlocked: "حظر المتصفح الوصول إلى الكاميرا. اسمح بها من أيقونة القفل ثم أعد المحاولة.",
    noCamera: "لم يتم العثور على كاميرا. يمكنك تحليل ملف فيديو بدلاً منها.",
    cameraBusy: "الكاميرا مستخدمة في تطبيق آخر. أغلقها ثم أعد المحاولة.",
    insecure: "الوصول للكاميرا يحتاج HTTPS أو localhost. افتح التطبيق على https:// أو http://localhost.",
    unsupported: "هذا المتصفح لا يوفر الوصول للكاميرا. استخدم Chrome أو Edge.",
    fileError: "تعذر فتح الفيديو. جرّب MP4 أو WebM.",
    modelError: "تعذر تشغيل نموذج الحركة.",
    armRefHint: "ابدأ المجموعة ثم نفّذ تكراراً سليماً واحداً.",
    on: "مشغل",
    off: "متوقف",
    notYet: "—",
  },
};

interface SavedProgram {
  title?: string;
  blocks?: Array<{ exercise: string; reps?: number | null; sets?: number; rest_s?: number }>;
}

interface FinishedSet {
  exercise: ExerciseKey;
  reps: RepRecord[];
  plank: { total_hold_s: number; best_streak_s: number } | null;
  duration: number;
  startedAt: Date;
  hr: { avg_hr: number; peak_hr: number } | null;
  fatigueLoss: number;
}

function fmtLocal(d: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}

function mmss(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

function computeRepStats(list: RepRecord[]) {
  const scores = list.map((r) => r.score);
  const avg = scores.length ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length) : null;
  const tempo = list.length
    ? list.reduce((a, r) => a + r.eccentric_s + r.concentric_s, 0) / list.length
    : null;
  const volume = list.reduce((a, r) => a + (r.load_kg ?? 0), 0);
  const e1rm = estimated1rm(list);
  return { avg, tempo, volume, e1rm };
}

function tallyFaults(list: RepRecord[]): Array<[string, number]> {
  const counts: Record<string, number> = {};
  for (const rep of list) for (const f of rep.faults) counts[f] = (counts[f] ?? 0) + 1;
  return Object.entries(counts).sort((a, b) => b[1] - a[1]);
}

export default function Coach() {
  const c = useCopy(COPY.en, COPY.ar);
  const { t, lang, voiceEnabled, setVoiceEnabled, cuesEnabled, setCuesEnabled, voiceUri } = usePreferences();
  const hr = useBluetoothHr();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const initialKey = searchParams.get("exercise");
  const [exercise, setExerciseState] = useState<ExerciseKey>(
    initialKey && initialKey in SPECS ? (initialKey as ExerciseKey) : "squat",
  );
  // Only a real click on the exercise grid counts as a manual pick. The URL param
  // is written by those clicks and survives reloads, so trusting it would silently
  // disable auto-apply after any refresh.
  const [manualPick, setManualPick] = useState(false);
  const spec: ExerciseSpec = SPECS[exercise];

  const [mode, setMode] = useState<"camera" | "file">("camera");
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [fileUrl, setFileUrl] = useState<string | null>(null);
  const [sourceReady, setSourceReady] = useState(false);
  const [started, setStarted] = useState(false);
  const [autoDetect, setAutoDetect] = useState(true);
  const [mirror, setMirror] = useState(true);
  const [facing, setFacing] = useState<"user" | "environment">("user");
  const [aspect, setAspect] = useState(16 / 9);
  const [loadKg, setLoadKg] = useState<number | null>(null);
  const [repGoal, setRepGoal] = useState(10);
  const [restSeconds, setRestSeconds] = useState(60);
  const [restLeft, setRestLeft] = useState<number | null>(null);
  const [helpOpen, setHelpOpen] = useState(false);
  const [summaryOpen, setSummaryOpen] = useState(false);
  const [finished, setFinished] = useState<FinishedSet | null>(null);
  const [setMeta, setSetMeta] = useState<{ startedAt: Date; duration: number } | null>(null);
  const [tick, setTick] = useState(0);
  const [detectedNote, setDetectedNote] = useState<string | null>(null);
  const [savedId, setSavedId] = useState<number | null>(null);
  const [savedError, setSavedError] = useState<string | null>(null);

  const [program, setProgram] = useState<SavedProgram | null>(null);
  const [programPos, setProgramPos] = useState({ b: 0, s: 0 });
  const [programDone, setProgramDone] = useState(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileUrlRef = useRef<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const saveMutation = useSaveSession();

  const setExercise = useCallback(
    (key: ExerciseKey) => {
      setExerciseState(key);
      setSearchParams({ exercise: key }, { replace: true });
    },
    [setSearchParams],
  );

  const speakLocal = useCallback(
    (text: string, english?: string) => {
      if (!voiceEnabled || typeof window === "undefined" || !("speechSynthesis" in window)) return;
      try {
        const voices = window.speechSynthesis.getVoices();
        const hasArabic = voices.some((x) => x.lang.toLowerCase().startsWith("ar"));
        const speakEnglish = lang === "ar" && !hasArabic;
        const u = new SpeechSynthesisUtterance(speakEnglish && english ? english : text);
        u.lang = speakEnglish ? "en-US" : lang === "ar" ? "ar-EG" : "en-US";
        u.rate = 1.03;
        if (voiceUri) {
          const v = window.speechSynthesis.getVoices().find((x) => x.voiceURI === voiceUri);
          if (v) u.voice = v;
        }
        window.speechSynthesis.cancel();
        window.speechSynthesis.speak(u);
      } catch {
        // optional
      }
    },
    [lang, voiceEnabled, voiceUri],
  );

  const handleDetected = useCallback(
    (key: ExerciseKey) => {
      if (key === exercise) return;
      setExercise(key);
      setDetectedNote(key);
      window.setTimeout(() => setDetectedNote(null), 5000);
    },
    [exercise, setExercise],
  );

  const coachSettings = useMemo(
    () => ({ cuesEnabled, voiceEnabled, voiceUri, lang }),
    [cuesEnabled, voiceEnabled, voiceUri, lang],
  );

  const { snapshot, reps, modelState, modelProgress, error, referenceArmed, resetSet, recordReference, dismissNotice } =
    usePoseCoach({
      videoRef,
      canvasRef,
      exercise,
      autoDetect,
      autoApply: autoDetect && !program && !manualPick,
      active: started,
      settings: coachSettings,
      loadKg,
      onDetected: handleDetected,
    });

  // Program banner comes from the Programs page via localStorage.
  useEffect(() => {
    try {
      const raw = localStorage.getItem("afc_program_v1");
      if (!raw) return;
      const parsed = JSON.parse(raw) as SavedProgram;
      const blocks = (parsed.blocks ?? []).filter(
        (b) => b && typeof b.exercise === "string" && b.exercise in SPECS,
      );
      if (!blocks.length) return;
      setProgram({ ...parsed, blocks });
      setProgramPos({ b: 0, s: 0 });
      const first = blocks[0].exercise as ExerciseKey;
      setExerciseState(first);
      setSearchParams({ exercise: first }, { replace: true });
      setAutoDetect(false);
      setManualPick(true);
    } catch {
      // ignore bad storage
    }
  }, [setSearchParams]);

  useEffect(() => {
    if (!program) return;
    const block = program.blocks?.[programPos.b];
    if (!block) return;
    const key = block.exercise as ExerciseKey;
    if (key in SPECS && key !== exercise) setExercise(key);
    if (typeof block.reps === "number" && block.reps > 0) setRepGoal(block.reps);
  }, [program, programPos, exercise, setExercise]);

  useEffect(() => {
    if (!started) return;
    const id = window.setInterval(() => setTick((n) => n + 1), 1000);
    return () => window.clearInterval(id);
  }, [started]);

  useEffect(() => {
    if (restLeft === null) return;
    if (restLeft <= 0) {
      setRestLeft(null);
      speakLocal(c.restOver, COPY.en.restOver);
      return;
    }
    const id = window.setTimeout(() => setRestLeft((r) => (r === null ? null : r - 1)), 1000);
    return () => window.clearTimeout(id);
  }, [restLeft, speakLocal, c.restOver]);

  const stopCamera = useCallback(() => {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setSourceReady(false);
  }, []);

  useEffect(() => {
    return () => {
      streamRef.current?.getTracks().forEach((track) => track.stop());
      if (fileUrlRef.current) URL.revokeObjectURL(fileUrlRef.current);
    };
  }, []);

  const requestCamera = useCallback(
    async (lens?: "user" | "environment"): Promise<boolean> => {
      if (!navigator.mediaDevices?.getUserMedia) {
        setCameraError(c.unsupported);
        return false;
      }
      setCameraError(null);
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: lens ?? facing }, width: { ideal: 1280 }, height: { ideal: 720 } },
          audio: false,
        });
        streamRef.current = stream;
        const v = videoRef.current;
        if (!v) {
          stream.getTracks().forEach((track) => track.stop());
          return false;
        }
        v.srcObject = stream;
        v.muted = true;
        await v.play().catch(() => undefined);
        setSourceReady(true);
        if (v.videoWidth && v.videoHeight) setAspect(v.videoWidth / v.videoHeight);
        return true;
      } catch (err) {
        const name = err instanceof DOMException ? err.name : "";
        if (name === "NotAllowedError" || name === "SecurityError") setCameraError(c.cameraBlocked);
        else if (name === "NotFoundError" || name === "OverconstrainedError") setCameraError(c.noCamera);
        else if (name === "NotReadableError") setCameraError(c.cameraBusy);
        else setCameraError(c.insecure);
        return false;
      }
    },
    [c.cameraBlocked, c.cameraBusy, c.insecure, c.noCamera, c.unsupported, facing],
  );

  const flipCamera = useCallback(async () => {
    if (started) return;
    const next = facing === "user" ? "environment" : "user";
    setFacing(next);
    setMirror(next === "user");
    if (!sourceReady) return;
    stopCamera();
    const ok = await requestCamera(next);
    if (!ok) {
      const back = next === "user" ? "environment" : "user";
      setFacing(back);
      setMirror(back === "user");
    }
  }, [facing, requestCamera, sourceReady, started, stopCamera]);

  const startSet = useCallback(async () => {
    if (mode === "camera" && !sourceReady) {
      const ok = await requestCamera();
      if (!ok) return;
    }
    if (mode === "file" && !sourceReady) return;
    setSavedId(null);
    setSavedError(null);
    setFinished(null);
    setSummaryOpen(false);
    setRestLeft(null);
    resetSet();
    hr.resetSetStats();
    setSetMeta({ startedAt: new Date(), duration: 0 });
    if (mode === "file") {
      const v = videoRef.current;
      if (v) {
        v.currentTime = 0;
        void v.play().catch(() => undefined);
      }
    }
    setStarted(true);
  }, [hr, mode, requestCamera, resetSet, sourceReady]);

  const finishSet = useCallback(() => {
    if (!started || !setMeta) return;
    const duration = Math.round((Date.now() - setMeta.startedAt.getTime()) / 1000);
    const hrSummary = hr.getSetHrSummary();
    setFinished({
      exercise,
      reps,
      plank:
        spec.mode === "hold"
          ? {
              total_hold_s: Math.round(snapshot.plank.total * 10) / 10,
              best_streak_s: Math.round(snapshot.plank.best * 10) / 10,
            }
          : null,
      duration,
      startedAt: setMeta.startedAt,
      hr: hrSummary,
      fatigueLoss: snapshot.fatigueLoss,
    });
    setStarted(false);
    if (mode === "file") videoRef.current?.pause();
    else stopCamera();
    setSummaryOpen(true);
  }, [exercise, hr, mode, reps, setMeta, snapshot.fatigueLoss, snapshot.plank.best, snapshot.plank.total, spec.mode, started, stopCamera]);

  const anotherSet = useCallback(async () => {
    setSummaryOpen(false);
    setFinished(null);
    setSavedId(null);
    setSavedError(null);
    resetSet();
    hr.resetSetStats();
    setSetMeta({ startedAt: new Date(), duration: 0 });
    if (mode === "file") {
      const v = videoRef.current;
      if (v) {
        v.currentTime = 0;
        await v.play().catch(() => undefined);
      }
    } else if (!sourceReady) {
      const ok = await requestCamera();
      if (!ok) return;
    }
    setStarted(true);
  }, [hr, mode, requestCamera, resetSet, sourceReady]);

  const switchMode = useCallback(
    (next: "camera" | "file") => {
      if (next === mode || started) return;
      setCameraError(null);
      setSourceReady(false);
      if (next === "file") {
        stopCamera();
        if (videoRef.current) {
          videoRef.current.removeAttribute("src");
          videoRef.current.load();
        }
      } else {
        if (fileUrlRef.current) {
          URL.revokeObjectURL(fileUrlRef.current);
          fileUrlRef.current = null;
        }
        setFileUrl(null);
        if (videoRef.current) {
          videoRef.current.removeAttribute("src");
          videoRef.current.load();
        }
      }
      setMode(next);
    },
    [mode, started, stopCamera],
  );

  const onPickFile = useCallback(
    async (file: File | null) => {
      if (!file) return;
      setCameraError(null);
      if (fileUrlRef.current) URL.revokeObjectURL(fileUrlRef.current);
      const url = URL.createObjectURL(file);
      fileUrlRef.current = url;
      setFileUrl(url);
      const v = videoRef.current;
      if (!v) return;
      stopCamera();
      v.srcObject = null;
      v.src = url;
      v.loop = true;
      v.muted = true;
      setMode("file");
      try {
        await new Promise<void>((resolve, reject) => {
          const onMeta = () => {
            v.removeEventListener("loadedmetadata", onMeta);
            resolve();
          };
          const onErr = () => {
            v.removeEventListener("error", onErr);
            reject(new Error("video"));
          };
          v.addEventListener("loadedmetadata", onMeta);
          v.addEventListener("error", onErr);
          v.load();
        });
      } catch {
        setCameraError(c.fileError);
        setSourceReady(false);
        return;
      }
      setAspect(v.videoWidth && v.videoHeight ? v.videoWidth / v.videoHeight : 16 / 9);
      setSourceReady(true);
      setSavedId(null);
      setSavedError(null);
      setFinished(null);
      setSummaryOpen(false);
      resetSet();
      hr.resetSetStats();
      setSetMeta({ startedAt: new Date(), duration: 0 });
      await v.play().catch(() => undefined);
      setStarted(true);
    },
    [c.fileError, hr, resetSet, stopCamera],
  );

  // Keyboard shortcuts
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName)) return;
      if (target?.isContentEditable) return;
      const k = e.key.toLowerCase();
      if (k === "escape") {
        if (summaryOpen) setSummaryOpen(false);
        else if (helpOpen) setHelpOpen(false);
        return;
      }
      if (k === "h") {
        setHelpOpen((v) => !v);
        return;
      }
      if (k === "a") {
        if (!autoDetect) setManualPick(false);
        setAutoDetect(!autoDetect);
        return;
      }
      if (k === "v") {
        setVoiceEnabled(!voiceEnabled);
        return;
      }
      if (k === "c") {
        setCuesEnabled(!cuesEnabled);
        return;
      }
      if (k === "m") {
        setMirror((v) => !v);
        return;
      }
      if (k === "r") {
        resetSet();
        return;
      }
      if (k === "q") {
        if (started) finishSet();
        return;
      }
      if (k === " " && mode === "file" && videoRef.current) {
        e.preventDefault();
        if (videoRef.current.paused) void videoRef.current.play();
        else videoRef.current.pause();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [
    autoDetect,
    cuesEnabled,
    finishSet,
    helpOpen,
    mode,
    resetSet,
    setCuesEnabled,
    setVoiceEnabled,
    started,
    summaryOpen,
    voiceEnabled,
  ]);

  const liveDuration = useMemo(() => {
    if (!started && finished) return finished.duration;
    if (!setMeta) return 0;
    if (!started) return setMeta.duration;
    void tick;
    return Math.max(0, Math.round((Date.now() - setMeta.startedAt.getTime()) / 1000));
  }, [setMeta, started, tick, finished]);

  const sessionStats = useMemo(() => computeRepStats(reps), [reps]);
  const finishedStats = useMemo(() => (finished ? computeRepStats(finished.reps) : null), [finished]);

  const finishedFaults = useMemo(() => (finished ? tallyFaults(finished.reps) : []), [finished]);

  const envTips = useMemo(() => {
    const tips: string[] = [];
    if (snapshot.tracking === "none") tips.push(c.envPose);
    if (snapshot.brightness < 60) tips.push(c.envDark);
    if (snapshot.tracking !== "none" && snapshot.heightPct < 40) tips.push(c.envFar);
    if (snapshot.visibilityPct < 55) tips.push(c.envHidden);
    return tips;
  }, [c.envDark, c.envFar, c.envHidden, c.envPose, snapshot.brightness, snapshot.heightPct, snapshot.tracking, snapshot.visibilityPct]);

  const handleSave = useCallback(async () => {
    if (!finished) return;
    setSavedError(null);
    try {
      const payload: Record<string, unknown> = {
        started: fmtLocal(finished.startedAt),
        exercise: finished.exercise,
        reps: finished.reps.map((r) => ({
          n: r.n,
          score: r.score,
          eccentric_s: r.eccentric_s,
          concentric_s: r.concentric_s,
          min_angle: r.min_angle,
          velocity: r.velocity,
          similarity: r.similarity,
          faults: r.faults,
          load_kg: r.load_kg,
        })),
        plank: finished.plank,
        duration_s: finished.duration,
        avg_hr: finished.hr?.avg_hr ?? null,
        peak_hr: finished.hr?.peak_hr ?? null,
      };
      const session = await saveMutation.mutateAsync(payload);
      const id = (session as { id?: number; session_id?: number }).id ?? (session as { session_id?: number }).session_id ?? null;
      setSavedId(id);
    } catch (err) {
      setSavedError(err instanceof Error ? err.message : String(err));
    }
  }, [finished, saveMutation]);

  const askCoach = useCallback(() => {
    if (!finished) return;
    const n = finished.reps.length;
    const avgScore = finishedStats?.avg ?? "—";
    const faults = finishedFaults.length
      ? finishedFaults.map(([f, count]) => `${faultHumanName(f)} ×${count}`).join(", ")
      : "none";
    const prompt =
      lang === "ar"
        ? `راجع لي آخر مجموعة ${t.exercises[finished.exercise]}: ${n} تكرار، متوسط التقييم ${avgScore}، الأخطاء: ${faults}، فقدان السرعة ${Math.round(
            finished.fatigueLoss * 100,
          )}%. ما أهم تركيز للمجموعة القادمة؟`
        : `Review my last ${t.exercises[finished.exercise]} set: ${n} reps, average score ${avgScore}, faults: ${faults}, velocity loss ${Math.round(
            finished.fatigueLoss * 100,
          )}%. What should I focus on next set?`;
    navigate("/chat", { state: { prompt } });
  }, [finished, finishedFaults, finishedStats?.avg, lang, navigate, t.exercises]);

  const programBlock = program?.blocks?.[programPos.b] ?? null;

  const advanceProgram = useCallback(() => {
    if (!program?.blocks) return;
    const block = program.blocks[programPos.b];
    const nextSet = programPos.s + 1;
    let next = { b: programPos.b, s: nextSet };
    if (nextSet >= (block.sets ?? 1)) {
      if (programPos.b + 1 >= program.blocks.length) {
        setProgramDone(true);
        return;
      }
      next = { b: programPos.b + 1, s: 0 };
    }
    resetSet();
    hr.resetSetStats();
    setSetMeta({ startedAt: new Date(), duration: 0 });
    if (!started && sourceReady) setStarted(true);
    setProgramPos(next);
    const rest = block.rest_s ?? 0;
    if (rest > 0) setRestLeft(rest);
  }, [hr, program, programPos, resetSet, sourceReady, started]);

  const endProgram = useCallback(() => {
    localStorage.removeItem("afc_program_v1");
    setProgram(null);
    setProgramPos({ b: 0, s: 0 });
    setProgramDone(false);
    setRestLeft(null);
    setAutoDetect(true);
    setManualPick(false);
  }, []);

  const mirrorStyle = mirror ? { transform: "scaleX(-1)" } : undefined;

  return (
    <div className="max-w-[1400px] mx-auto px-4 md:px-6 py-6">
      <PageHeader
        eyebrow={c.eyebrow}
        title={c.title}
        subtitle={c.subtitle}
        actions={
          <button type="button" onClick={() => setHelpOpen(true)} className="glass-btn px-3 py-1.5 text-xs inline-flex items-center gap-1.5">
            <Keyboard className="w-4 h-4" strokeWidth={1.75} /> {c.shortcuts}
          </button>
        }
      />

      {program && (
        <Reveal>
          <GlassCard className="p-3.5 mb-4 border-[var(--accent-teal)]/30">
          <div className="flex flex-wrap items-center gap-3 justify-between">
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <Chip tone="info">{c.program}</Chip>
              <span className="font-medium">{program.title ?? "Program"}</span>
              {programDone ? (
                <span className="text-[var(--accent-green)] flex items-center gap-1">
                  <CheckCircle2 className="w-4 h-4" /> {c.programDone}
                </span>
              ) : (
                <>
                  <span className="text-[var(--text-muted)]">
                    {c.setOf.replace("{s}", String(programPos.s + 1)).replace("{n}", String(programBlock?.sets ?? 1))}
                  </span>
                  <span className="text-[var(--text-muted)]">·</span>
                  <span>{t.exercises[(programBlock?.exercise ?? "squat") as ExerciseKey]}</span>
                  {typeof programBlock?.reps === "number" && (
                    <span className="text-[var(--text-muted)]">· {c.target.replace("{n}", String(programBlock.reps))}</span>
                  )}
                  {restLeft !== null && (
                    <Chip tone="warn">
                      <Timer className="w-3 h-3" /> {c.programRest} {mmss(restLeft)}
                    </Chip>
                  )}
                </>
              )}
            </div>
            <div className="flex items-center gap-2">
              {!programDone && (
                <button type="button" onClick={advanceProgram} className="glass-btn px-3 py-1.5 text-xs inline-flex items-center gap-1.5">
                  <ChevronRight className="w-4 h-4 rtl-flip" /> {c.nextSet}
                </button>
              )}
              <button type="button" onClick={endProgram} className="glass-btn px-3 py-1.5 text-xs">
                {c.endProgram}
              </button>
            </div>
          </div>
        </GlassCard>
        </Reveal>
      )}

      <div className="grid lg:grid-cols-[minmax(0,1fr)_370px] gap-4 items-start">
        <div className="space-y-4 min-w-0">
          <Reveal>
            <GlassCard className="p-2" elevation="raised">
            <div
              className="relative w-full overflow-hidden rounded-[16px] bg-[#05070a] select-none"
              style={{ aspectRatio: aspect, maxHeight: "72vh" }}
            >
              <video
                ref={videoRef}
                className="absolute inset-0 h-full w-full object-contain"
                style={mirrorStyle}
                playsInline
                muted
                loop
                onLoadedMetadata={(e) => {
                  const v = e.currentTarget;
                  if (v.videoWidth && v.videoHeight) setAspect(v.videoWidth / v.videoHeight);
                }}
              />
              <canvas ref={canvasRef} className="absolute inset-0 h-full w-full pointer-events-none" style={mirrorStyle} aria-hidden="true" />

              {!sourceReady && (
                <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-6 gap-3">
                  <div className="w-12 h-12 rounded-2xl border border-white/15 bg-white/5 flex items-center justify-center">
                    <CameraOff className="w-6 h-6 text-white/70" strokeWidth={1.5} />
                  </div>
                  <div className="text-white/90 font-medium">{c.cameraOff}</div>
                  <p className="text-xs text-white/60 max-w-sm">{c.cameraOffBody}</p>
                  {mode === "camera" ? (
                    <button
                      type="button"
                      onClick={() => void startSet()}
                      className="mt-1 inline-flex items-center gap-2 rounded-xl bg-[var(--accent-green)] px-4 py-2 text-sm font-semibold text-[var(--bg-start)] hover:brightness-105"
                    >
                      <Camera className="w-4 h-4" strokeWidth={2} /> {c.startCamera}
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="mt-1 inline-flex items-center gap-2 rounded-xl bg-[var(--accent-green)] px-4 py-2 text-sm font-semibold text-[var(--bg-start)] hover:brightness-105"
                    >
                      <Upload className="w-4 h-4" strokeWidth={2} /> {c.startFile}
                    </button>
                  )}
                  {cameraError && (
                    <p className="text-xs text-[var(--accent-amber)] max-w-md inline-flex items-start gap-1.5">
                      <AlertTriangle className="w-3.5 h-3.5 mt-0.5 shrink-0" /> {cameraError}
                    </p>
                  )}
                </div>
              )}

              {(modelState === "loading" || (started && modelState === "idle")) && (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-black/45">
                  <Loader2 className="w-6 h-6 animate-spin text-white/80" />
                  <span className="text-xs text-white/80">
                    {c.loadingModel}
                    {modelProgress !== null && (
                      <span className="ms-1 tabular-nums">{Math.round(modelProgress * 100)}%</span>
                    )}
                  </span>
                </div>
              )}

              {error && (
                <div className="absolute inset-x-3 bottom-3 rounded-xl bg-[#2a0d0d] border border-[var(--accent-red)]/40 p-3 text-xs text-[var(--accent-red)]">
                  {c.modelError} {error}
                </div>
              )}

              {started && (
                <>
                  <div className="absolute top-2 start-2 flex flex-wrap gap-1.5">
                    <span className="hud-solid-panel rounded-full px-2 py-1 text-[11px] font-medium text-white/85 inline-flex items-center gap-1">
                      <span
                        className="w-1.5 h-1.5 rounded-full"
                        style={{
                          background:
                            snapshot.tracking === "ok"
                              ? "var(--accent-green)"
                              : snapshot.tracking === "partial"
                                ? "var(--accent-amber)"
                                : "var(--accent-red)",
                        }}
                      />
                      {snapshot.tracking === "ok" ? c.tracking : snapshot.tracking === "partial" ? c.partial : c.noPose}
                      {snapshot.tracking === "partial" && snapshot.missing.length > 0 && (
                        <span className="text-white/60">· {snapshot.missing.join(", ")}</span>
                      )}
                    </span>
                    <span className="hud-solid-panel rounded-full px-2 py-1 text-[11px] font-mono-num text-white/80">
                      {snapshot.fps} {c.fps}
                    </span>
                    <span className="hud-solid-panel rounded-full px-2 py-1 text-[11px] text-white/80">
                      {mmss(liveDuration)}
                    </span>
                  </div>
                  <div className="absolute top-2 end-2 flex flex-wrap gap-1.5 justify-end">
                    <span className="hud-solid-panel rounded-full px-2 py-1 text-[11px] text-white/85">
                      {t.exercises[exercise]} · {snapshot.phaseLabel}
                    </span>
                    {spec.mode === "reps" ? (
                      <span className="hud-solid-panel rounded-full px-2.5 py-1 text-[12px] font-semibold text-white">
                        {reps.length} {t.common.reps}
                      </span>
                    ) : (
                      <span className="hud-solid-panel rounded-full px-2.5 py-1 text-[12px] font-semibold text-white font-mono-num">
                        {mmss(snapshot.plank.total)}
                      </span>
                    )}
                  </div>
                  {snapshot.cue && (
                    <div className="absolute inset-x-2 bottom-2 rounded-xl bg-[#0b1017]/90 border border-white/10 px-3 py-2">
                      <div className="text-sm font-medium text-white">{snapshot.cue}</div>
                    </div>
                  )}
                </>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2 p-2 pt-3">
              <div className={started ? "pointer-events-none opacity-50" : ""}>
                <Segmented
                  options={[
                    { value: "camera", label: c.camera },
                    { value: "file", label: c.file },
                  ]}
                  value={mode}
                  onChange={switchMode}
                  label="Input source"
                />
              </div>

              {mode === "camera" ? (
                sourceReady ? (
                  <button type="button" onClick={() => { setStarted(false); stopCamera(); }} className="glass-btn px-3 py-1.5 text-xs inline-flex items-center gap-1.5">
                    <Square className="w-3.5 h-3.5" strokeWidth={1.75} /> {c.stopCamera}
                  </button>
                ) : (
                  <button type="button" onClick={() => void startSet()} className="glass-btn px-3 py-1.5 text-xs inline-flex items-center gap-1.5">
                    <Camera className="w-3.5 h-3.5" strokeWidth={1.75} /> {c.startCamera}
                  </button>
                )
              ) : (
                <button type="button" onClick={() => fileInputRef.current?.click()} className="glass-btn px-3 py-1.5 text-xs inline-flex items-center gap-1.5">
                  <Upload className="w-3.5 h-3.5" strokeWidth={1.75} /> {fileUrl ? c.changeVideo : c.pickVideo}
                </button>
              )}

              <input
                ref={fileInputRef}
                type="file"
                accept="video/*"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0] ?? null;
                  e.currentTarget.value = "";
                  void onPickFile(file);
                }}
              />

              <small className="text-[11px] text-[var(--text-dim)] inline-flex items-center gap-1">
                <span className="inline-block w-2 h-2 rounded-full bg-[var(--accent-green)]/70" aria-hidden="true" />
                Local processing
              </small>

              <div className="ms-auto flex flex-wrap items-center gap-1.5">
                {mode === "camera" && (
                  <button
                    type="button"
                    onClick={() => void flipCamera()}
                    disabled={started}
                    className="glass-btn px-2.5 py-1.5 text-xs inline-flex items-center gap-1 disabled:opacity-40"
                    title={facing === "user" ? c.backCam : c.frontCam}
                  >
                    <SwitchCamera className="w-3.5 h-3.5" strokeWidth={1.75} />
                    {facing === "user" ? c.backCam : c.frontCam}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setMirror((v) => !v)}
                  aria-pressed={mirror}
                  className={`glass-btn px-2.5 py-1.5 text-xs inline-flex items-center gap-1 ${mirror ? "text-[var(--accent-blue)]" : ""}`}
                >
                  <MonitorPlay className="w-3.5 h-3.5" strokeWidth={1.75} /> {c.mirror}
                </button>
                <button
                  type="button"
                  onClick={() => setVoiceEnabled(!voiceEnabled)}
                  aria-pressed={voiceEnabled}
                  className={`glass-btn px-2.5 py-1.5 text-xs inline-flex items-center gap-1 ${voiceEnabled ? "text-[var(--accent-blue)]" : ""}`}
                >
                  {voiceEnabled ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />} {c.voice}
                </button>
                <button
                  type="button"
                  onClick={() => setCuesEnabled(!cuesEnabled)}
                  aria-pressed={cuesEnabled}
                  className={`glass-btn px-2.5 py-1.5 text-xs inline-flex items-center gap-1 ${cuesEnabled ? "text-[var(--accent-blue)]" : ""}`}
                >
                  <Mic className="w-3.5 h-3.5" strokeWidth={1.75} /> {c.cues}
                </button>
                {started ? (
                  <button
                    type="button"
                    onClick={finishSet}
                    className="px-3 py-1.5 rounded-xl text-xs font-semibold border border-[var(--accent-green)]/40 bg-[var(--accent-green)]/15 text-[var(--accent-green)] hover:bg-[var(--accent-green)]/20 inline-flex items-center gap-1.5"
                  >
                    <Square className="w-3.5 h-3.5" strokeWidth={2} /> {c.finish}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => void startSet()}
                    disabled={!sourceReady && mode === "file"}
                    className="px-3 py-1.5 rounded-xl text-xs font-semibold border border-[var(--accent-green)]/40 bg-[var(--accent-green)]/15 text-[var(--accent-green)] hover:bg-[var(--accent-green)]/20 disabled:opacity-40 inline-flex items-center gap-1.5"
                  >
                    <Play className="w-3.5 h-3.5" strokeWidth={2} /> {t.common.startSet}
                  </button>
                )}
              </div>
            </div>
            {sourceReady && !started && finished && (
              <div className="px-2 pb-2">
                <button type="button" onClick={() => setSummaryOpen(true)} className="text-xs text-[var(--accent-blue)] hover:underline">
                  {c.summaryTitle} →
                </button>
              </div>
            )}
          </GlassCard>
          </Reveal>

          <SectionCard title={c.repsList} subtitle={spec.mode === "hold" ? `${c.holdTotal}: ${mmss(snapshot.plank.total)}` : `${reps.length}/${repGoal}`}>
            {spec.mode === "hold" ? (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                <MiniStat label={c.holdTotal} value={mmss(snapshot.plank.total)} />
                <MiniStat label={c.holdBest} value={mmss(snapshot.plank.best)} />
                <MiniStat label={c.faultsNow} value={snapshot.liveFaults.length ? snapshot.liveFaults.map(faultHumanName).join(", ") : "—"} />
              </div>
            ) : reps.length === 0 ? (
              <p className="text-xs text-[var(--text-muted)] py-2">{c.noReps}</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="text-[var(--text-dim)] text-start">
                      <th className="text-start font-medium py-1.5 pe-3">#</th>
                      <th className="text-start font-medium py-1.5 pe-3">Score</th>
                      <th className="text-start font-medium py-1.5 pe-3">Down / Up</th>
                      <th className="text-start font-medium py-1.5 pe-3">Min°</th>
                      <th className="text-start font-medium py-1.5 pe-3">Vel</th>
                      <th className="text-start font-medium py-1.5 pe-3">Sim.</th>
                      <th className="text-start font-medium py-1.5">Faults</th>
                    </tr>
                  </thead>
                  <tbody>
                    {reps.slice(-8).reverse().map((r) => (
                      <tr key={r.n} className="border-t border-[var(--glass-border)]">
                        <td className="py-1.5 pe-3 font-mono-num">{r.n}</td>
                        <td className="py-1.5 pe-3">
                          <ScoreBadgeInline score={r.score} />
                        </td>
                        <td className="py-1.5 pe-3 font-mono-num text-[var(--text-muted)]">
                          {r.eccentric_s.toFixed(2)} / {r.concentric_s.toFixed(2)}
                        </td>
                        <td className="py-1.5 pe-3 font-mono-num">{Math.round(r.min_angle)}</td>
                        <td className="py-1.5 pe-3 font-mono-num">{Math.round(r.velocity)}</td>
                        <td className="py-1.5 pe-3 font-mono-num">{r.similarity === null ? "—" : `${r.similarity}%`}</td>
                        <td className="py-1.5 text-[var(--text-muted)]">
                          {r.faults.length ? r.faults.map(faultHumanName).join(", ") : "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </SectionCard>
        </div>

        <div className="space-y-4">
          <SectionCard
            title={c.exercise}
            actions={
              <button
                type="button"
                onClick={() => {
                  if (!autoDetect) setManualPick(false);
                  setAutoDetect(!autoDetect);
                }}
                className={`glass-btn px-2.5 py-1 text-[11px] inline-flex items-center gap-1.5 ${autoDetect ? "text-[var(--accent-blue)]" : ""}`}
                aria-pressed={autoDetect}
              >
                <Activity className="w-3.5 h-3.5" strokeWidth={1.75} />
                {c.autoDetect}: {autoDetect ? c.on : c.off}
              </button>
            }
          >
            <div className="grid grid-cols-3 gap-1.5 stagger">
              {EXERCISE_KEYS.map((key, idx) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => {
                    setManualPick(true);
                    setExercise(key);
                  }}
                  aria-pressed={exercise === key}
                  className={`lift rounded-xl border px-1.5 py-2 text-[11px] font-medium text-start ${
                    exercise === key
                      ? "border-[var(--accent-green)]/50 bg-[var(--accent-green)]/10 text-[var(--accent-green)]"
                      : "border-[var(--glass-border)] bg-[var(--surface-control)] text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                  }`}
                >
                  <span className="block text-[10px] text-[var(--text-dim)] font-mono-num">{idx + 1}</span>
                  {t.exercises[key]}
                </button>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-1.5 mt-2.5">
              {autoDetect && snapshot.detector.suggestion && (
                <>
                  <Chip tone="info">
                    {c.detected}: {t.exercises[snapshot.detector.suggestion as ExerciseKey] ?? snapshot.detector.suggestion}
                    {snapshot.detector.confidence !== null && (
                      <span className="font-mono-num"> {Math.round(snapshot.detector.confidence * 100)}%</span>
                    )}
                    <span className="text-[var(--text-dim)]"> · {snapshot.detector.backend === "ml" ? "MLP" : "rules"}</span>
                  </Chip>
                  {snapshot.detector.suggestion !== exercise && (
                    <button
                      type="button"
                      onClick={() => {
                        setManualPick(true);
                        setExercise(snapshot.detector.suggestion as ExerciseKey);
                      }}
                      className="glass-btn px-2 py-0.5 text-[11px] text-[var(--accent-blue)]"
                    >
                      {c.useSuggestion}
                    </button>
                  )}
                </>
              )}
              {detectedNote && (
                <Chip tone="good">
                  {c.detected}: {t.exercises[detectedNote as ExerciseKey] ?? detectedNote}
                </Chip>
              )}
              <Chip title={spec.camera_hint}>
                <Video className="w-3 h-3" /> {spec.camera_hint}
              </Chip>
            </div>
          </SectionCard>

          <SectionCard title={c.liveCue}>
            <div className="flex items-center gap-3">
              <ScoreRing score={snapshot.lastScore} size={64} label={c.lastRep} />
              <div className="min-w-0">
                <div className="text-sm font-medium text-[var(--text-primary)] min-h-[40px]">
                  {snapshot.cue || (started ? c.noCue : "—")}
                </div>
                <div className="text-[11px] text-[var(--text-muted)] font-mono-num">
                  {snapshot.lastTempo
                    ? `${snapshot.lastTempo[0].toFixed(2)}s / ${snapshot.lastTempo[1].toFixed(2)}s`
                    : "—"}
                  {snapshot.lastSimilarity !== null && ` · ${c.golden} ${snapshot.lastSimilarity}%`}
                </div>
              </div>
            </div>
            {snapshot.liveFaults.length > 0 && (
              <div className="flex flex-wrap gap-1.5 mt-2.5">
                {snapshot.liveFaults.map((f) => (
                  <Chip key={f} tone="warn">
                    {faultHumanName(f)}
                  </Chip>
                ))}
              </div>
            )}
            {snapshot.fatigueWarned && (
              <p className="text-[11px] text-[var(--accent-amber)] mt-2 flex items-center gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5" /> {c.fatigue}: {Math.round(snapshot.fatigueLoss * 100)}%
              </p>
            )}
          </SectionCard>

          <SectionCard title={c.angles}>
            <div className="space-y-1.5">
              <AngleRow label={spec.signal === "knee" ? c.knee : spec.signal === "hip" ? c.hip : spec.signal === "elbow" ? c.elbow : c.body} value={snapshot.signalAngle} active />
              <AngleRow label={c.knee} value={snapshot.angles?.knee ?? null} />
              <AngleRow label={c.hip} value={snapshot.angles?.hip ?? null} />
              <AngleRow label={c.elbow} value={snapshot.angles?.elbow ?? null} />
              <AngleRow label={c.trunk} value={snapshot.angles?.trunk_lean ?? null} />
              <AngleRow label={c.body} value={snapshot.angles?.body_line ?? null} />
            </div>
            <div className="text-[10px] text-[var(--text-dim)] mt-2">{c.phase}: {snapshot.phaseLabel}</div>
          </SectionCard>

          <SectionCard title={c.environment}>
            <div className="space-y-2">
              <Meter label={c.brightness} value={snapshot.brightness} max={255} good={snapshot.brightness >= 60} />
              <Meter label={c.visibility} value={snapshot.visibilityPct} max={100} good={snapshot.visibilityPct >= 55} />
              <Meter label={c.height} value={snapshot.heightPct} max={100} good={snapshot.heightPct >= 40} />
            </div>
            {envTips.length ? (
              <ul className="mt-2 space-y-1">
                {envTips.map((tip) => (
                  <li key={tip} className="text-[11px] text-[var(--accent-amber)] flex items-start gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5 mt-0.5 shrink-0" /> {tip}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-[11px] text-[var(--accent-green)] mt-2 flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5" /> {c.envOk}
              </p>
            )}
          </SectionCard>

          <SectionCard title={c.set}>
            <div className="grid grid-cols-2 gap-2.5">
              <MiniStat label={c.reps} value={`${reps.length}`} hint={`goal ${repGoal}`} />
              <MiniStat label={c.avgScore} value={sessionStats.avg === null ? "—" : String(sessionStats.avg)} />
              <MiniStat label={c.tempo} value={sessionStats.tempo === null ? "—" : `${sessionStats.tempo.toFixed(2)}s`} />
              <MiniStat label={c.volume} value={sessionStats.volume > 0 ? `${sessionStats.volume} kg` : "—"} />
              <MiniStat label={c.e1rm} value={sessionStats.e1rm ? `${sessionStats.e1rm} kg` : "—"} />
              <MiniStat label={c.duration} value={mmss(liveDuration)} />
            </div>
            <div className="grid grid-cols-2 gap-2 mt-2.5">
              <label className="block">
                <span className="block text-[11px] text-[var(--text-muted)] mb-1">{c.load}</span>
                <input
                  type="number"
                  min={0}
                  step={0.5}
                  value={loadKg ?? ""}
                  onChange={(e) => setLoadKg(e.target.value === "" ? null : Math.max(0, Number(e.target.value)))}
                  className={inputCls}
                />
              </label>
              <label className="block">
                <span className="block text-[11px] text-[var(--text-muted)] mb-1">{c.goal}</span>
                <input
                  type="number"
                  min={1}
                  max={100}
                  value={repGoal}
                  onChange={(e) => setRepGoal(Math.max(1, Math.min(100, Number(e.target.value) || 1)))}
                  className={inputCls}
                />
              </label>
            </div>
            {reps.length >= repGoal && spec.mode === "reps" && (
              <p className="text-[11px] text-[var(--accent-green)] mt-2 flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5" /> {c.goalDone}
              </p>
            )}
          </SectionCard>

          <SectionCard title={c.rest}>
            <div className="flex items-center gap-2">
              <input
                type="number"
                min={5}
                max={600}
                step={5}
                value={restSeconds}
                onChange={(e) => setRestSeconds(Math.max(5, Math.min(600, Number(e.target.value) || 60)))}
                className={inputCls}
                aria-label={c.rest}
              />
              {restLeft === null ? (
                <button type="button" onClick={() => setRestLeft(restSeconds)} className="glass-btn px-3 py-1.5 text-xs inline-flex items-center gap-1.5 shrink-0">
                  <Timer className="w-3.5 h-3.5" /> {c.restStart}
                </button>
              ) : (
                <button type="button" onClick={() => setRestLeft(null)} className="glass-btn px-3 py-1.5 text-xs shrink-0">
                  {c.restStop}
                </button>
              )}
            </div>
            {restLeft !== null && (
              <div className="mt-2">
                <div className="text-2xl font-mono-num font-semibold">{mmss(restLeft)}</div>
                <div className="h-1.5 rounded-full bg-[var(--surface-control)] mt-2 overflow-hidden">
                  <div
                    className="h-full bg-[var(--accent-teal)] transition-[width] duration-1000"
                    style={{ width: `${Math.min(100, (restLeft / Math.max(restSeconds, 1)) * 100)}%` }}
                  />
                </div>
                {program && (
                  <button type="button" onClick={() => setRestLeft(null)} className="text-[11px] text-[var(--accent-blue)] hover:underline mt-1.5">
                    {c.skipRest}
                  </button>
                )}
              </div>
            )}
          </SectionCard>

          <SectionCard
            title={c.hr}
            actions={
              hr.connected ? (
                <Chip tone="good">
                  <Heart className="w-3 h-3" /> {hr.bpm ?? "—"} bpm
                </Chip>
              ) : (
                <Link to="/devices" className="text-[11px] text-[var(--accent-blue)] hover:underline">
                  {c.hrOff}
                </Link>
              )
            }
          >
            {hr.connected ? (
              <div className="flex items-center gap-3">
                <div className="text-3xl font-mono-num font-semibold">
                  {hr.bpm ?? "—"}
                  <span className="text-xs text-[var(--text-muted)] font-normal ms-1">bpm</span>
                </div>
                {hr.zone && <Chip tone={hr.zone >= 4 ? "bad" : hr.zone === 3 ? "warn" : "good"}>Z{hr.zone}</Chip>}
                <span className="text-[11px] text-[var(--text-muted)] truncate">{hr.deviceName}</span>
              </div>
            ) : (
              <p className="text-xs text-[var(--text-muted)]">{c.hrOff}.</p>
            )}
          </SectionCard>

          <SectionCard
            title={c.reference}
            actions={
              <button
                type="button"
                onClick={recordReference}
                disabled={spec.mode === "hold"}
                className={`glass-btn px-2.5 py-1 text-[11px] inline-flex items-center gap-1.5 disabled:opacity-40 ${referenceArmed ? "text-[var(--accent-amber)]" : ""}`}
              >
                <Download className="w-3.5 h-3.5" strokeWidth={1.75} /> {referenceArmed ? c.recordingRef : c.recordRef}
              </button>
            }
          >
            <div className="flex items-center justify-between gap-2">
              <div>
                <div className="text-sm font-mono-num">
                  {snapshot.reference ? `${snapshot.reference.score}/100` : c.noReference}
                </div>
                <div className="text-[11px] text-[var(--text-muted)]">
                  {referenceArmed ? c.armRefHint : snapshot.reference ? snapshot.reference.recorded : "—"}
                </div>
              </div>
              <Eye className="w-4 h-4 text-[var(--text-dim)]" strokeWidth={1.5} />
            </div>
            {snapshot.notice && (
              <div className="mt-2 flex items-center justify-between gap-2 rounded-lg border border-[var(--accent-green)]/30 bg-[var(--accent-green)]/10 px-2.5 py-1.5">
                <span className="text-[11px] text-[var(--accent-green)]">{snapshot.notice}</span>
                <button type="button" onClick={dismissNotice} className="text-[11px] text-[var(--text-muted)] hover:text-[var(--text-primary)]">
                  ×
                </button>
              </div>
            )}
          </SectionCard>

          <p className="text-[10px] text-[var(--text-dim)] px-1">
            {c.shortcutsBody}
          </p>
        </div>
      </div>

      <Modal open={helpOpen} onClose={() => setHelpOpen(false)} title={c.helpTitle}>
        <div className="space-y-2 text-sm text-[var(--text-muted)]">
          {c.shortcutsBody.split(" · ").map((line) => {
            const [key, ...rest] = line.split(" ");
            return (
              <div key={line} className="flex items-center gap-2">
                <kbd className="font-mono-num text-[11px] rounded-md border border-[var(--glass-border)] bg-[var(--surface-control)] px-1.5 py-0.5 min-w-[26px] text-center text-[var(--text-primary)]">
                  {key}
                </kbd>
                <span className="text-xs">{rest.join(" ")}</span>
              </div>
            );
          })}
          <div className="border-t border-[var(--glass-border)] mt-3 pt-3 text-xs space-y-1">
            <div className="flex items-center gap-1.5">
              <Video className="w-3.5 h-3.5" /> {c.helpPrivacy}
            </div>
            <div className="flex items-center gap-1.5">
              <Save className="w-3.5 h-3.5" /> {c.helpSave}
            </div>
            <div className="flex items-center gap-1.5">
              <AlertTriangle className="w-3.5 h-3.5" /> {c.helpMedical}
            </div>
          </div>
        </div>
      </Modal>

      <Modal open={summaryOpen && Boolean(finished)} onClose={() => setSummaryOpen(false)} title={c.summaryTitle} wide>
        {finished && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-3">
              <ScoreRing score={finishedStats?.avg ?? null} size={72} />
              <div>
                <div className="font-medium">
                  {t.exercises[finished.exercise]} · {finished.reps.length} {t.common.reps}
                </div>
                <div className="text-xs text-[var(--text-muted)]">
                  {finished.startedAt.toLocaleString()} · {c.duration} {mmss(finished.duration)}
                </div>
              </div>
              {finished.plank && (
                <div className="ms-auto flex gap-2">
                  <Chip tone="info">
                    {c.holdTotal}: {mmss(finished.plank.total_hold_s)}
                  </Chip>
                  <Chip tone="good">
                    {c.holdBest}: {mmss(finished.plank.best_streak_s)}
                  </Chip>
                </div>
              )}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <MiniStat label={c.avgScore} value={finishedStats?.avg == null ? "—" : `${finishedStats.avg}/100`} />
              <MiniStat label={c.tempo} value={finishedStats?.tempo == null ? "—" : `${finishedStats.tempo.toFixed(2)}s`} />
              <MiniStat label={c.fatigue} value={`${Math.round(finished.fatigueLoss * 100)}%`} />
              <MiniStat label={c.volume} value={finishedStats && finishedStats.volume > 0 ? `${finishedStats.volume} kg` : "—"} />
              <MiniStat label={c.e1rm} value={finishedStats?.e1rm ? `${finishedStats.e1rm} kg` : "—"} />
              <MiniStat label={c.hrAvg} value={finished.hr ? `${finished.hr.avg_hr} bpm` : "—"} />
              <MiniStat label={c.hrPeak} value={finished.hr ? `${finished.hr.peak_hr} bpm` : "—"} />
              <MiniStat label={c.reference} value={snapshot.reference ? `${snapshot.reference.score}/100` : c.noReference} />
            </div>

            <div>
              <div className="text-xs font-medium text-[var(--text-muted)] mb-1.5">{c.faultList}</div>
              {finishedFaults.length ? (
                <div className="flex flex-wrap gap-1.5">
                  {finishedFaults.map(([fault, count]) => (
                    <Chip key={fault} tone="warn">
                      {faultHumanName(fault)} ×{count}
                    </Chip>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-[var(--accent-green)] flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5" /> {c.noFaults}
                </p>
              )}
            </div>

            {finished.reps.length === 0 && !finished.plank && (
              <p className="text-xs text-[var(--accent-amber)] flex items-start gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5 mt-0.5 shrink-0" /> {c.summaryEmpty}
              </p>
            )}

            {savedId !== null ? (
              <div className="rounded-xl border border-[var(--accent-green)]/30 bg-[var(--accent-green)]/10 p-3">
                <p className="text-sm text-[var(--accent-green)] flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4" /> {c.savedMsg}
                </p>
                <div className="flex flex-wrap gap-2 mt-2">
                  <Link to="/dashboard" className="glass-btn px-3 py-1.5 text-xs inline-flex items-center gap-1.5">
                    {c.savedDashboard} <ChevronRight className="w-3.5 h-3.5 rtl-flip" />
                  </Link>
                  <button type="button" onClick={() => void anotherSet()} className="glass-btn px-3 py-1.5 text-xs inline-flex items-center gap-1.5">
                    <RotateCcw className="w-3.5 h-3.5" /> {c.another}
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => void handleSave()}
                  disabled={saveMutation.isPending || (finished.reps.length === 0 && !finished.plank)}
                  className="px-3.5 py-2 rounded-xl text-xs font-semibold border border-[var(--accent-green)]/40 bg-[var(--accent-green)]/15 text-[var(--accent-green)] hover:bg-[var(--accent-green)]/20 disabled:opacity-40 inline-flex items-center gap-1.5"
                >
                  {saveMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                  {saveMutation.isPending ? c.saving : c.saveSet}
                </button>
                <button type="button" onClick={() => void anotherSet()} className="glass-btn px-3 py-2 text-xs inline-flex items-center gap-1.5">
                  <RotateCcw className="w-3.5 h-3.5" /> {c.another}
                </button>
                <button type="button" onClick={askCoach} className="glass-btn px-3 py-2 text-xs inline-flex items-center gap-1.5">
                  <Mic className="w-3.5 h-3.5" /> {c.ask}
                </button>
                {savedError && (
                  <p className="text-xs text-[var(--accent-red)] w-full">
                    {c.saveError}: {savedError}
                  </p>
                )}
              </div>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}

function MiniStat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-xl border border-[var(--glass-border)] bg-[var(--surface-control)] px-2.5 py-2">
      <div className="text-[10px] uppercase tracking-[0.1em] text-[var(--text-dim)] truncate">{label}</div>
      <div className="text-sm font-semibold font-mono-num mt-0.5 truncate">{value}</div>
      {hint && <div className="text-[10px] text-[var(--text-dim)] truncate">{hint}</div>}
    </div>
  );
}

function ScoreBadgeInline({ score }: { score: number }) {
  const color = score >= 85 ? "var(--accent-green)" : score >= 65 ? "var(--accent-amber)" : "var(--accent-red)";
  return (
    <span className="inline-flex items-center gap-1 font-mono-num font-medium" style={{ color }}>
      <span className="w-1.5 h-1.5 rounded-full" style={{ background: color }} />
      {score}
    </span>
  );
}

function AngleRow({ label, value, active = false }: { label: string; value: number | null; active?: boolean }) {
  return (
    <div className="flex items-center gap-2">
      <span className={`text-[11px] w-20 shrink-0 ${active ? "text-[var(--accent-blue)] font-medium" : "text-[var(--text-muted)]"}`}>
        {label}
      </span>
      <div className="flex-1 h-1.5 rounded-full bg-[var(--surface-control)] overflow-hidden">
        <div
          className="h-full transition-[width] duration-150"
          style={{
            width: `${value === null ? 0 : Math.min(100, (value / 180) * 100)}%`,
            background: active ? "var(--accent-blue)" : "var(--text-dim)",
          }}
        />
      </div>
      <span className="font-mono-num text-[11px] w-10 text-end">{value === null ? "—" : `${Math.round(value)}°`}</span>
    </div>
  );
}

function Meter({ label, value, max, good }: { label: string; value: number; max: number; good: boolean }) {
  return (
    <div>
      <div className="flex items-center justify-between text-[11px] mb-0.5">
        <span className="text-[var(--text-muted)]">{label}</span>
        <span className="font-mono-num" style={{ color: good ? "var(--accent-green)" : "var(--accent-amber)" }}>
          {Math.round(value)}
          {max === 100 ? "%" : ""}
        </span>
      </div>
      <div className="h-1.5 rounded-full bg-[var(--surface-control)] overflow-hidden">
        <div
          className="h-full transition-[width] duration-300"
          style={{
            width: `${Math.min(100, (value / max) * 100)}%`,
            background: good ? "var(--accent-green)" : "var(--accent-amber)",
          }}
        />
      </div>
    </div>
  );
}