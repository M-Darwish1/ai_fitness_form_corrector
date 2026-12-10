import { useEffect, useRef, type ReactElement } from "react";
import { Link } from "react-router-dom";
import {
  Activity,
  ArrowRight,
  Camera,
  Gauge,
  HeartPulse,
  ListChecks,
  MessageSquare,
  Repeat,
  ShieldCheck,
  Timer,
  Volume2,
} from "lucide-react";
import { Chip } from "../components/ui";
import { Reveal } from "../components/Reveal";
import { usePreferences } from "../context/PreferencesContext";
import { useCopy } from "../lib/useCopy";
import { useModel } from "../api/hooks";
import { EXERCISE_KEYS, SPECS, type ExerciseKey } from "../core/constants";

const COPY = {
  en: {
    eyebrow: "Local pose analysis · FastAPI + React",
    title: "Camera form feedback, computed on your device",
    sub: "The coach reads joint angles from your webcam, counts reps against exercise-specific thresholds, and gives one corrective cue at a time. Video stays in the browser; only finished sessions are saved.",
    ctaStart: "Start a set",
    ctaDashboard: "Open the analytics",
    ctaModel: "Model results",
    heroTag: "Live HUD",
    heroExercise: "Squat",
    heroSet: "Set 2 / 3",
    heroRep: "Rep 8",
    heroScore: "Rep score",
    heroTempo: "1.4 s down · 1.1 s up",
    heroSimilarity: "Golden similarity 0.94",
    heroCueTitle: "Cue",
    heroCue: "Depth reached — drive up",
    heroAngle: "Knee 104°",
    figCaption: "Illustration of the live HUD: knee angle, rep phase, and one cue at a time.",
    metricsTitle: "Measured, not rounded",
    metricsBody:
      "Numbers come from classifier.manifest.json and the real-recording evaluation. The real-video figure is the one that matters in a living room.",
    mHeld: "Held-out windows",
    mReal: "Real recordings",
    mSynth: "Synthetic suite",
    synthHint: "synthetic hold-out",
    sideView: "side view · 33 landmarks",
    windows: "windows",
    mLink: "How these are measured",
    howTitle: "How a set works",
    step1Title: "Frame the movement",
    step1Body:
      "Side or 45° view, whole body visible, light in front of you. The browser pose model reads 33 landmarks per frame.",
    step2Title: "Reps are counted by angle",
    step2Body:
      "Each exercise has a start, bottom, and lockout threshold on one joint signal. A rep only counts through a full range.",
    step3Title: "Review the numbers",
    step3Body:
      "Score, faults, tempo, and golden-rep similarity land in workout_log.json. Charts compare sessions and bests over time.",
    angleCaption: "Knee angle drives squat reps. Thresholds: start 150°, bottom 100°, lockout 165°.",
    exercisesTitle: "Nine tracked exercises",
    exercisesBody:
      "Thresholds come from coach_specs.json; the camera hints are the same ones the live coach shows.",
    camera: "Camera",
    hold: "hold",
    reps: "reps",
    featuresTitle: "What the coach actually does",
    f1: "Frames stay local",
    f1b: "Pose estimation runs in the browser with MediaPipe WebAssembly. No video or audio is uploaded.",
    f2: "A score for every rep",
    f2b: "Faults, tempo, depth, and similarity combine into a 0–100 score.",
    f3: "One cue at a time",
    f3b: "A fault fires after three consistent frames and a 2.5 s hold, so the voice does not nag.",
    f4: "Fatigue watch",
    f4b: "A velocity drop above 20% triggers a single warning, not a stream of them.",
    f5: "Golden reps",
    f5b: "Record a clean rep; later reps are compared with dynamic time warping on joint trajectories.",
    f6: "Programs and chat",
    f6b: "Run a parsed plan set by set, or ask the coach about your week. Writes require your confirmation.",
    privacyTitle: "What leaves the browser",
    privacyBody:
      "Only numeric session summaries are posted when you save a set: reps, angles, tempo, scores, and load. Golden references are numeric trajectories. Camera and microphone streams never reach the server. Chat text goes to the language-model endpoint you configure.",
    p1: "No video upload",
    p2: "No audio upload",
    p3: "Local log file",
    historyTitle: "From one set to a training history",
    historyBody:
      "The dashboard reads your real workout log: form trend, volume, fault counts, streaks, PRs, heart-rate zones, and a muscle recovery map. When the log is empty it says so instead of inventing a chart.",
    historyPoint1: "Per-exercise progress and all-time bests",
    historyPoint2: "Fault frequency with the cues that match",
    historyPoint3: "Demo mode for a guided tour before you log anything",
    historyLink: "Open the dashboard",
    lastTitle: "Start with one set",
    lastBody:
      "Open the coach, allow the camera, and finish a short set. Saving it takes one click and the dashboard fills from real data.",
    footerNote: "Form Corrector runs locally. Not medical advice — stop if something hurts.",
    footerBuilt: "Built on the existing pose_coach pipeline · FastAPI, MediaPipe, React",
    navHeading: "Pages",
    honesty: "Model numbers",
  },
  ar: {
    eyebrow: "تحليل وضعية محلي · FastAPI + React",
    title: "تقييم الأداء من الكاميرا، يُحسب على جهازك",
    sub: "يقرأ المدرب زوايا المفاصل من كاميرا الويب، ويعدّ التكرارات وفق حدود خاصة بكل تمرين، ويعطيك إرشاداً تصحيحياً واحداً في كل مرة. الفيديو يبقى في المتصفح، ولا تُحفظ إلا الجلسات المنتهية.",
    ctaStart: "ابدأ مجموعة",
    ctaDashboard: "افتح التحليلات",
    ctaModel: "نتائج النموذج",
    heroTag: "شاشة مباشرة",
    heroExercise: "سكوات",
    heroSet: "مجموعة 2 / 3",
    heroRep: "تكرار 8",
    heroScore: "تقييم التكرار",
    heroTempo: "1.4 ث نزول · 1.1 ث صعود",
    heroSimilarity: "تطابق المرجعي 0.94",
    heroCueTitle: "إرشاد",
    heroCue: "وصلت للعمق — ادفع لأعلى",
    heroAngle: "الركبة 104°",
    figCaption: "رسم توضيحي للشاشة المباشرة: زاوية الركبة وطور التكرار وإرشاد واحد.",
    metricsTitle: "مقاسة، لا مقرّبة",
    metricsBody:
      "الأرقام من classifier.manifest.json وتقييم التسجيلات الحقيقية. رقم الفيديو الحقيقي هو الأهم في غرفة معيشتك.",
    mHeld: "نوافذ محجوزة",
    mReal: "تسجيلات حقيقية",
    mSynth: "مجموعة صناعية",
    synthHint: "عينة صناعية محجوزة",
    sideView: "منظر جانبي · 33 نقطة",
    windows: "نافذة",
    mLink: "كيف تُقاس هذه الأرقام",
    howTitle: "كيف تسير المجموعة",
    step1Title: "أطّر الحركة",
    step1Body:
      "منظر جانبي أو 45°، الجسم كله ظاهر، والإضاءة أمامك. يقرأ نموذج الوضعية في المتصفح 33 نقطة لكل إطار.",
    step2Title: "التكرارات تُعدّ بالزوايا",
    step2Body:
      "لكل تمرين حد بداية وقاع وقفل على إشارة مفصل واحدة. لا يُحتسب التكرار إلا بمدى كامل.",
    step3Title: "راجع الأرقام",
    step3Body:
      "التقييم والأخطاء والإيقاع وتطابق التكرار المرجعي تُحفظ في workout_log.json. تقارن الرسوم الجلسات والأرقام القياسية.",
    angleCaption: "زاوية الركبة تحكم تكرارات السكوات. الحدود: بداية 150°، قاع 100°، قفل 165°.",
    exercisesTitle: "تسعة تمارين متتبعة",
    exercisesBody: "الحدود من coach_specs.json، وتلميحات الكاميرا نفسها التي يعرضها المدرب المباشر.",
    camera: "الكاميرا",
    hold: "ثبات",
    reps: "تكرار",
    featuresTitle: "ما يفعله المدرب فعلاً",
    f1: "الإطارات تبقى محلية",
    f1b: "يعمل تقدير الوضعية داخل المتصفح عبر MediaPipe WebAssembly. لا يُرفَع فيديو أو صوت.",
    f2: "تقييم لكل تكرار",
    f2b: "الأخطاء والإيقاع والعمق والتشابه تتجمع في تقييم من 0 إلى 100.",
    f3: "إرشاد واحد في كل مرة",
    f3b: "يُطلق الخطأ بعد ثلاث إطارات متسقة وثبات 2.5 ث، حتى لا يثقل الصوت عليك.",
    f4: "مراقبة الإجهاد",
    f4b: "انخفاض السرعة أكثر من 20% يطلق تحذيراً واحداً لا سيلاً من التحذيرات.",
    f5: "التكرارات المرجعية",
    f5b: "سجّل تكراراً نظيفاً، وتُقارن التكرارات اللاحقة عبر التحويم الزمني الديناميكي للمسارات.",
    f6: "البرامج والمحادثة",
    f6b: "نفّذ خطة مقروءة مجموعة بمجموعة، أو اسأل المدرب عن أسبوعك. أي كتابة تحتاج تأكيدك.",
    privacyTitle: "ما يغادر المتصفح",
    privacyBody:
      "تُرسَل ملخصات رقمية فقط عند حفظ المجموعة: التكرارات والزوايا والإيقاع والتقييمات والوزن. المراجع المرجعية مسارات رقمية. تدفقات الكاميرا والميكروفون لا تصل للخادم. نص المحادثة يذهب إلى نقطة نموذج اللغة التي تضبطها.",
    p1: "لا رفع فيديو",
    p2: "لا رفع صوت",
    p3: "سجل محلي",
    historyTitle: "من مجموعة واحدة إلى تاريخ تدريبي",
    historyBody:
      "تقرأ لوحة التحليلات سجل تمارينك الحقيقي: اتجاه الأداء والحجم والأخطاء والسلاسل والأرقام القياسية ومناطق النبض وخريطة استشفاء العضلات. وحين يكون السجل فارغاً تقول ذلك بدل اختراع رسم.",
    historyPoint1: "تقدم كل تمرين وأفضل أرقامك",
    historyPoint2: "تكرار الأخطاء مع الإرشادات المطابقة",
    historyPoint3: "وضع المعاينة للتعرف على التطبيق قبل تسجيل أي شيء",
    historyLink: "افتح لوحة التحليلات",
    lastTitle: "ابدأ بمجموعة واحدة",
    lastBody:
      "افتح المدرب واسمح بالكاميرا وأكمل مجموعة قصيرة. الحفظ بنقرة واحدة واللوحة تمتلئ ببيانات حقيقية.",
    footerNote: "مُصحّح الأداء يعمل محلياً. ليس مشورة طبية — توقف إذا شعرت بألم.",
    footerBuilt: "مبني على مسار pose_coach الحالي · FastAPI وMediaPipe وReact",
    navHeading: "الصفحات",
    honesty: "أرقام النموذج",
  },
};

function pct(v: number | undefined): string {
  return v === undefined ? "—" : `${(v * 100).toFixed(1)}%`;
}

function HeroFigure() {
  const c = useCopy(COPY.en, COPY.ar);
  const svgRef = useRef<SVGSVGElement | null>(null);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      svgRef.current?.pauseAnimations();
    }
  }, []);

  const motion = {
    calcMode: "spline",
    keyTimes: "0;0.42;0.58;1",
    keySplines: "0.4 0 0.2 1;0 0 1 1;0.4 0 0.2 1",
    dur: "3.6s",
    repeatCount: "indefinite",
  } as const;

  return (
    <figure className="glass-raised rounded-[24px] p-3 sm:p-4 relative overflow-hidden">
      <div className="flex flex-wrap items-center gap-1.5 mb-3">
        <Chip tone="good">{c.heroTag}</Chip>
        <Chip>{c.heroExercise}</Chip>
        <Chip>{c.heroSet}</Chip>
        <Chip tone="info">{c.heroRep}</Chip>
      </div>
      <div className="rounded-xl border border-[var(--glass-border)] bg-[var(--surface-chart)] p-2">
        <svg ref={svgRef} viewBox="0 0 340 250" className="w-full h-auto" role="img" aria-label={c.figCaption}>
          <defs>
            <linearGradient id="heroLimb" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--accent-green)" />
              <stop offset="100%" stopColor="var(--accent-teal)" />
            </linearGradient>
          </defs>
          <line x1="16" y1="215" x2="324" y2="215" stroke="var(--grid-line)" strokeWidth="1.5" />
          <ellipse cx="160" cy="216" rx="42" ry="4" fill="var(--hero-glow)">
            <animate attributeName="rx" values="42;64;64;42" {...motion} />
          </ellipse>

          <g style={{ filter: "drop-shadow(0 0 6px var(--hero-glow-strong))" }}>
            <polyline
              fill="none"
              stroke="var(--accent-teal)"
              strokeOpacity="0.35"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
              points="150,112 158,158 158,205"
            >
              <animate attributeName="points" values="150,112 158,158 158,205;118,150 180,166 156,205;118,150 180,166 156,205;150,112 158,158 158,205" {...motion} />
            </polyline>
            <polyline
              fill="none"
              stroke="var(--accent-teal)"
              strokeOpacity="0.3"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              points="168,78 166,101 168,124"
            >
              <animate attributeName="points" values="168,78 166,101 168,124;140,108 158,116 176,120;140,108 158,116 176,120;168,78 166,101 168,124" {...motion} />
            </polyline>

            <polyline
              fill="none"
              stroke="url(#heroLimb)"
              strokeWidth="3.5"
              strokeLinecap="round"
              strokeLinejoin="round"
              points="160,108 166,158 168,205"
            >
              <animate attributeName="points" values="160,108 166,158 168,205;126,150 190,166 166,205;126,150 190,166 166,205;160,108 166,158 168,205" {...motion} />
            </polyline>
            <polyline
              fill="none"
              stroke="url(#heroLimb)"
              strokeWidth="3.5"
              strokeLinecap="round"
              points="160,108 168,78"
            >
              <animate attributeName="points" values="160,108 168,78;126,150 140,108;126,150 140,108;160,108 168,78" {...motion} />
            </polyline>
            <polyline
              fill="none"
              stroke="url(#heroLimb)"
              strokeWidth="3"
              strokeLinecap="round"
              strokeLinejoin="round"
              points="168,78 173,101 176,122"
            >
              <animate attributeName="points" values="168,78 173,101 176,122;140,108 162,112 186,102;140,108 162,112 186,102;168,78 173,101 176,122" {...motion} />
            </polyline>

            <circle r="4.5" fill="var(--accent-green)">
              <animate attributeName="cx" values="160;126;126;160" {...motion} />
              <animate attributeName="cy" values="108;150;150;108" {...motion} />
            </circle>
            <circle r="4.5" fill="var(--accent-amber)">
              <animate attributeName="cx" values="166;190;190;166" {...motion} />
              <animate attributeName="cy" values="158;166;166;158" {...motion} />
            </circle>
            <circle r="4" fill="var(--accent-teal)">
              <animate attributeName="cx" values="168;140;140;168" {...motion} />
              <animate attributeName="cy" values="78;108;108;78" {...motion} />
            </circle>
            <circle cx="168" cy="205" r="4" fill="var(--accent-green)" />
            <circle r="10" fill="none" stroke="var(--accent-blue)" strokeWidth="2.5">
              <animate attributeName="cx" values="174;149;149;174" {...motion} />
              <animate attributeName="cy" values="60;90;90;60" {...motion} />
            </circle>
          </g>

          <g opacity="0">
            <animate attributeName="opacity" values="0;1;1;0" {...motion} />
            <path d="M 206 154 A 26 26 0 0 0 198 188" fill="none" stroke="var(--accent-amber)" strokeWidth="2" strokeDasharray="3 3" />
            <text x="214" y="174" fill="var(--accent-amber)" fontSize="11" fontFamily="monospace">
              {c.heroAngle}
            </text>
          </g>

          <text x="16" y="238" fill="var(--text-dim)" fontSize="9">
            {c.sideView}
          </text>
        </svg>
      </div>
      <div className="grid grid-cols-2 gap-2 mt-3">
        <div className="rounded-xl border border-[var(--glass-border)] bg-[var(--surface-control)] px-3 py-2">
          <div className="text-[10px] uppercase tracking-wide text-[var(--text-dim)]">{c.heroScore}</div>
          <div className="text-xl font-mono-num font-semibold text-[var(--accent-green)]">92</div>
        </div>
        <div className="rounded-xl border border-[var(--glass-border)] bg-[var(--surface-control)] px-3 py-2">
          <div className="text-[10px] uppercase tracking-wide text-[var(--text-dim)]">{c.heroCueTitle}</div>
          <div className="text-xs font-medium leading-snug mt-0.5">{c.heroCue}</div>
        </div>
        <div className="rounded-xl border border-[var(--glass-border)] bg-[var(--surface-control)] px-3 py-2 text-[11px] font-mono-num text-[var(--text-muted)]">
          {c.heroTempo}
        </div>
        <div className="rounded-xl border border-[var(--glass-border)] bg-[var(--surface-control)] px-3 py-2 text-[11px] font-mono-num text-[var(--text-muted)]">
          {c.heroSimilarity}
        </div>
      </div>
      <figcaption className="text-[10px] text-[var(--text-dim)] mt-2.5">{c.figCaption}</figcaption>
    </figure>
  );
}

const REP_MOTION = {
  calcMode: "spline",
  keyTimes: "0;0.45;0.55;1",
  keySplines: "0.4 0 0.2 1;0 0 1 1;0.4 0 0.2 1",
  dur: "3.2s",
  repeatCount: "indefinite",
} as const;

const SOFT_MOTION = {
  calcMode: "spline",
  keyTimes: "0;0.5;1",
  keySplines: "0.4 0 0.2 1;0.4 0 0.2 1",
  dur: "2.6s",
  repeatCount: "indefinite",
} as const;

function Limb({
  a,
  b,
  stroke = "var(--accent-green)",
  width = 3,
  opacity = 1,
}: {
  a: string;
  b: string;
  stroke?: string;
  width?: number;
  opacity?: number;
}) {
  return (
    <polyline
      fill="none"
      stroke={stroke}
      strokeWidth={width}
      strokeOpacity={opacity}
      strokeLinecap="round"
      strokeLinejoin="round"
      points={a}
    >
      <animate attributeName="points" values={`${a};${b};${b};${a}`} {...REP_MOTION} />
    </polyline>
  );
}

function Joint({ a, b, fill = "var(--accent-amber)", r = 2.6 }: { a: [number, number]; b: [number, number]; fill?: string; r?: number }) {
  return (
    <circle r={r} fill={fill}>
      <animate attributeName="cx" values={`${a[0]};${b[0]};${b[0]};${a[0]}`} {...REP_MOTION} />
      <animate attributeName="cy" values={`${a[1]};${b[1]};${b[1]};${a[1]}`} {...REP_MOTION} />
    </circle>
  );
}

function Head({ a, b, r = 4.5 }: { a: [number, number]; b: [number, number]; r?: number }) {
  return (
    <circle r={r} fill="none" stroke="var(--accent-blue)" strokeWidth="2">
      <animate attributeName="cx" values={`${a[0]};${b[0]};${b[0]};${a[0]}`} {...REP_MOTION} />
      <animate attributeName="cy" values={`${a[1]};${b[1]};${b[1]};${a[1]}`} {...REP_MOTION} />
    </circle>
  );
}

function NumAnim({ attr, a, b }: { attr: string; a: number; b: number }) {
  return <animate attributeName={attr} values={`${a};${b};${b};${a}`} {...REP_MOTION} />;
}

function Bar({ y, drop, x1a, x2a, x1b, x2b, plate = 4 }: { y: number; drop: number; x1a: number; x2a: number; x1b: number; x2b: number; plate?: number }) {
  return (
    <g>
      <line x1={x1a} y1={y} x2={x2a} y2={y} stroke="var(--accent-amber)" strokeWidth="2.5" strokeLinecap="round">
        <NumAnim attr="x1" a={x1a} b={x1b} />
        <NumAnim attr="y1" a={y} b={drop} />
        <NumAnim attr="x2" a={x2a} b={x2b} />
        <NumAnim attr="y2" a={y} b={drop} />
      </line>
      <circle r={plate} fill="var(--accent-amber)" fillOpacity="0.9">
        <NumAnim attr="cx" a={x1a} b={x1b} />
        <NumAnim attr="cy" a={y} b={drop} />
      </circle>
      <circle r={plate * 0.45} fill="var(--surface-chart)">
        <NumAnim attr="cx" a={x1a} b={x1b} />
        <NumAnim attr="cy" a={y} b={drop} />
      </circle>
      <circle r={plate} fill="var(--accent-amber)" fillOpacity="0.9">
        <NumAnim attr="cx" a={x2a} b={x2b} />
        <NumAnim attr="cy" a={y} b={drop} />
      </circle>
      <circle r={plate * 0.45} fill="var(--surface-chart)">
        <NumAnim attr="cx" a={x2a} b={x2b} />
        <NumAnim attr="cy" a={y} b={drop} />
      </circle>
    </g>
  );
}

function SquatPose() {
  return (
    <>
      <Limb a="60,36 62,56 58,76" b="44,54 68,58 58,76" width={3.2} />
      <Limb a="58,18 58,36" b="40,36 44,54" width={3.2} />
      <Limb a="58,18 66,28 74,36" b="40,36 54,44 68,50" width={2.6} />
      <Limb a="56,38 56,56 52,76" b="40,56 60,60 50,76" stroke="var(--accent-teal)" opacity={0.35} width={2} />
      <Joint a={[60, 36]} b={[44, 54]} fill="var(--accent-green)" />
      <Joint a={[62, 56]} b={[68, 58]} />
      <Head a={[62, 9]} b={[44, 27]} r={5} />
    </>
  );
}

function PushupPose() {
  return (
    <>
      <Limb a="20,66 56,48 88,44" b="16,70 52,60 86,58" width={3.2} />
      <Limb a="88,44 94,58 100,72" b="86,58 96,64 100,72" width={2.8} />
      <Limb a="22,68 56,50 88,46" b="18,72 52,62 86,60" stroke="var(--accent-teal)" opacity={0.35} width={2} />
      <Joint a={[88, 44]} b={[86, 58]} fill="var(--accent-green)" />
      <Joint a={[100, 72]} b={[100, 72]} r={2.4} />
      <Head a={[96, 42]} b={[94, 56]} />
    </>
  );
}

function BenchPose() {
  return (
    <>
      <rect x="14" y="50" width="92" height="5" rx="2.5" fill="var(--surface-control)" stroke="var(--glass-border)" />
      <line x1="26" y1="55" x2="24" y2="76" stroke="var(--glass-border)" strokeWidth="2" />
      <line x1="98" y1="55" x2="100" y2="76" stroke="var(--glass-border)" strokeWidth="2" />
      <polyline points="78,46 48,46" fill="none" stroke="var(--accent-green)" strokeWidth="3.2" strokeLinecap="round" />
      <polyline points="48,46 36,58 32,74" fill="none" stroke="var(--accent-teal)" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="48" cy="46" r="2.4" fill="var(--accent-green)" />
      <Limb a="78,46 78,33 78,18" b="78,46 68,44 78,38" width={2.8} />
      <Limb a="74,47 74,35 77,20" b="74,47 66,43 76,39" stroke="var(--accent-teal)" opacity={0.35} width={2} />
      <Bar y={18} drop={38} x1a={64} x2a={92} x1b={64} x2b={92} />
      <Joint a={[78, 46]} b={[78, 46]} fill="var(--accent-green)" r={2.4} />
      <Head a={[88, 44]} b={[88, 44]} />
    </>
  );
}

function DeadliftPose() {
  return (
    <>
      <Limb a="60,76 60,56 60,36" b="60,76 58,58 42,46" width={3.2} />
      <Limb a="60,18 60,36" b="58,26 42,46" width={3.2} />
      <Limb a="60,18 62,34 64,50" b="58,26 60,44 62,62" width={2.6} />
      <Limb a="56,76 56,56 56,36" b="56,76 54,58 38,46" stroke="var(--accent-teal)" opacity={0.35} width={2} />
      <Joint a={[60, 36]} b={[42, 46]} fill="var(--accent-green)" />
      <Joint a={[60, 18]} b={[58, 26]} />
      <Head a={[63, 9]} b={[64, 17]} r={5} />
      <Bar y={50} drop={62} x1a={42} x2a={86} x1b={40} x2b={84} />
    </>
  );
}

function LungePose() {
  return (
    <>
      <Limb a="56,34 66,54 66,76" b="54,46 72,56 66,76" width={3.2} />
      <Limb a="56,34 44,54 34,72" b="54,46 40,64 30,74" width={2.8} />
      <Limb a="54,18 56,34" b="52,30 54,46" width={3.2} />
      <Limb a="54,18 56,30 58,42" b="52,30 54,42 56,54" width={2.6} />
      <Joint a={[56, 34]} b={[54, 46]} fill="var(--accent-green)" />
      <Joint a={[66, 54]} b={[72, 56]} />
      <Head a={[58, 9]} b={[56, 21]} r={5} />
    </>
  );
}

function ShoulderPressPose() {
  return (
    <>
      <polyline points="60,32 60,50" fill="none" stroke="var(--accent-green)" strokeWidth="3.2" strokeLinecap="round" />
      <polyline points="52,32 68,32" fill="none" stroke="var(--accent-green)" strokeWidth="3.2" strokeLinecap="round" />
      <polyline points="60,50 55,62 54,76" fill="none" stroke="var(--accent-green)" strokeWidth="2.8" strokeLinecap="round" />
      <polyline points="60,50 65,62 66,76" fill="none" stroke="var(--accent-teal)" strokeWidth="2.4" strokeOpacity="0.5" strokeLinecap="round" />
      <Limb a="52,32 52,18 52,8" b="52,32 42,38 46,24" width={2.8} />
      <Limb a="68,32 68,18 68,8" b="68,32 78,38 74,24" stroke="var(--accent-teal)" width={2.6} />
      <Joint a={[52, 8]} b={[46, 24]} r={2.4} />
      <Joint a={[68, 8]} b={[74, 24]} r={2.4} />
      <Head a={[60, 22]} b={[60, 22]} r={5} />
    </>
  );
}

function CurlPose() {
  return (
    <>
      <polyline points="60,20 60,42" fill="none" stroke="var(--accent-green)" strokeWidth="3.2" strokeLinecap="round" />
      <polyline points="60,42 61,58 60,76" fill="none" stroke="var(--accent-green)" strokeWidth="2.8" strokeLinecap="round" />
      <polyline points="56,42 55,58 54,76" fill="none" stroke="var(--accent-teal)" strokeWidth="2.2" strokeOpacity="0.35" strokeLinecap="round" />
      <polyline points="60,20 60,36" fill="none" stroke="var(--accent-green)" strokeWidth="2.8" strokeLinecap="round" />
      <Limb a="60,36 60,54" b="60,36 72,32" width={2.6} />
      <Joint a={[60, 54]} b={[72, 32]} r={2.6} />
      <Head a={[63, 11]} b={[63, 11]} r={5} />
    </>
  );
}

function PullupPose() {
  return (
    <>
      <line x1="28" y1="10" x2="96" y2="10" stroke="var(--accent-amber)" strokeWidth="2.5" strokeLinecap="round" />
      <circle cx="44" cy="10" r="2.4" fill="var(--accent-amber)" />
      <circle cx="76" cy="10" r="2.4" fill="var(--accent-amber)" />
      <Limb a="52,28 46,19 44,10" b="52,19 38,28 44,10" width={2.8} />
      <Limb a="68,28 74,19 76,10" b="68,19 82,28 76,10" width={2.8} />
      <Limb a="52,28 68,28" b="52,19 68,19" width={3} />
      <Limb a="60,28 60,46" b="60,19 60,37" width={3.2} />
      <Limb a="60,46 56,60 54,74" b="60,37 56,51 54,65" width={2.6} />
      <Limb a="60,46 64,60 66,74" b="60,37 64,51 66,65" stroke="var(--accent-teal)" width={2.4} />
      <Head a={[60, 18]} b={[60, 13]} />
    </>
  );
}

function PlankPose() {
  return (
    <>
      <polyline points="22,66 58,46 88,48" fill="none" stroke="var(--accent-green)" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round">
        <animate attributeName="points" values="22,66 58,46 88,48;22,66 58,47 88,49;22,66 58,46 88,48" {...SOFT_MOTION} />
      </polyline>
      <polyline points="88,48 95,60 102,72" fill="none" stroke="var(--accent-green)" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" />
      <polyline points="20,68 56,48 86,50" fill="none" stroke="var(--accent-teal)" strokeWidth="2.2" strokeOpacity="0.35" strokeLinecap="round" strokeLinejoin="round" />
      <line x1="22" y1="66" x2="88" y2="48" stroke="var(--accent-teal)" strokeWidth="1.5" strokeDasharray="3 3">
        <animate attributeName="opacity" values="0.25;0.85;0.25" {...SOFT_MOTION} />
      </line>
      <circle cx="102" cy="72" r="2.4" fill="var(--accent-green)" />
      <Head a={[96, 46]} b={[97, 47]} />
    </>
  );
}

const POSES: Record<ExerciseKey, () => ReactElement> = {
  squat: SquatPose,
  pushup: PushupPose,
  bench: BenchPose,
  deadlift: DeadliftPose,
  lunge: LungePose,
  shoulder_press: ShoulderPressPose,
  curl: CurlPose,
  pullup: PullupPose,
  plank: PlankPose,
};

function ExerciseFigure({ exercise, label }: { exercise: ExerciseKey; label: string }) {
  const svgRef = useRef<SVGSVGElement | null>(null);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      svgRef.current?.pauseAnimations();
    }
  }, []);

  const Pose = POSES[exercise];

  return (
    <svg ref={svgRef} viewBox="0 0 120 84" className="w-full h-[80px]" role="img" aria-label={label} preserveAspectRatio="xMidYMid meet">
      <line x1="6" y1="76" x2="114" y2="76" stroke="var(--grid-line)" strokeWidth="1" />
      <Pose />
    </svg>
  );
}

export default function Landing() {
  const c = useCopy(COPY.en, COPY.ar);
  const { t, formatExercise } = usePreferences();
  const model = useModel();
  const ev = model.data?.manifest.eval;

  return (
    <div className="max-w-[1200px] mx-auto px-4 md:px-6 pb-10">
      <section className="pt-8 md:pt-14 grid lg:grid-cols-[1.05fr_0.95fr] gap-8 items-center">
        <div className="min-w-0">
          <div className="text-[11px] uppercase tracking-[0.16em] text-[var(--text-dim)] mb-3">{c.eyebrow}</div>
          <h1 className="text-3xl sm:text-4xl lg:text-[44px] font-semibold tracking-tight leading-[1.12] text-balance">
            {c.title}
          </h1>
          <p className="text-sm md:text-[15px] text-[var(--text-muted)] leading-relaxed mt-4 max-w-[560px]">{c.sub}</p>
          <div className="flex flex-wrap items-center gap-2 mt-6">
            <Link
              to="/coach"
              className="cta-primary px-4 py-2.5 rounded-xl text-sm font-semibold inline-flex items-center gap-2"
            >
              <Camera className="w-4 h-4" strokeWidth={2} /> {c.ctaStart}
            </Link>
            <Link to="/dashboard" className="glass-btn px-4 py-2.5 text-sm inline-flex items-center gap-2">
              <Activity className="w-4 h-4" strokeWidth={1.75} /> {c.ctaDashboard}
            </Link>
            <Link to="/model" className="glass-btn px-4 py-2.5 text-sm inline-flex items-center gap-2">
              {c.ctaModel} <ArrowRight className="w-4 h-4 rtl-flip" strokeWidth={1.75} />
            </Link>
          </div>
          <div className="flex flex-wrap items-center gap-1.5 mt-5">
            <Chip tone="good">
              <ShieldCheck className="w-3 h-3" strokeWidth={2} /> {c.p1}
            </Chip>
            <Chip tone="good">
              <ShieldCheck className="w-3 h-3" strokeWidth={2} /> {c.p2}
            </Chip>
            <Chip>{c.p3}</Chip>
          </div>
        </div>
        <HeroFigure />
      </section>

      <Reveal>
      <section className="mt-12" aria-labelledby="metrics-heading">
        <div className="flex flex-wrap items-end justify-between gap-3 mb-3">
          <div>
            <h2 id="metrics-heading" className="text-lg font-semibold tracking-tight">
              {c.metricsTitle}
            </h2>
            <p className="text-xs text-[var(--text-muted)] mt-1 max-w-[640px] leading-relaxed">{c.metricsBody}</p>
          </div>
          <Link to="/model" className="text-xs text-[var(--accent-blue)] hover:underline inline-flex items-center gap-1">
            {c.mLink} <ArrowRight className="w-3.5 h-3.5 rtl-flip" strokeWidth={1.75} />
          </Link>
        </div>
        <div className="grid sm:grid-cols-3 gap-3 stagger">
          <Link to="/model" className="lift glass-base rounded-[22px] p-4 hover:border-[var(--glass-border-strong)]">
            <div className="text-[11px] uppercase tracking-wide text-[var(--text-dim)]">{c.mHeld}</div>
            <div className="text-3xl font-mono-num font-semibold mt-1 text-[var(--accent-green)]">{pct(ev?.overall)}</div>
            <div className="text-[11px] text-[var(--text-muted)] mt-0.5">
              {ev?.n_windows ?? "—"} {c.windows}
            </div>
          </Link>
          <Link to="/model" className="lift glass-base rounded-[22px] p-4 hover:border-[var(--glass-border-strong)]">
            <div className="text-[11px] uppercase tracking-wide text-[var(--text-dim)]">{c.mReal}</div>
            <div className="text-3xl font-mono-num font-semibold mt-1 text-[var(--accent-blue)]">{pct(ev?.real_overall)}</div>
            <div className="text-[11px] text-[var(--text-muted)] mt-0.5">
              {ev?.n_real ?? "—"} {c.windows}
            </div>
          </Link>
          <Link to="/model" className="lift glass-base rounded-[22px] p-4 hover:border-[var(--glass-border-strong)]">
            <div className="text-[11px] uppercase tracking-wide text-[var(--text-dim)]">{c.mSynth}</div>
            <div className="text-3xl font-mono-num font-semibold mt-1 text-[var(--accent-teal)]">{pct(ev?.synth_overall)}</div>
            <div className="text-[11px] text-[var(--text-muted)] mt-0.5">{c.synthHint}</div>
          </Link>
        </div>
      </section>
      </Reveal>

      <Reveal>
      <section className="mt-12 grid lg:grid-cols-3 gap-3 stagger" aria-label={c.howTitle}>
        <h2 className="sr-only">{c.howTitle}</h2>
        <article className="glass-base rounded-[22px] p-4">
          <div className="flex items-center gap-2 text-[var(--accent-blue)]">
            <Camera className="w-4 h-4" strokeWidth={1.75} />
            <span className="text-xs font-semibold uppercase tracking-wide">01</span>
          </div>
          <h3 className="text-sm font-semibold mt-2">{c.step1Title}</h3>
          <p className="text-xs text-[var(--text-muted)] leading-relaxed mt-1">{c.step1Body}</p>
        </article>
        <article className="glass-base rounded-[22px] p-4">
          <div className="flex items-center gap-2 text-[var(--accent-green)]">
            <Timer className="w-4 h-4" strokeWidth={1.75} />
            <span className="text-xs font-semibold uppercase tracking-wide">02</span>
          </div>
          <h3 className="text-sm font-semibold mt-2">{c.step2Title}</h3>
          <p className="text-xs text-[var(--text-muted)] leading-relaxed mt-1">{c.step2Body}</p>
          <svg viewBox="0 0 220 90" className="w-full max-w-[220px] mt-2" role="img" aria-label={c.angleCaption}>
            <polyline points="20,18 86,56 58,84" fill="none" stroke="var(--accent-green)" strokeWidth="2.5" strokeLinecap="round" />
            <path d="M86 56 L 104 46" fill="none" stroke="var(--accent-green)" strokeWidth="2.5" strokeLinecap="round" opacity="0.5" />
            <path d="M72 47 A 18 18 0 0 0 74 68" fill="none" stroke="var(--accent-amber)" strokeWidth="2" strokeDasharray="3 3" />
            <text x="108" y="62" fill="var(--accent-amber)" fontSize="11" fontFamily="monospace">
              104°
            </text>
          </svg>
          <p className="text-[10px] text-[var(--text-dim)] leading-relaxed mt-1">{c.angleCaption}</p>
        </article>
        <article className="glass-base rounded-[22px] p-4">
          <div className="flex items-center gap-2 text-[var(--accent-teal)]">
            <ListChecks className="w-4 h-4" strokeWidth={1.75} />
            <span className="text-xs font-semibold uppercase tracking-wide">03</span>
          </div>
          <h3 className="text-sm font-semibold mt-2">{c.step3Title}</h3>
          <p className="text-xs text-[var(--text-muted)] leading-relaxed mt-1">{c.step3Body}</p>
        </article>
      </section>
      </Reveal>

      <Reveal>
      <section className="mt-12" aria-labelledby="exercises-heading">
        <h2 id="exercises-heading" className="text-lg font-semibold tracking-tight">
          {c.exercisesTitle}
        </h2>
        <p className="text-xs text-[var(--text-muted)] mt-1 mb-3 max-w-[620px] leading-relaxed">{c.exercisesBody}</p>
        <div className="grid grid-cols-2 md:grid-cols-3 gap-2.5 stagger">
          {EXERCISE_KEYS.map((key) => {
            const spec = SPECS[key];
            return (
              <Link
                key={key}
                to={`/coach?exercise=${key}`}
                className="lift glass-base rounded-2xl p-3 hover:border-[var(--glass-border-strong)] group"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-medium">{formatExercise(key)}</span>
                  <ArrowRight className="w-3.5 h-3.5 text-[var(--text-dim)] group-hover:text-[var(--text-primary)] rtl-flip" strokeWidth={1.75} />
                </div>
                <div className="mt-2 rounded-xl border border-[var(--glass-border)] bg-[var(--surface-chart)] py-0.5">
                  <ExerciseFigure exercise={key} label={formatExercise(key)} />
                </div>
                <div className="text-[10px] text-[var(--text-dim)] mt-1.5 font-mono">
                  {spec.signal} · {spec.mode === "hold" ? c.hold : c.reps}
                </div>
                <div className="text-[11px] text-[var(--text-muted)] mt-1.5 inline-flex items-center gap-1">
                  <Camera className="w-3 h-3" strokeWidth={1.75} /> {c.camera}: {spec.camera_hint}
                </div>
              </Link>
            );
          })}
        </div>
      </section>
      </Reveal>

      <Reveal>
      <section className="mt-12" aria-labelledby="features-heading">
        <h2 id="features-heading" className="text-lg font-semibold tracking-tight">
          {c.featuresTitle}
        </h2>
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3 mt-3 stagger">
          {[
            { icon: ShieldCheck, title: c.f1, body: c.f1b },
            { icon: Gauge, title: c.f2, body: c.f2b },
            { icon: Volume2, title: c.f3, body: c.f3b },
            { icon: Activity, title: c.f4, body: c.f4b },
            { icon: Repeat, title: c.f5, body: c.f5b },
            { icon: MessageSquare, title: c.f6, body: c.f6b },
          ].map(({ icon: Icon, title, body }) => (
            <article key={title} className="glass-base rounded-[22px] p-4">
              <Icon className="w-4 h-4 text-[var(--accent-green)]" strokeWidth={1.75} />
              <h3 className="text-sm font-semibold mt-2">{title}</h3>
              <p className="text-xs text-[var(--text-muted)] leading-relaxed mt-1">{body}</p>
            </article>
          ))}
        </div>
      </section>
      </Reveal>

      <Reveal>
      <section className="mt-12 grid lg:grid-cols-[1fr_1fr] gap-3">
        <article className="glass-base rounded-[22px] p-4 md:p-5">
          <h2 className="text-lg font-semibold tracking-tight inline-flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-[var(--accent-green)]" strokeWidth={1.75} /> {c.privacyTitle}
          </h2>
          <p className="text-xs text-[var(--text-muted)] leading-relaxed mt-2">{c.privacyBody}</p>
          <div className="flex flex-wrap gap-1.5 mt-3">
            <Chip tone="good">{c.p1}</Chip>
            <Chip tone="good">{c.p2}</Chip>
            <Chip>{c.p3}</Chip>
          </div>
        </article>
        <article className="glass-base rounded-[22px] p-4 md:p-5">
          <h2 className="text-lg font-semibold tracking-tight inline-flex items-center gap-2">
            <HeartPulse className="w-5 h-5 text-[var(--accent-red)]" strokeWidth={1.75} /> {c.historyTitle}
          </h2>
          <p className="text-xs text-[var(--text-muted)] leading-relaxed mt-2">{c.historyBody}</p>
          <ul className="text-xs text-[var(--text-muted)] mt-2 space-y-1 list-disc ps-4">
            <li>{c.historyPoint1}</li>
            <li>{c.historyPoint2}</li>
            <li>{c.historyPoint3}</li>
          </ul>
          <Link to="/dashboard" className="glass-btn mt-3 px-3 py-1.5 text-xs inline-flex items-center gap-1.5">
            {c.historyLink} <ArrowRight className="w-3.5 h-3.5 rtl-flip" strokeWidth={1.75} />
          </Link>
        </article>
      </section>
      </Reveal>

      <Reveal>
      <section className="mt-12 glass-raised rounded-[24px] p-5 md:p-6 flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0">
          <h2 className="text-lg font-semibold tracking-tight">{c.lastTitle}</h2>
          <p className="text-xs text-[var(--text-muted)] leading-relaxed mt-1 max-w-[620px]">{c.lastBody}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            to="/coach"
            className="px-4 py-2.5 rounded-xl text-sm font-semibold bg-[var(--accent-green)] text-[var(--bg-start)] hover:brightness-110 transition inline-flex items-center gap-2"
          >
            <Camera className="w-4 h-4" strokeWidth={2} /> {c.ctaStart}
          </Link>
          <Link to="/programs" className="glass-btn px-4 py-2.5 text-sm inline-flex items-center gap-2">
            <ListChecks className="w-4 h-4" strokeWidth={1.75} /> {t.nav.programs}
          </Link>
        </div>
      </section>
      </Reveal>

      <footer className="mt-10 border-t border-[var(--glass-border)] pt-5 text-[11px] text-[var(--text-dim)]">
        <div className="flex flex-wrap items-start justify-between gap-5">
          <div className="max-w-[320px]">
            <div className="font-medium text-[var(--text-muted)]">Form Corrector</div>
            <p className="mt-1 leading-relaxed">{c.footerNote}</p>
            <p className="mt-1 leading-relaxed">{c.footerBuilt}</p>
          </div>
          <nav aria-label={c.navHeading} className="flex flex-wrap gap-x-4 gap-y-1.5 max-w-[560px]">
            <Link to="/dashboard" className="hover:text-[var(--text-primary)]">
              Dashboard
            </Link>
            <Link to="/coach" className="hover:text-[var(--text-primary)]">
              Live Coach
            </Link>
            <Link to="/programs" className="hover:text-[var(--text-primary)]">
              Programs
            </Link>
            <Link to="/chat" className="hover:text-[var(--text-primary)]">
              Coach Chat
            </Link>
            <Link to="/library" className="hover:text-[var(--text-primary)]">
              Library
            </Link>
            <Link to="/learn" className="hover:text-[var(--text-primary)]">
              Knowledge
            </Link>
            <Link to="/model" className="hover:text-[var(--text-primary)]">
              {c.honesty}
            </Link>
            <Link to="/devices" className="hover:text-[var(--text-primary)]">
              Devices
            </Link>
            <Link to="/calendar" className="hover:text-[var(--text-primary)]">
              Calendar
            </Link>
            <Link to="/settings" className="hover:text-[var(--text-primary)]">
              Settings
            </Link>
          </nav>
        </div>
      </footer>
    </div>
  );
}
